"""DotFSync sin ventana: encontrar el archivo del addon, leerlo y subirlo a la web.

La ventana (DotFSync.pyw) solo llama a estas funciones; también se pueden usar desde la
línea de órdenes: `python sync_core.py --enviar`.
"""

from __future__ import annotations

import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from lua_reader import LuaError, loads_start, parse_saved_variables

APP_VERSION = "1.10.0"  # al subirla, GitHub publica el programa nuevo
DEFAULT_URL = "https://darknessofthefallen.com/api/dotfsync"
SV_NAME = "DotFSync.lua"
RC_NAME = "RCLootCouncil.lua"
RC_VARIABLE = "RCLootCouncilLootDB"
RC_MAX = 1500  # como mucho, las últimas entregas
RC_ANSWERS_MAX = 300  # las respuestas de todos, solo de las últimas: ocupan mucho
RC_BUTTONS = {1: "Mainspec/Need", 2: "Offspec/Greed", 3: "Minor Upgrade"}  # los de fábrica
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
ANSWERS_FILE = app_dir() / "marcas.json"  # qué contestó la web a cada marca hecha en el juego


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
    cfg = {"url": DEFAULT_URL, "clave": "", "carpeta": "", "auto": True, "arranque": True}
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


def rc_files(game_dir: Path) -> list[Path]:
    """El historial de RCLootCouncil, uno por cuenta, si se usa ese addon."""
    root = game_dir / "WTF" / "Account"
    return sorted(f for f in root.glob(f"*/SavedVariables/{RC_NAME}") if f.is_file())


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
    marks: dict = {}
    relayed: dict = {}  # de miembros sin programa, que se los pasaron al addon
    relayed_marks: dict = {}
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
        for name, found in (("marcas", marks), ("marcasRecibidas", relayed_marks)):
            for mark in db.get(name) if isinstance(db.get(name), list) else []:
                if isinstance(mark, dict) and mark.get("clave") and mark.get("id") and mark.get("t"):
                    found[mark_key(mark)] = mark
        others = db.get("recibidos")
        for key, char in others.items() if isinstance(others, dict) else []:
            old = relayed.get(key)
            if isinstance(char, dict) and (not old or (char.get("recibido") or 0) >= (old.get("recibido") or 0)):
                relayed[key] = char
    payload = {"formato": 1, "addon": addon, "programa": APP_VERSION, "personajes": characters}
    # Las que la web ya contestó no se repiten: el juego no las olvida hasta el siguiente /reload.
    answered = prune_answers(set(marks) | set(relayed_marks))
    waiting = [m for k, m in marks.items() if k not in answered]
    if waiting:
        payload["marcas"] = waiting
    passed = [m for k, m in relayed_marks.items() if k not in answered]
    relayed = {k: c for k, c in relayed.items() if k not in characters}
    if relayed or passed:
        payload["recibidos"] = {"personajes": relayed, "marcas": passed}
    return payload


# --- entregas del RCLootCouncil y de Gargul ---------------------------------------------------------------
def _number(value) -> int | None:
    return int(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def _rc_buttons(config: str, entries: list[dict]) -> dict:
    """Qué dice cada botón de respuesta: {(tipo, número): texto}. De los demás el historial solo guarda
    el número; el texto sale de los ajustes del addon y, por delante, de las propias entregas."""
    names: dict = {}
    start = config.find('\n["profiles"] = ')
    if start >= 0:
        try:
            profiles = _utf8(loads_start(config[start + len('\n["profiles"] = '):]))
        except LuaError:
            profiles = {}  # sin los ajustes quedan las entregas y los botones de fábrica
        for profile in profiles.values() if isinstance(profiles, dict) else []:
            types = profile.get("responses") if isinstance(profile, dict) else None
            for kind, buttons in types.items() if isinstance(types, dict) else []:
                if isinstance(buttons, list):
                    buttons = {str(i + 1): b for i, b in enumerate(buttons)}
                for number, button in buttons.items() if isinstance(buttons, dict) else []:
                    if number.isdigit() and isinstance(button, dict) and button.get("text"):
                        names[(str(kind), int(number))] = str(button["text"])
    for e in sorted(entries, key=lambda e: str(e.get("id"))):
        number = _number(e.get("responseID"))
        if number and e.get("isAwardReason") is not True and e.get("response"):
            names[(str(e.get("typeCode") or "default"), number)] = str(e["response"])
    return names


def _rc_answers(entry: dict, buttons: dict) -> list[dict]:
    """Lo que marcó cada uno, si quien reparte tiene activado «Send Session Responses»."""
    answers = entry.get("sessionResponses")
    kind = str(entry.get("typeCode") or "default")
    out = []
    for player, a in answers.items() if isinstance(answers, dict) else []:
        number = _number(a.get("response")) if isinstance(a, dict) else None
        if not number:  # el ganador va sin respuesta: ya está en la entrega
            continue
        text = buttons.get((kind, number)) or buttons.get(("default", number)) or RC_BUTTONS.get(number)
        out.append({
            "jugador": str(player), "respuesta": text or f"Respuesta {number}",
            "votos": _number(a.get("votes")) or 0, "nota": str(a.get("note") or ""),
        })
    return out


def read_awards(path: Path) -> list[dict]:
    """Las entregas del historial. Delante va el registro de errores del addon, enorme: se salta."""
    data = path.read_bytes().decode("latin-1")
    start = data.find(f"\n{RC_VARIABLE} = ")
    if start < 0 and not data.startswith(f"{RC_VARIABLE} = "):
        return []
    db = _utf8(parse_saved_variables(data[start + 1:])).get(RC_VARIABLE)
    realms = db.get("factionrealm") if isinstance(db, dict) else None
    out, found = [], []
    for players in realms.values() if isinstance(realms, dict) else []:
        for player, entries in players.items() if isinstance(players, dict) else []:
            if isinstance(entries, dict):  # una lista con huecos se lee como tabla
                entries = list(entries.values())
            for e in entries if isinstance(entries, list) else []:
                if not isinstance(e, dict) or not e.get("id"):
                    continue
                link = str(e.get("lootWon") or "")
                name = link[link.find("[") + 1:link.rfind("]")] if "[" in link and "]" in link else ""
                if not name:
                    continue
                item_id = re.search(r"Hitem:(\d+)", link)  # el nombre va en el idioma de quien reparte
                found.append(e)
                out.append({
                    "id": str(e["id"]), "jugador": str(player), "objeto": name,
                    "idObjeto": int(item_id[1]) if item_id else None,
                    "respuesta": str(e.get("response") or ""), "banda": str(e.get("instance") or ""),
                    "jefe": str(e.get("boss") or ""), "nota": str(e.get("note") or ""),
                    "reparte": str(e.get("owner") or ""), "motivo": e.get("isAwardReason") is True,
                    "votos": _number(e.get("votes")),
                })
    buttons = _rc_buttons(data[:max(start, 0)], found)
    for award, e in zip(out, found):
        award["respuestas"] = _rc_answers(e, buttons)
    return out


def gargul_awards(game_dir: Path) -> list[dict]:
    """Lo repartido con Gargul: el addon DotFSync lo apunta cuando se anuncia en el chat."""
    out = []
    for f in saved_variable_files(game_dir):
        entries = read_file(f).get("entregas")
        for e in entries if isinstance(entries, list) else []:
            if not isinstance(e, dict) or not e.get("id") or not e.get("jugador") or not e.get("objeto"):
                continue
            out.append({
                "id": str(e["id"]), "jugador": str(e["jugador"]), "objeto": str(e["objeto"]),
                "idObjeto": _number(e.get("idObjeto")), "banda": str(e.get("banda") or ""),
                "jefe": str(e.get("jefe") or ""), "reparte": str(e.get("reparte") or ""),
                "fuente": "gargul", "respuestas": [],
            })
    return out


def collect_awards(game_dir: Path) -> list[dict]:
    found: dict = {a["id"]: a for a in gargul_awards(game_dir)}
    for f in rc_files(game_dir):
        for award in read_awards(f):
            found[award["id"]] = award
    awards = sorted(found.values(), key=lambda a: a["id"])[-RC_MAX:]
    for award in awards[:-RC_ANSWERS_MAX]:
        award["respuestas"] = []
    return awards


def send_awards(cfg: dict, game_dir: Path) -> dict | None:
    """Sube el historial entero: la web se queda solo con lo que no tiene. None si no hay nada."""
    awards = collect_awards(game_dir)
    if not awards:
        return None
    return upload({"entregas": awards}, cfg["url"].rstrip("/") + "/loot", cfg["clave"])


# --- marcas de la wishlist hechas en el juego -------------------------------------------------
def mark_key(mark: dict) -> str:
    return f"{mark.get('clave')}|{mark.get('id')}|{mark.get('t')}"


def load_answers() -> dict:
    data = _read_json(ANSWERS_FILE, {})
    return data if isinstance(data, dict) else {}


def prune_answers(alive: set) -> dict:
    """Olvida las respuestas de marcas que el juego ya borró."""
    answers = load_answers()
    kept = {k: v for k, v in answers.items() if k in alive}
    if kept != answers:
        _write_json(ANSWERS_FILE, kept)
    return kept


def save_answers(results) -> int:
    """Guarda lo que contestó la web a cada marca; write_wishlist se lo cuenta al juego."""
    results = [r for r in results or [] if isinstance(r, dict) and r.get("r")]
    if results:
        answers = load_answers()
        for r in results:
            answers[mark_key(r)] = {"r": str(r["r"]), "texto": str(r.get("texto") or "")}
        _write_json(ANSWERS_FILE, answers)
    return len(results)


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


def _check(url: str, key: str) -> None:
    if not key:
        raise UploadError("Falta tu clave: pulsa «Clave…» y pega la de Mi perfil › Inventario.", retry=False)
    if not url.startswith("https://") and not url.startswith("http://127.0.0.1") and not url.startswith("http://localhost"):
        raise UploadError("La dirección de la web debe empezar por https://", retry=False)


def _request(req: urllib.request.Request, timeout: float) -> dict:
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


def upload(payload: dict, url: str, key: str, timeout: float = 30) -> dict:
    _check(url, key)
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return _request(urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json; charset=utf-8",
            "User-Agent": f"DotFSync/{APP_VERSION}",
        },
    ), timeout)


# --- wishlist para el addon ---------------------------------------------------------------
class NoWishlist(Exception):
    """Tu rango no ve la wishlist de la hermandad: no es un error."""


def wishlist_url(upload_url: str) -> str:
    return upload_url.rstrip("/") + "/wishlist"


def fetch_wishlist(cfg: dict, timeout: float = 30) -> dict:
    _check(cfg["url"], cfg["clave"])
    req = urllib.request.Request(
        wishlist_url(cfg["url"]),
        headers={"Authorization": f"Bearer {cfg['clave']}", "User-Agent": f"DotFSync/{APP_VERSION}"},
    )
    try:
        return _request(req, timeout)
    except UploadError as e:
        if "403" in str(e):
            raise NoWishlist() from e
        raise


def addon_dir(game_dir: Path) -> Path:
    return game_dir / "Interface" / "AddOns" / "DotFSync"


def lua_long_string(text: str) -> str:
    """Cadena larga de Lua ([==[ … ]==]) con un nivel que no aparezca dentro del texto."""
    level = 1
    while f"]{'=' * level}]" in text:
        level += 1
    eq = "=" * level
    return f"[{eq}[\n{text}]{eq}]"


def write_wishlist(game_dir: Path, text: str, now: float | None = None, news: dict | None = None) -> Path | None:
    """Escribe Wishlist.lua en la carpeta del addon. El juego lo lee al entrar o con /reload.
    news: versiones nuevas sin instalar ({"programa": "1.11.0"}), para que el addon lo recuerde."""
    folder = addon_dir(game_dir)
    if not folder.is_dir():
        return None
    target = folder / "Wishlist.lua"
    body = (
        "-- Escrito por el programa DotFSync con la wishlist de darknessofthefallen.com. No lo edites.\n"
        f"DotFSyncPrograma = {lua_long_string(APP_VERSION)}\n"
        + (f"DotFSyncNovedades = {{ {', '.join(f'{k} = {lua_long_string(v)}' for k, v in news.items())} }}\n" if news else "")
        + f"DotFSyncWishlist = {{ bajada = {int(now or time.time())}, texto = {lua_long_string(text)} }}\n"
        "DotFSyncRespuestas = {\n"
        + "".join(
            f"\t[ {lua_long_string(k)} ] = {{ r = {lua_long_string(a['r'])}, texto = {lua_long_string(a['texto'])} }},\n"
            for k, a in load_answers().items()
        )
        + "}\n"
    )
    tmp = target.with_suffix(".tmp")
    tmp.write_text(body, encoding="utf-8")
    os.replace(tmp, target)
    return target


def sync_wishlist(cfg: dict, news: dict | None = None) -> dict:
    """Baja la wishlist y la deja en el addon. Devuelve {estado, deseos, archivo}."""
    game = normalize_game_dir(cfg.get("carpeta", ""))
    if not game:
        raise UploadError("No encuentro la carpeta del juego.", retry=False)
    try:
        data = fetch_wishlist(cfg)
    except NoWishlist:
        return {"estado": "sin acceso"}
    written = write_wishlist(game, data.get("text", ""), news=news)
    if not written:
        return {"estado": "sin addon"}
    return {"estado": "ok", "deseos": data.get("wishes", 0), "archivo": str(written)}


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
    save_answers(answer.get("marcas"))
    clear_pending()
    # Solo a quien la web deja subir el botín: a los demás ni se les lee el historial.
    if answer.get("repartos"):
        try:
            answer["botin"] = send_awards(cfg, game)
        except (LuaError, OSError) as e:
            raise UploadError(f"Los personajes se subieron, pero no se puede leer el botín repartido: {e}", retry=False) from e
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
