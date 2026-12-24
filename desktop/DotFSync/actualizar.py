"""DotFSync se actualiza solo: mira si hay una versión nueva, la baja y cambia el .exe.

Cada versión la publica GitHub (.github/workflows/programa.yml) con dos archivos: DotFSync.exe y
version.json ({"version", "sha256", "bytes"}). Nada se instala sin que alguien pulse «Actualizar»,
y solo si lo bajado es exactamente lo publicado.
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

RELEASES = "https://github.com/eltryt/darknessofthefallen/releases"
BASE = f"{RELEASES}/latest/download"
MAX_BYTES = 80_000_000
OLD_SUFFIX = "-anterior.exe"
NEW_SUFFIX = "-nuevo.tmp"


class UpdateError(Exception):
    pass


def number(version: str) -> tuple:
    """«1.10.0» → (1, 10, 0); lo que no sea una versión no es más nuevo que nada."""
    parts = str(version).strip().split(".")
    return tuple(int(p) for p in parts) if all(p.isdigit() for p in parts) else ()


def _open(url: str, current: str, timeout: float):
    return urllib.request.urlopen(
        urllib.request.Request(url, headers={"User-Agent": f"DotFSync/{current}"}), timeout=timeout)


def check(current: str, base: str = BASE, timeout: float = 20) -> dict | None:
    """La versión publicada si es más nueva que esta; None si no la hay o no se puede saber."""
    try:
        with _open(f"{base}/version.json", current, timeout) as res:
            info = json.loads(res.read(10_000).decode("utf-8"))
        if number(info["version"]) <= number(current):
            return None
        return {"version": str(info["version"]), "sha256": str(info["sha256"]).lower(), "bytes": int(info["bytes"])}
    except (OSError, ValueError, KeyError, TypeError):
        return None  # sin conexión: ya se mirará luego


def exe_path() -> Path | None:
    """El .exe en marcha; con Python no hay nada que cambiar."""
    return Path(sys.executable).resolve() if getattr(sys, "frozen", False) else None


def download(info: dict, exe: Path, current: str, progress=lambda done: None, base: str = BASE) -> Path:
    """Baja la versión nueva junto al .exe y comprueba que está entera."""
    target = exe.with_name(exe.stem + NEW_SUFFIX)
    digest, done = hashlib.sha256(), 0
    try:
        with _open(f"{base}/DotFSync.exe", current, 60) as res, target.open("wb") as out:
            while chunk := res.read(1 << 18):
                done += len(chunk)
                if done > MAX_BYTES:
                    raise UpdateError("La descarga es demasiado grande.")
                digest.update(chunk)
                out.write(chunk)
                progress(done)
        if done != info["bytes"] or digest.hexdigest() != info["sha256"]:
            raise UpdateError("La descarga ha llegado incompleta. Inténtalo otra vez.")
    except UpdateError:
        target.unlink(missing_ok=True)
        raise
    except OSError as e:
        try:
            target.unlink(missing_ok=True)
        except OSError:
            pass
        raise UpdateError(f"No se pudo bajar la versión nueva ({getattr(e, 'reason', e)}).") from e
    return target


def swap(new: Path, exe: Path) -> None:
    """Windows no deja borrar un .exe abierto, pero sí cambiarle el nombre."""
    old = exe.with_name(exe.stem + OLD_SUFFIX)
    try:
        old.unlink(missing_ok=True)
        os.replace(exe, old)
        try:
            os.replace(new, exe)
        except OSError:
            os.replace(old, exe)
            raise
    except OSError as e:
        try:
            new.unlink(missing_ok=True)
        except OSError:
            pass
        raise UpdateError(f"No se pudo cambiar el programa ({e}). Bájalo a mano de la web.") from e


def relaunch(exe: Path) -> None:
    # PyInstaller: que el nuevo no use los archivos temporales de este, que se borran al cerrar
    env = {**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1"}
    subprocess.Popen([str(exe)], cwd=str(exe.parent), env=env, close_fds=True)


def clean(exe: Path) -> bool:
    """Borra el .exe anterior; False si todavía se está cerrando."""
    try:
        exe.with_name(exe.stem + OLD_SUFFIX).unlink(missing_ok=True)
        exe.with_name(exe.stem + NEW_SUFFIX).unlink(missing_ok=True)
        return True
    except OSError:
        return False
