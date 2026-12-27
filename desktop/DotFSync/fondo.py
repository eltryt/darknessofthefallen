"""DotFSync en segundo plano: una sola copia abierta, arranque con Windows e icono junto al reloj."""

from __future__ import annotations

import ctypes
import os
import re
import sys
import tempfile
import threading
import winreg
from ctypes import wintypes
from pathlib import Path

HIDDEN = "--oculto"  # abrir sin ventana: solo el icono junto al reloj
NAME = "DotFSync"
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
ALREADY_EXISTS = 183

_k32 = ctypes.WinDLL("kernel32", use_last_error=True)
_u32 = ctypes.WinDLL("user32", use_last_error=True)
_k32.CreateMutexW.restype = _k32.CreateEventW.restype = _k32.OpenProcess.restype = wintypes.HANDLE
_k32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
_k32.CreateEventW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.BOOL, wintypes.LPCWSTR]
_k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
_k32.SetEvent.argtypes = _k32.CloseHandle.argtypes = [wintypes.HANDLE]
_k32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
_k32.QueryFullProcessImageNameW.argtypes = [
    wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
_u32.GetForegroundWindow.restype = wintypes.HWND
_u32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]


def resource(name: str) -> Path:
    """Un archivo del programa: dentro del .exe, o junto a este si se ejecuta con Python."""
    return Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent)) / name


class Single:
    """Una sola copia abierta: abrir otra vez el .exe enseña la ventana de la que ya está."""

    def __init__(self, name: str = NAME):
        self.event = _k32.CreateEventW(None, False, False, f"Local\\{name}-mostrar")
        self.mutex = _k32.CreateMutexW(None, False, f"Local\\{name}-abierto")
        self.first = ctypes.get_last_error() != ALREADY_EXISTS

    def show_other(self) -> None:
        _u32.AllowSetForegroundWindow(-1)  # si no, Windows deja su ventana detrás
        _k32.SetEvent(self.event)

    def listen(self, callback) -> None:
        def work():
            while _k32.WaitForSingleObject(self.event, 0xFFFFFFFF) == 0:
                callback()

        threading.Thread(target=work, daemon=True).start()

    def release(self) -> None:
        """Antes de abrir la versión nueva, para que no se crea la segunda."""
        if self.mutex:
            _k32.CloseHandle(self.mutex)
            self.mutex = None


# --- arranque con Windows -----------------------------------------------------------------
def startup_command(exe: Path) -> str:
    return f'"{exe}" {HIDDEN}'


def set_startup(exe: Path | None, on: bool, name: str = NAME) -> bool:
    """Lo apunta (o lo quita) en el arranque de este usuario. Se repite al abrir, por si se movió el .exe."""
    if on and (not exe or exe.is_relative_to(Path(tempfile.gettempdir()).resolve())):
        return False  # abierto desde un zip: mañana ese archivo ya no estará
    try:
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
            if on:
                winreg.SetValueEx(key, name, 0, winreg.REG_SZ, startup_command(exe))
            else:
                try:
                    winreg.DeleteValue(key, name)
                except FileNotFoundError:
                    pass
        return True
    except OSError:
        return False


# --- el juego -----------------------------------------------------------------------------
class _Process(ctypes.Structure):
    _fields_ = [
        ("dwSize", wintypes.DWORD), ("cntUsage", wintypes.DWORD), ("th32ProcessID", wintypes.DWORD),
        ("th32DefaultHeapID", ctypes.c_size_t), ("th32ModuleID", wintypes.DWORD), ("cntThreads", wintypes.DWORD),
        ("th32ParentProcessID", wintypes.DWORD), ("pcPriClassBase", wintypes.LONG), ("dwFlags", wintypes.DWORD),
        ("szExeFile", wintypes.WCHAR * 260)]


_k32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
_k32.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
_k32.Process32FirstW.argtypes = _k32.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(_Process)]


def is_game(name: str) -> bool:
    """Wow.exe y sus variantes; no WowVoiceProxy.exe, que puede quedarse abierto después."""
    return bool(re.fullmatch(r"wow(classic|t|b)?(-64|-arm64)?\.exe", name.lower()))


def game_running() -> bool:
    snapshot = _k32.CreateToolhelp32Snapshot(2, 0)
    if snapshot in (None, wintypes.HANDLE(-1).value):
        return False
    try:
        entry = _Process(dwSize=ctypes.sizeof(_Process))
        more = _k32.Process32FirstW(snapshot, ctypes.byref(entry))
        while more:
            if is_game(entry.szExeFile):
                return True
            more = _k32.Process32NextW(snapshot, ctypes.byref(entry))
        return False
    finally:
        _k32.CloseHandle(snapshot)


# --- la pantalla --------------------------------------------------------------------------
def game_in_front() -> bool:
    """¿Se está jugando ahora mismo? Entonces no se pone nada encima."""
    pid = wintypes.DWORD()
    _u32.GetWindowThreadProcessId(_u32.GetForegroundWindow(), ctypes.byref(pid))
    handle = _k32.OpenProcess(0x1000, False, pid.value) if pid.value else None
    if not handle:
        return False
    try:
        size = wintypes.DWORD(1024)
        path = ctypes.create_unicode_buffer(size.value)
        ok = _k32.QueryFullProcessImageNameW(handle, 0, path, ctypes.byref(size))
        return bool(ok) and is_game(os.path.basename(path.value))
    finally:
        _k32.CloseHandle(handle)


def work_area() -> tuple[int, int]:
    """Esquina inferior derecha de la pantalla, sin la barra de tareas."""
    rect = wintypes.RECT()
    _u32.SystemParametersInfoW(0x30, 0, ctypes.byref(rect), 0)
    return rect.right, rect.bottom


# --- icono junto al reloj -------------------------------------------------------------------
class Tray:
    """El icono. Sus botones llegan desde otro hilo: `put` los deja en la cola de la ventana."""

    def __init__(self, put, title: str):
        import pystray
        from PIL import Image

        def item(text, event, **kw):
            return pystray.MenuItem(text, lambda *_: put((event, None)), **kw)

        self.icon = pystray.Icon(NAME, Image.open(resource("logo.png")), title, pystray.Menu(
            item("Abrir DotFSync", "mostrar", default=True),
            item("Actualizar web", "enviar"),
            pystray.Menu.SEPARATOR,
            item("Salir", "salir"),
        ))
        self.wanted = True
        self.ready = False
        self.icon.run_detached(self._setup)

    def _setup(self, icon) -> None:
        icon.visible = self.wanted
        self.ready = True

    def show(self, on: bool) -> None:
        self.wanted = on
        if self.ready and self.icon.visible != on:
            self.icon.visible = on

    def title(self, text: str) -> None:
        if self.icon.title != text[:120]:
            self.icon.title = text[:120]

    def notify(self, text: str) -> None:
        self.show(True)
        try:
            self.icon.notify(text[:250], NAME)
        except Exception:  # noqa: BLE001 - un aviso que no sale no puede parar el programa
            pass

    def stop(self) -> None:
        self.icon.stop()
