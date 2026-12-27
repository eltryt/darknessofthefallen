"""Hace el zip del addon DotFSync para repartir: python scripts/build-dotfsync-zip.py <carpeta>

Deja DotFSync-<versión>.zip, y para el programa (que también actualiza el addon) la misma copia como
DotFSync-addon.zip con addon.json ({"version", "sha256", "bytes"}). Los .lua salen del .toc.
Wishlist.lua va siempre vacío: nunca los datos de los miembros.
"""

import hashlib
import json
import re
import shutil
import sys
import zipfile
from pathlib import Path

ADDON = Path(__file__).resolve().parent.parent / "addons" / "DotFSync"
MEDIA = ("logo.tga", "logo-128.tga", "Fuentes", "Jefes", "Arte")
EMPTY = "-- Aquí escribe el programa DotFSync la wishlist de la hermandad.\nDotFSyncWishlist = nil\n"


def build(out: Path) -> Path:
    toc = (ADDON / "DotFSync.toc").read_text(encoding="utf-8")
    version = re.search(r"^## Version:\s*(\S+)", toc, re.M)[1]
    files = [ADDON / "DotFSync.toc"]
    files += [ADDON / name for name in re.findall(r"^\w+\.lua", toc, re.M) if name != "Wishlist.lua"]
    for name in MEDIA:
        path = ADDON / "Media" / name
        files += sorted(f for f in path.rglob("*") if f.is_file()) if path.is_dir() else [path]
    out.mkdir(parents=True, exist_ok=True)
    target = out / f"DotFSync-{version}.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            z.write(f, f"DotFSync/{f.relative_to(ADDON).as_posix()}")
        z.writestr("DotFSync/Wishlist.lua", EMPTY)
    data = target.read_bytes()
    shutil.copyfile(target, out / "DotFSync-addon.zip")
    (out / "addon.json").write_text(json.dumps({
        "version": version, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}), encoding="utf-8")
    return target


if __name__ == "__main__":
    print(build(Path(sys.argv[1])))
