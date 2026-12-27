"""Pruebas del segundo plano: una sola copia, arranque con Windows y el juego."""

import os
import sys
import threading
import unittest
import winreg
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import fondo  # noqa: E402

NAME = f"DotFSync-prueba-{os.getpid()}"


def run_value():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, fondo.RUN_KEY) as key:
            return winreg.QueryValueEx(key, NAME)[0]
    except FileNotFoundError:
        return None


class Background(unittest.TestCase):
    def test_the_second_copy_wakes_the_first(self):
        shown = threading.Event()
        first = fondo.Single(NAME)
        first.listen(shown.set)
        second = fondo.Single(NAME)
        self.assertEqual((first.first, second.first), (True, False))
        second.show_other()
        self.assertTrue(shown.wait(3))
        second.release()
        first.release()
        self.assertTrue(fondo.Single(NAME).first)  # la versión nueva, tras actualizar

    def test_startup_goes_on_and_off(self):
        self.addCleanup(fondo.set_startup, None, False, NAME)
        exe = Path("C:/Mis cosas/DotFSync.exe")
        self.assertTrue(fondo.set_startup(exe, True, NAME))
        self.assertEqual(run_value(), f'"{exe}" --oculto')
        self.assertTrue(fondo.set_startup(exe, False, NAME))
        self.assertIsNone(run_value())

    def test_a_program_inside_a_zip_does_not_start_with_windows(self):
        import tempfile
        self.assertFalse(fondo.set_startup(Path(tempfile.gettempdir()).resolve() / "zip" / "DotFSync.exe", True, NAME))
        self.assertIsNone(run_value())

    def test_which_process_is_the_game(self):
        for name in ("Wow.exe", "WowClassic.exe", "Wow-64.exe"):
            self.assertTrue(fondo.is_game(name), name)
        for name in ("WowVoiceProxy.exe", "WowUp.exe", "wowhead.exe", "DotFSync.exe"):
            self.assertFalse(fondo.is_game(name), name)
        self.assertIsInstance(fondo.game_running(), bool)


if __name__ == "__main__":
    unittest.main()
