"""Pruebas de la actualización del programa, con un servidor local en vez de GitHub."""

import hashlib
import json
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import actualizar  # noqa: E402

NEW = b"MZ programa nuevo" * 40_000


class _Release(BaseHTTPRequestHandler):
    info: dict | str = {}

    def do_GET(self):  # noqa: N802
        body = NEW if self.path.endswith(".exe") else json.dumps(self.info).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        pass


class Update(unittest.TestCase):
    def setUp(self):
        server = HTTPServer(("127.0.0.1", 0), _Release)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.base = f"http://127.0.0.1:{server.server_port}"
        self.good = {"version": "1.10.0", "sha256": hashlib.sha256(NEW).hexdigest(), "bytes": len(NEW)}
        _Release.info = self.good
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.exe = Path(folder.name) / "DotFSync.exe"
        self.exe.write_bytes(b"viejo")

    def names(self):
        return sorted(p.name for p in self.exe.parent.iterdir())

    def test_only_a_newer_version_counts(self):
        self.assertEqual(actualizar.check("1.9.0", self.base), self.good)
        for current in ("1.10.0", "1.11.0", "2.0.0"):
            self.assertIsNone(actualizar.check(current, self.base))
        for broken in ({}, "x", {**self.good, "version": "beta"}, {**self.good, "bytes": None}):
            _Release.info = broken
            self.assertIsNone(actualizar.check("1.9.0", self.base))
        self.assertIsNone(actualizar.check("1.9.0", "http://127.0.0.1:1", timeout=2))

    def test_downloads_swaps_and_cleans(self):
        seen = []
        new = actualizar.download(self.good, self.exe, "1.9.0", seen.append, self.base)
        self.assertEqual(seen[-1], len(NEW))
        self.assertEqual(self.exe.read_bytes(), b"viejo")
        actualizar.swap(new, self.exe)
        self.assertEqual(self.exe.read_bytes(), NEW)
        self.assertEqual(self.names(), ["DotFSync-anterior.exe", "DotFSync.exe"])
        self.assertTrue(actualizar.clean(self.exe))
        self.assertEqual(self.names(), ["DotFSync.exe"])

    def test_a_file_that_is_not_the_published_one_is_never_installed(self):
        for wrong in ({"sha256": "0" * 64}, {"bytes": 3}):
            with self.assertRaises(actualizar.UpdateError):
                actualizar.download({**self.good, **wrong}, self.exe, "1.9.0", base=self.base)
        self.assertEqual(self.names(), ["DotFSync.exe"])

    def test_a_failed_swap_keeps_the_old_program(self):
        with self.assertRaises(actualizar.UpdateError):
            actualizar.swap(self.exe.with_name("no-existe.tmp"), self.exe)
        self.assertEqual((self.names(), self.exe.read_bytes()), (["DotFSync.exe"], b"viejo"))


if __name__ == "__main__":
    unittest.main()
