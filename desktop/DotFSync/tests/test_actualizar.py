"""Pruebas de la actualización del programa, con un servidor local en vez de GitHub."""

import hashlib
import json
import subprocess
import sys
import tempfile
import threading
import unittest
import zipfile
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


class Addon(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.addon = self.root / "AddOns" / "DotFSync"
        self.addon.mkdir(parents=True)
        (self.addon / "DotFSync.toc").write_text("## Title: x\n## Version: 1.0.0\n", encoding="utf-8")
        (self.addon / "Wishlist.lua").write_text("mi wishlist", encoding="utf-8")

    def package(self, files):
        path = self.root / "p.tmp"
        with zipfile.ZipFile(path, "w") as z:
            for name, text in files.items():
                z.writestr(name, text)
        return path

    def test_the_real_package_installs_and_keeps_the_wishlist(self):
        repo = Path(__file__).resolve().parents[3]
        out = self.root / "zip"
        subprocess.run([sys.executable, str(repo / "scripts" / "build-dotfsync-zip.py"), str(out)], check=True,
                       capture_output=True)
        info = json.loads((out / "addon.json").read_text(encoding="utf-8"))
        with zipfile.ZipFile(out / "DotFSync-addon.zip") as z:
            names = set(z.namelist())
            self.assertIn("DotFSyncWishlist = nil", z.read("DotFSync/Wishlist.lua").decode())
        self.assertTrue({"DotFSync/Ventana.lua", "DotFSync/Media/logo.tga", "DotFSync/Media/Arte/hyjal.tga"} <= names)
        actualizar.install_addon(out / "DotFSync-addon.zip", self.addon)
        self.assertEqual(actualizar.addon_version(self.addon), info["version"])
        self.assertEqual((self.addon / "Wishlist.lua").read_text(encoding="utf-8"), "mi wishlist")
        self.assertFalse(list(self.addon.rglob("*.tmp")))

    def test_nothing_is_written_outside_the_addon(self):
        for bad in ("../fuera.lua", "DotFSync/../../fuera.lua", "Otro/x.lua", "DotFSync/C:/x.lua", "DotFSync"):
            with self.assertRaises(actualizar.UpdateError):
                actualizar.install_addon(self.package({"DotFSync/a.lua": "1", bad: "2"}), self.addon)
        self.assertEqual(sorted(p.name for p in self.addon.iterdir()), ["DotFSync.toc", "Wishlist.lua"])

    def test_a_linked_addon_is_left_alone(self):
        link = self.root / "enlace"
        subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(self.addon)], check=True, capture_output=True)
        self.assertIsNone(actualizar.addon_version(link))
        self.assertIsNone(actualizar.check_addon(link))


if __name__ == "__main__":
    unittest.main()
