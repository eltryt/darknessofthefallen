"""Lector seguro de SavedVariables de WoW.

Los archivos de SavedVariables son código Lua, pero solo con asignaciones de tablas,
cadenas, números y booleanos. Este lector entiende esa parte del lenguaje y nada más:
nunca ejecuta nada. Cualquier otra cosa (llamadas, operadores, funciones) es un error.
"""

from __future__ import annotations

import re

__all__ = ["LuaError", "parse_saved_variables", "loads", "loads_start"]


class LuaError(ValueError):
    pass


_NUMBER = re.compile(
    r"-?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)"
)
_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
_ESCAPES = {
    "n": "\n", "t": "\t", "r": "\r", "a": "\a", "b": "\b", "f": "\f", "v": "\v",
    "\\": "\\", '"': '"', "'": "'", "\n": "\n",
}
MAX_DEPTH = 64


class _Parser:
    def __init__(self, text: str):
        self.s = text
        self.i = 0
        self.n = len(text)

    # --- espacios y comentarios -------------------------------------------------------
    def skip(self) -> None:
        s, n = self.s, self.n
        while self.i < n:
            c = s[self.i]
            if c in " \t\r\n\ufeff":
                self.i += 1
            elif s.startswith("--", self.i):
                long = re.match(r"--\[(=*)\[", s[self.i:self.i + 80])
                if long:
                    end = s.find("]" + long.group(1) + "]", self.i)
                    if end < 0:
                        raise self.error("comentario sin cerrar")
                    self.i = end + len(long.group(1)) + 2
                else:
                    end = s.find("\n", self.i)
                    self.i = n if end < 0 else end + 1
            else:
                break

    def error(self, what: str) -> LuaError:
        line = self.s.count("\n", 0, self.i) + 1
        return LuaError(f"{what} (línea {line})")

    def peek(self) -> str:
        self.skip()
        return self.s[self.i] if self.i < self.n else ""

    def expect(self, char: str) -> None:
        if self.peek() != char:
            raise self.error(f"se esperaba «{char}»")
        self.i += 1

    # --- valores ----------------------------------------------------------------------
    def value(self, depth: int = 0):
        if depth > MAX_DEPTH:
            raise self.error("demasiado anidado")
        c = self.peek()
        if c == "{":
            return self.table(depth + 1)
        if c in "\"'":
            return self.string()
        if c == "[" and re.match(r"\[=*\[", self.s[self.i:self.i + 80]):
            return self.long_string()
        m = _NUMBER.match(self.s, self.i)
        if m and (c.isdigit() or c in "-."):
            self.i = m.end()
            raw = m.group(0)
            neg = raw.startswith("-")
            body = raw[1:] if neg else raw
            if body[:2].lower() == "0x":
                num = int(body, 16)
            elif re.fullmatch(r"\d+", body):
                num = int(body)
            else:
                num = float(body)
            return -num if neg else num
        m = _NAME.match(self.s, self.i)
        if m:
            word = m.group(0)
            if word in ("true", "false", "nil"):
                self.i = m.end()
                return {"true": True, "false": False, "nil": None}[word]
            raise self.error(f"«{word}» no es un valor permitido")
        raise self.error("valor no válido")

    def string(self) -> str:
        quote = self.s[self.i]
        self.i += 1
        out = []
        s, n = self.s, self.n
        while True:
            if self.i >= n:
                raise self.error("cadena sin cerrar")
            c = s[self.i]
            if c == quote:
                self.i += 1
                return "".join(out)
            if c == "\n":
                raise self.error("salto de línea dentro de una cadena")
            if c == "\\":
                self.i += 1
                e = s[self.i] if self.i < n else ""
                if e in _ESCAPES:
                    out.append(_ESCAPES[e])
                    self.i += 1
                elif e.isdigit():
                    m = re.match(r"\d{1,3}", s[self.i:self.i + 3])
                    out.append(chr(int(m.group(0)) & 0xFF))
                    self.i += len(m.group(0))
                elif e == "x":
                    out.append(chr(int(s[self.i + 1:self.i + 3], 16)))
                    self.i += 3
                elif e == "z":
                    self.i += 1
                    while self.i < n and s[self.i] in " \t\r\n":
                        self.i += 1
                else:
                    raise self.error("escape no válido")
                continue
            out.append(c)
            self.i += 1

    def long_string(self) -> str:
        m = re.match(r"\[(=*)\[", self.s[self.i:])
        close = "]" + m.group(1) + "]"
        start = self.i + len(m.group(0))
        end = self.s.find(close, start)
        if end < 0:
            raise self.error("cadena larga sin cerrar")
        self.i = end + len(close)
        text = self.s[start:end]
        return text[1:] if text.startswith("\n") else text

    def table(self, depth: int):
        self.expect("{")
        array: list = []
        hashed: dict = {}
        while True:
            c = self.peek()
            if c == "}":
                self.i += 1
                break
            if c == "[" and not re.match(r"\[=*\[", self.s[self.i:self.i + 80]):
                self.i += 1
                key = self.value(depth)
                self.expect("]")
                self.expect("=")
                hashed[key] = self.value(depth)
            else:
                m = _NAME.match(self.s, self.i)
                after = m and self.s[m.end():m.end() + 40].lstrip()
                if m and after.startswith("=") and not after.startswith("=="):
                    self.i = m.end()
                    self.expect("=")
                    hashed[m.group(0)] = self.value(depth)
                else:
                    array.append(self.value(depth))
            c = self.peek()
            if c in ",;":
                self.i += 1
            elif c != "}":
                raise self.error("se esperaba «,» o «}»")
        return _to_python(array, hashed)


def _to_python(array: list, hashed: dict):
    """Una tabla Lua solo con índices 1..n es una lista; si no, un diccionario."""
    for k, v in list(hashed.items()):
        if v is None:
            del hashed[k]
    if not hashed:
        return array
    if all(isinstance(k, int) and not isinstance(k, bool) for k in hashed):
        merged = {i + 1: v for i, v in enumerate(array)}
        merged.update(hashed)
        if sorted(merged) == list(range(1, len(merged) + 1)):
            return [merged[i] for i in range(1, len(merged) + 1)]
    out = {str(i + 1): v for i, v in enumerate(array)}
    for k, v in hashed.items():
        if isinstance(k, bool):
            k = "true" if k else "false"
        elif isinstance(k, float) and k.is_integer():
            k = int(k)
        out[str(k)] = v
    return out


def loads(text: str):
    """Lee un único valor Lua (una tabla, una cadena…)."""
    p = _Parser(text)
    value = p.value()
    if p.peek():
        raise p.error("sobra texto después del valor")
    return value


def loads_start(text: str):
    """Lee el valor Lua con el que empieza el texto; lo que venga detrás no se mira."""
    return _Parser(text).value()


def parse_saved_variables(text: str) -> dict:
    """Lee un archivo de SavedVariables entero: `Nombre = valor` repetido."""
    p = _Parser(text)
    result: dict = {}
    while p.peek():
        m = _NAME.match(p.s, p.i)
        if not m:
            raise p.error("se esperaba el nombre de una variable")
        p.i = m.end()
        p.expect("=")
        result[m.group(0)] = p.value()
        if p.peek() == ";":
            p.i += 1
    return result
