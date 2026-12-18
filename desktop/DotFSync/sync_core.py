"""DotFSync sin ventana: encontrar el archivo del addon, leerlo y subirlo a la web.

La ventana (DotFSync.pyw) solo llama a estas funciones; también se pueden usar desde la
línea de órdenes: `python sync_core.py --enviar`.
"""

from __future__ import annotations

import json
import os
import random
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from lua_reader import LuaError, parse_saved_variables

APP_VERSION = "1.0.0"
DEFAULT_URL = "https://darknessofthefallen.com/api/dotfsync"
SV_NAME = "DotFSync.lua"
VARIABLE = "DotFSyncDB"
GAME_CANDIDATES = [
    r"C:\Program Files (x86)\World of Warcraft\_forever_",
    r"C:\Program Files\World of Warcraft\_forever_",
    r"D:\World of Warcraft\_forever_",
    r"D:\Games\World of Warcraft\_forever_",
    r"E:\World of Warcraft\_forever_",
]
# Espera entre reintentos: 1, 2, 4, 8… minutos, como mucho una hora, con algo de azar
# para no llamar todos a la vez cuando vuelve la conexión.
FIRST_RETRY = 60
MAX_RETRY = 3600


def app_dir() -> Path:
    """Carpeta del programa: junto al .exe, o junto a este archivo si se ejecuta con Python."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent


CONFIG_FILE = app_dir() / "config.json"
STATE_FILE = app_dir() / "estado.json"
PENDING_FILE = app_dir() / "pendiente.json"


# --- configuración y estado ---------------------------------------------------------------
def _read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write_json(path: Path, data) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def load_config() -> dict:
    cfg = {"url": DEFAULT_URL, "clave": "", "carpeta": "", "auto": True}
    cfg.update(_read_json(CONFIG_FILE, {}))
    return cfg


def save_config(cfg: dict) -> None:
    _write_json(CONFIG_FILE, cfg)


def load_state() -> dict:
    return _read_json(STATE_FILE, {})


def save_state(state: dict) -> None:
    _write_json(STATE_FILE, state)


# --- dónde está el juego ------------------------------------------------------------------
def normalize_game_dir(folder: str) -> Path | None:
    """Acepta la carpeta _forever_, la de World of Warcraft o la de WTF."""
    if not folder:
        return None
    p = Path(folder)
    for candidate in (p, p / "_forever_", p.parent if p.name.lower() == "wtf" else None):
        if candidate and (candidate / "WTF" / "Account").is_dir():
            return candidate
    return None


def find_game_dir() -> Path | None:
    for c in GAME_CANDIDATES:
        found = normalize_game_dir(c)
        if found:
            return found
    return None


def saved_variable_files(game_dir: Path) -> list[Path]:
    """Un DotFSync.lua por cuenta de Battle.net (WTF/Account/<CUENTA>/SavedVariables)."""
    root = game_dir / "WTF" / "Account"
    if not root.is_dir():
        return []
    return sorted(
        f for f in root.glob(f"*/SavedVariables/{SV_NAME}") if f.is_file()
    )


# --- leer -----------------------------------------------------------------------------------
def _utf8(value):
    """El lector trabaja byte a byte (latin-1); aquí se vuelve a UTF-8, que es lo que guarda WoW."""
    if isinstance(value, str):
        try:
            return value.encode("latin-1").decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            return value
    if isinstance(value, list):
        return [_utf8(v) for v in value]
    if isinstance(value, dict):
        return {_utf8(k): _utf8(v) for k, v in value.items()}
    return value


def read_file(path: Path) -> dict:
    data = path.read_bytes().decode("latin-1")
    variables = _utf8(parse_saved_variables(data))
    db = variables.get(VARIABLE)
    if not isinstance(db, dict):
        raise LuaError(f"{path.name} no tiene {VARIABLE}")
    return db


def collect(game_dir: Path) -> dict:
    """Junta los personajes de todas las cuentas en un solo envío."""
    characters: dict = {}
    addon = None
    for f in saved_variable_files(game_dir):
        db = read_file(f)
        addon = db.get("addon") or addon
        chars = db.get("personajes")
        if isinstance(chars, dict):
            for key, char in chars.items():
                if not isinstance(char, dict):
                    continue
                old = characters.get(key)
                if not old or (char.get("capturado") or 0) >= (old.get("capturado") or 0):
                    characters[key] = char
    return {"formato": 1, "addon": addon, "programa": APP_VERSION, "personajes": characters}


def fingerprint(files: list[Path]) -> tuple:
    out = []
    for f in files:
        try:
            st = f.stat()
            out.append((str(f), st.st_mtime_ns, st.st_size))
        except OSError:
            pass
    return tuple(out)


# --- enviar ---------------------------------------------------------------------------------
class UploadError(Exception):
    def __init__(self, message: str, retry: bool):
        super().__init__(message)
        self.retry = retry


def upload(payload: dict, url: str, key: str, timeout: float = 30) -> dict:
    if not key:
        raise UploadError("Falta la clave en config.json.", retry=False)
    if not url.startswith("https://") and not url.startswith("http://127.0.0.1") and not url.startswith("http://localhost"):
        raise UploadError("La dirección de la web debe empezar por https://", retry=False)
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json; charset=utf-8",
            "User-Agent": f"DotFSync/{APP_VERSION}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return json.loads(res.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read().decode("utf-8")).get("error", "")
        except Exception:  # noqa: BLE001 - la respuesta puede no ser JSON
            detail = ""
        # 401/403/404/413/400: reintentar no lo arregla. 429 y 5xx: sí.
        retry = e.code == 429 or e.code >= 500
        raise UploadError(f"La web respondió {e.code}{': ' + detail if detail else ''}", retry) from e
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        reason = getattr(e, "reason", e)
        raise UploadError(f"Sin conexión con la web ({reason}).", retry=True) from e


def next_delay(attempt: int) -> float:
    base = min(MAX_RETRY, FIRST_RETRY * (2 ** max(0, attempt - 1)))
    return base * random.uniform(0.85, 1.15)


def queue(payload: dict) -> None:
    """Lo que se va a enviar se guarda antes en disco: si falla o se cierra el programa, no se pierde."""
    _write_json(PENDING_FILE, payload)


def pending() -> dict | None:
    data = _read_json(PENDING_FILE, None)
    return data if isinstance(data, dict) and data.get("personajes") else None


def clear_pending() -> None:
    try:
        PENDING_FILE.unlink()
    except FileNotFoundError:
        pass


def send_now(cfg: dict) -> dict:
    """Lee, encola y envía una vez. Devuelve la respuesta de la web o lanza UploadError."""
    game = normalize_game_dir(cfg.get("carpeta", ""))
    if not game:
        raise UploadError("No encuentro la carpeta del juego.", retry=False)
    payload = collect(game)
    if not payload["personajes"]:
        raise UploadError("El archivo del addon todavía no tiene personajes. Haz /reload en el juego.", retry=False)
    queue(payload)
    answer = upload(payload, cfg["url"], cfg["clave"])
    clear_pending()
    return answer


def _cli() -> int:
    cfg = load_config()
    if not cfg.get("carpeta"):
        found = find_game_dir()
        cfg["carpeta"] = str(found) if found else ""
    attempt = 0
    while True:
        try:
            answer = send_now(cfg)
            print("Enviado:", ", ".join(answer.get("saved", [])) or "nada nuevo")
            return 0
        except UploadError as e:
            print(e)
            if not e.retry or "--reintentar" not in sys.argv:
                return 1
            attempt += 1
            wait = next_delay(attempt)
            print(f"Reintento {attempt} dentro de {wait / 60:.1f} min…")
            time.sleep(wait)


if __name__ == "__main__":
    if "--enviar" in sys.argv:
        sys.exit(_cli())
    print("Uso: python sync_core.py --enviar [--reintentar]")
