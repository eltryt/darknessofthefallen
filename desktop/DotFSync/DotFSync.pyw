"""DotFSync: ventana para subir tus personajes de WoW Forever a darknessofthefallen.com."""

from __future__ import annotations

import queue as queue_mod
import threading
import time
import tkinter as tk
import webbrowser
from datetime import datetime
from pathlib import Path
from tkinter import filedialog, font as tkfont, simpledialog

import actualizar
import sync_core as core

BG, PANEL, CARD, LINE = "#0c0e15", "#151821", "#11141c", "#303440"
INK, MUTED, GOLD, GOLD_INK = "#f1f3f8", "#b8bdca", "#c9a25a", "#1d1408"
OK, OK_BG, WARN, WARN_BG, WARN_LINE, ERR = "#9ff3b3", "#12291c", "#ffb54a", "#2a1d0b", "#6b4a1a", "#ff8a8a"
CLASS_COLORS = {
    "WARRIOR": "#C69B6D", "PALADIN": "#F48CBA", "HUNTER": "#AAD372", "ROGUE": "#FFF468",
    "PRIEST": "#FFFFFF", "SHAMAN": "#0070DD", "MAGE": "#3FC7EB", "WARLOCK": "#8788EE",
    "DRUID": "#FF7C0A", "DEATHKNIGHT": "#C41E3A",
}
WEB_PAGE = "https://darknessofthefallen.com/perfil#inventario"
WATCH_EVERY_MS = 3000
UPDATE_EVERY_MS = 6 * 60 * 60 * 1000  # si hay programa nuevo: al abrir y cada 6 horas
WISHLIST_EVERY_MS = 15 * 60 * 1000  # la wishlist se baja al abrir, al enviar y cada 15 min


def when(stamp: float | None) -> str:
    if not stamp:
        return "nunca"
    d = datetime.fromtimestamp(stamp)
    today = datetime.now().date()
    if d.date() == today:
        return f"hoy, {d:%H:%M}"
    if (today - d.date()).days == 1:
        return f"ayer, {d:%H:%M}"
    return f"{d:%d/%m}, {d:%H:%M}"


class App:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.cfg = core.load_config()
        self.state = core.load_state()
        self.events: queue_mod.Queue = queue_mod.Queue()
        self.busy = False
        self.attempt = 0
        self.retry_at: float | None = None
        self.retry_job = None
        self.last_error = ""
        self.seen = None
        self.stable = None
        self.exe = actualizar.exe_path()
        self.update: dict | None = None  # la versión nueva publicada
        self.updating = False

        if not core.normalize_game_dir(self.cfg.get("carpeta", "")):
            found = core.find_game_dir()
            if found:
                self.cfg["carpeta"] = str(found)
                core.save_config(self.cfg)

        root.title("DotFSync")
        root.configure(bg=BG)
        root.geometry("600x700")
        root.minsize(520, 600)
        base = tkfont.nametofont("TkDefaultFont")
        base.configure(family="Segoe UI", size=10)
        self.f_title = tkfont.Font(family="Segoe UI Semibold", size=17)
        self.f_bold = tkfont.Font(family="Segoe UI Semibold", size=10)
        self.f_big = tkfont.Font(family="Segoe UI Semibold", size=12)
        self.f_small = tkfont.Font(family="Segoe UI", size=9)
        self.f_label = tkfont.Font(family="Segoe UI Semibold", size=8)
        self.build()
        self.refresh_file()
        if core.pending():
            self.schedule_retry(5, "Hay datos sin enviar de la última vez: se envían ahora.")
        root.after(WATCH_EVERY_MS, self.watch)
        root.after(200, self.pump)
        root.after(1500, self.wishlist_loop)
        if self.exe:
            root.after(3000, self.clean_old)
            root.after(2500, self.update_loop)

    # --- interfaz -----------------------------------------------------------------------
    def label(self, parent, text, **kw):
        opts = {"bg": parent["bg"], "fg": INK, "text": text, "anchor": "w", "justify": "left"}
        opts.update(kw)
        return tk.Label(parent, **opts)

    def section(self, text):
        self.label(self.body, text.upper(), fg=MUTED, font=self.f_label).pack(fill="x", pady=(14, 4))

    def build(self):
        body = self.body = tk.Frame(self.root, bg=BG, padx=22, pady=18)
        body.pack(fill="both", expand=True)

        head = self.head = tk.Frame(body, bg=BG)
        head.pack(fill="x")
        left = tk.Frame(head, bg=BG)
        left.pack(side="left", fill="x", expand=True)
        name = tk.Frame(left, bg=BG)
        name.pack(fill="x")
        self.label(name, "DotFSync", font=self.f_title).pack(side="left")
        self.label(name, core.APP_VERSION, fg=MUTED, font=self.f_small).pack(side="left", padx=(8, 0), pady=(8, 0))
        self.label(left, "Tus personajes de WoW Forever en darknessofthefallen.com", fg=MUTED).pack(fill="x")
        self.chip = tk.Label(head, text="", font=self.f_bold, padx=12, pady=4)
        self.chip.pack(side="right")

        self.update_bar = tk.Frame(body, bg="#241f17", padx=12, pady=8, highlightthickness=1,
                                   highlightbackground=GOLD)
        self.update_note = self.label(self.update_bar, "", wraplength=380)
        self.update_note.pack(side="left", fill="x", expand=True)
        self.update_button = tk.Button(
            self.update_bar, text="Actualizar", command=self.install_update, bg=GOLD, fg=GOLD_INK,
            activebackground="#dcb874", activeforeground=GOLD_INK, relief="flat", font=self.f_bold,
            cursor="hand2", padx=14, pady=4)
        self.update_button.pack(side="right", padx=(10, 0))

        self.section("Carpeta del juego")
        row = tk.Frame(body, bg=BG)
        row.pack(fill="x")
        self.folder = tk.StringVar(value=self.cfg.get("carpeta", ""))
        entry = tk.Entry(row, textvariable=self.folder, bg=PANEL, fg=INK, insertbackground=INK,
                         relief="flat", highlightthickness=1, highlightbackground=LINE,
                         highlightcolor=GOLD, font=self.f_small)
        entry.pack(side="left", fill="x", expand=True, ipady=7)
        entry.bind("<FocusOut>", lambda _e: self.set_folder(self.folder.get()))
        entry.bind("<Return>", lambda _e: self.set_folder(self.folder.get()))
        self.button(row, "Cambiar…", self.pick_folder).pack(side="left", padx=(8, 0))
        self.button(row, "Clave…", self.ask_key).pack(side="left", padx=(8, 0))
        self.folder_note = self.label(body, "", font=self.f_small)
        self.folder_note.pack(fill="x", pady=(4, 0))

        self.section("Personajes en el archivo")
        self.chars = tk.Frame(body, bg=LINE, padx=1, pady=1)
        self.chars.pack(fill="x")

        cards = tk.Frame(body, bg=BG)
        cards.pack(fill="x", pady=(14, 0))
        cards.columnconfigure((0, 1, 2), weight=1, uniform="c")
        self.last_value = self.card(cards, 0, "Último envío")
        self.next_value = self.card(cards, 1, "Próximo intento")
        self.wish_value = self.card(cards, 2, "Wishlist en el juego")

        self.loot_note = self.label(body, "", fg=MUTED, font=self.f_small)
        self.loot_note.pack(fill="x", pady=(8, 0))

        self.banner = tk.Label(body, bg=WARN_BG, fg="#ffd08a", wraplength=540, justify="left",
                               anchor="w", padx=12, pady=10, highlightthickness=1,
                               highlightbackground=WARN_LINE)

        self.bottom = tk.Frame(body, bg=BG)
        self.bottom.pack(side="bottom", fill="x")
        self.auto = tk.BooleanVar(value=bool(self.cfg.get("auto", True)))
        tk.Checkbutton(
            self.bottom, variable=self.auto, command=self.toggle_auto, bg=BG, fg=INK,
            activebackground=BG, activeforeground=INK, selectcolor=PANEL, anchor="w",
            text="Envío automático · sube los datos cuando el juego guarda (al hacer /reload o salir)",
            wraplength=540, justify="left",
        ).pack(fill="x", pady=(0, 10))
        buttons = tk.Frame(self.bottom, bg=BG)
        buttons.pack(fill="x")
        self.send_button = tk.Button(
            buttons, text="Actualizar web", command=self.send, bg=GOLD, fg=GOLD_INK,
            activebackground="#dcb874", activeforeground=GOLD_INK, relief="flat",
            font=self.f_big, cursor="hand2", pady=8,
        )
        self.send_button.pack(side="left", fill="x", expand=True)
        self.button(buttons, "Ver en la web ↗", lambda: webbrowser.open(WEB_PAGE)).pack(
            side="left", padx=(10, 0), ipady=8)

    def button(self, parent, text, command):
        return tk.Button(parent, text=text, command=command, bg=PANEL, fg=INK, relief="flat",
                         activebackground="#1d2130", activeforeground=INK, cursor="hand2",
                         highlightthickness=1, highlightbackground=LINE, padx=12, pady=5)

    def card(self, parent, column, title):
        box = tk.Frame(parent, bg=CARD, padx=12, pady=8, highlightthickness=1, highlightbackground=LINE)
        box.grid(row=0, column=column, sticky="nsew", padx=(0 if column == 0 else 5, 0 if column == 2 else 5))
        self.label(box, title, fg=MUTED, font=self.f_small).pack(fill="x")
        value = self.label(box, "—", font=self.f_big, wraplength=150)
        value.pack(fill="x")
        return value

    # --- estado -------------------------------------------------------------------------
    def set_chip(self, text, fg, bg):
        self.chip.configure(text=f"●  {text}", fg=fg, bg=bg)

    def render(self):
        last = self.state.get("ultimo_envio")
        self.last_value.configure(text=when(last))
        if self.busy:
            self.set_chip("Enviando…", GOLD, "#241f17")
        elif self.retry_at:
            self.set_chip("Reintentando", WARN, WARN_BG)
        elif self.last_error:
            self.set_chip("Revisa", ERR, "#2a1214")
        elif core.pending() or self.state.get("cambios"):
            self.set_chip("Por enviar", GOLD, "#241f17")
        else:
            self.set_chip("Al día", OK, OK_BG)
        if self.retry_at:
            mins = max(0, round((self.retry_at - time.time()) / 60))
            self.next_value.configure(text=f"en {mins} min (intento {self.attempt + 1})" if mins else f"ahora (intento {self.attempt + 1})")
        elif self.auto.get():
            self.next_value.configure(text="al próximo /reload")
        else:
            self.next_value.configure(text="cuando pulses el botón")
        message = self.last_error
        if self.retry_at:
            message = (f"{self.last_error}\nPuede ser el bloqueo de LaLiga del fin de semana. Los datos están "
                       "guardados en este PC y se reintenta solo: 1, 2, 4, 8… minutos, hasta cada hora.")
        if message:
            self.banner.configure(text=message, fg="#ffd08a" if self.retry_at else ERR,
                                  bg=WARN_BG if self.retry_at else "#2a1214")
            self.banner.pack(fill="x", pady=(14, 0), before=self.bottom)
        else:
            self.banner.pack_forget()
        self.wish_value.configure(text=self.wishlist_text(), font=self.f_big if self.state.get("wishlist_bajada") else self.f_small)
        self.loot_note.configure(text=self.loot_text())
        self.send_button.configure(state="disabled" if self.busy else "normal",
                                   text="Enviando…" if self.busy else "Actualizar web")

    def refresh_file(self):
        for w in self.chars.winfo_children():
            w.destroy()
        game = core.normalize_game_dir(self.folder.get())
        if not game:
            self.folder_note.configure(text="✕ Aquí no está WoW Forever. Elige la carpeta _forever_.", fg=ERR)
            self.empty("Sin carpeta del juego.")
            self.render()
            return
        files = core.saved_variable_files(game)
        if not files:
            self.folder_note.configure(
                text="✓ Juego encontrado · falta DotFSync.lua: activa el addon y haz /reload", fg=WARN)
            self.empty("El juego todavía no ha guardado nada del addon.")
            self.render()
            return
        accounts = ", ".join(f.parent.parent.name for f in files)
        try:
            payload = core.collect(game)
        except core.LuaError as e:
            self.folder_note.configure(text=f"✕ No se puede leer DotFSync.lua: {e}", fg=ERR)
            self.empty("Archivo dañado: haz /reload en el juego.")
            self.render()
            return
        self.folder_note.configure(text=f"✓ Cuenta {accounts} · DotFSync.lua encontrado", fg=OK)
        sent = self.state.get("enviados", {})
        chars = sorted(payload["personajes"].values(), key=lambda c: (-(c.get("nivel") or 0), c.get("nombre", "")))
        if not chars:
            self.empty("Sin personajes todavía: entra con uno y haz /reload.")
        for c in chars:
            key = f"{c.get('reino')}-{c.get('nombre')}"
            row = tk.Frame(self.chars, bg=CARD, padx=12, pady=8)
            row.pack(fill="x", pady=(0, 1))
            left = tk.Frame(row, bg=CARD)
            left.pack(side="left", fill="x", expand=True)
            self.label(left, c.get("nombre", "?"), font=self.f_bold,
                       fg=CLASS_COLORS.get(str(c.get("clase", "")).upper(), INK)).pack(fill="x")
            profs = len(c.get("profesiones") or [])
            bank = f"banco del {datetime.fromtimestamp(c['bancoFecha']):%d/%m}" if c.get("bancoFecha") else "banco sin leer"
            info = f"{c.get('claseNombre', '')} {c.get('nivel', '?')} · {c.get('reino', '')} · {profs} profesiones · {bank}"
            self.label(left, info, fg=MUTED, font=self.f_small).pack(fill="x")
            captured = c.get("capturado") or 0
            done = sent.get(key, 0) >= captured
            right = tk.Frame(row, bg=CARD)
            right.pack(side="right")
            self.label(right, f"capturado {when(captured)}", fg=MUTED, font=self.f_small, anchor="e").pack(fill="x")
            self.label(right, "subido" if done else "pendiente", fg=OK if done else WARN,
                       font=self.f_small, anchor="e").pack(fill="x")
        self.state["cambios"] = any(sent.get(f"{c.get('reino')}-{c.get('nombre')}", 0) < (c.get("capturado") or 0) for c in chars)
        self.render()

    def empty(self, text):
        row = tk.Frame(self.chars, bg=CARD, padx=12, pady=12)
        row.pack(fill="x")
        self.label(row, text, fg=MUTED, font=self.f_small).pack(fill="x")

    # --- acciones -----------------------------------------------------------------------
    def set_folder(self, value):
        game = core.normalize_game_dir(value)
        if game:
            value = str(game)
            self.folder.set(value)
        if value != self.cfg.get("carpeta"):
            self.cfg["carpeta"] = value
            core.save_config(self.cfg)
        self.refresh_file()

    def pick_folder(self):
        chosen = filedialog.askdirectory(title="Carpeta _forever_ de World of Warcraft",
                                         initialdir=self.folder.get() or "C:\\")
        if chosen:
            self.set_folder(str(Path(chosen)))

    def ask_key(self):
        key = simpledialog.askstring(
            "Tu clave",
            "Pega la clave de darknessofthefallen.com › Mi perfil › Inventario:",
            parent=self.root, show="•",
        )
        if key is None:
            return
        key = key.strip()
        if len(key) < 32:
            self.last_error = "Esa clave es demasiado corta: cópiala entera desde la web."
            self.render()
            return
        self.cfg["clave"] = key
        core.save_config(self.cfg)
        self.last_error = ""
        self.state.pop("wishlist_estado", None)
        self.render()
        self.fetch_wishlist()
        self.send()

    # --- actualización del programa -------------------------------------------------------
    def clean_old(self, tries=10):
        if not actualizar.clean(self.exe) and tries:
            self.root.after(3000, lambda: self.clean_old(tries - 1))

    def update_loop(self):
        if not self.update:
            threading.Thread(
                target=lambda: self.events.put(("version", actualizar.check(core.APP_VERSION))), daemon=True).start()
        self.root.after(UPDATE_EVERY_MS, self.update_loop)

    def show_update(self, text, button="Actualizar", enabled=True):
        self.update_note.configure(text=text)
        self.update_button.configure(text=button, state="normal" if enabled else "disabled")
        if not self.update_bar.winfo_manager():
            self.update_bar.pack(fill="x", pady=(14, 0), after=self.head)

    def install_update(self):
        if self.updating or not self.update:
            return
        self.updating = True
        info, exe = self.update, self.exe
        self.update_note.configure(fg=INK)
        self.show_update(f"Bajando la {info['version']}…", "0 %", enabled=False)

        def work():
            try:
                # Si entretanto salió otra, la última
                self.update = actualizar.check(core.APP_VERSION) or info
                new = actualizar.download(
                    self.update, exe, core.APP_VERSION, lambda done: self.events.put(("bajando", done)))
                self.events.put(("bajada", new))
            except Exception as e:  # noqa: BLE001 - se enseña en la ventana
                self.events.put(("no actualizado", e))

        threading.Thread(target=work, daemon=True).start()

    def finish_update(self, new):
        if self.busy:  # que acabe el envío antes de cerrar
            self.root.after(500, lambda: self.finish_update(new))
            return
        try:
            actualizar.swap(new, self.exe)
        except actualizar.UpdateError as e:
            self.events.put(("no actualizado", e))
            return
        try:
            actualizar.relaunch(self.exe)
        except OSError:
            self.show_update("Actualizado. Cierra el programa y vuelve a abrirlo.", "Hecho", enabled=False)
            return
        self.root.destroy()

    def on_update(self, kind, data):
        if kind == "version":
            if data and not self.updating:
                self.update = data
                self.show_update(f"Hay una versión nueva de DotFSync: la {data['version']}.")
        elif kind == "bajando":
            self.update_button.configure(text=f"{min(100, data * 100 // self.update['bytes'])} %")
        elif kind == "bajada":
            self.show_update("Cambiando el programa: se vuelve a abrir solo.", "100 %", enabled=False)
            self.root.after(100, lambda: self.finish_update(data))
        else:
            self.updating = False
            self.update_note.configure(fg=ERR)
            self.show_update(str(data), "Reintentar")

    # --- botín del RCLootCouncil ----------------------------------------------------------
    def loot_text(self):
        """Solo lo ve quien puede subir el botín: a los demás la web no se lo pide."""
        b = self.state.get("botin")
        if not b:
            return ""
        n = b.get("nuevas", 0)
        news = "nada nuevo" if not n else f"{n} {'entrega nueva' if n == 1 else 'entregas nuevas'}"
        return f"Botín del RCLootCouncil · {news} · {when(b.get('t'))}"

    # --- wishlist para el addon ---------------------------------------------------------
    def wishlist_text(self):
        estado = self.state.get("wishlist_estado")
        if estado == "sin acceso":
            return "Tu rango no la ve"
        if estado == "sin addon":
            return "Falta el addon DotFSync"
        if estado == "error":
            return "No se pudo bajar"
        n, at = self.state.get("wishlist_deseos"), self.state.get("wishlist_bajada")
        return f"{n} deseos · {when(at)}" if at else "—"

    def fetch_wishlist(self):
        cfg = dict(self.cfg)

        def work():
            try:
                result = core.sync_wishlist(cfg)
            except core.UploadError as e:
                result = {"estado": "error", "error": str(e)}
            except Exception as e:  # noqa: BLE001 - se enseña en la ventana
                result = {"estado": "error", "error": f"Error inesperado: {e}"}
            self.events.put(("wishlist", result))

        threading.Thread(target=work, daemon=True).start()

    def wishlist_loop(self):
        if self.cfg.get("clave"):
            self.fetch_wishlist()
        self.root.after(WISHLIST_EVERY_MS, self.wishlist_loop)

    def toggle_auto(self):
        self.cfg["auto"] = bool(self.auto.get())
        core.save_config(self.cfg)
        self.render()

    def send(self, automatic=False):
        if self.busy:
            return
        if self.retry_job:
            self.root.after_cancel(self.retry_job)
            self.retry_job = None
        self.busy = True
        self.retry_at = None
        self.render()
        cfg = dict(self.cfg)

        def work():
            try:
                self.events.put(("ok", core.send_now(cfg)))
            except core.UploadError as e:
                self.events.put(("error", e))
            except Exception as e:  # noqa: BLE001 - se enseña en la ventana
                self.events.put(("error", core.UploadError(f"Error inesperado: {e}", retry=False)))

        threading.Thread(target=work, daemon=True).start()

    def pump(self):
        try:
            while True:
                kind, data = self.events.get_nowait()
                if kind in ("version", "bajando", "bajada", "no actualizado"):
                    self.on_update(kind, data)
                    continue
                if kind == "wishlist":
                    self.state["wishlist_estado"] = data["estado"]
                    if data["estado"] == "ok":
                        self.state["wishlist_deseos"] = data.get("deseos", 0)
                        self.state["wishlist_bajada"] = time.time()
                    core.save_state(self.state)
                    self.render()
                    continue
                self.busy = False
                if kind == "ok":
                    self.attempt = 0
                    self.last_error = ""
                    now = time.time()
                    self.state["ultimo_envio"] = now
                    if data.get("botin"):
                        self.state["botin"] = {"nuevas": data["botin"].get("imported", 0), "t": now}
                    enviados = self.state.setdefault("enviados", {})
                    game = core.normalize_game_dir(self.cfg.get("carpeta", ""))
                    try:
                        for key, c in core.collect(game)["personajes"].items():
                            if key in data.get("saved", []) or key in data.get("older", []):
                                enviados[f"{c.get('reino')}-{c.get('nombre')}"] = c.get("capturado") or 0
                    except Exception:  # noqa: BLE001 - solo afecta a la marca «subido»
                        pass
                    core.save_state(self.state)
                    self.refresh_file()
                    self.fetch_wishlist()
                else:
                    self.last_error = str(data)
                    if data.retry:
                        self.attempt += 1
                        self.schedule_retry(core.next_delay(self.attempt), self.last_error)
                    else:
                        self.render()
        except queue_mod.Empty:
            pass
        if self.retry_at:
            self.render()
        self.root.after(1000 if self.retry_at else 300, self.pump)

    def schedule_retry(self, seconds, message):
        self.last_error = message
        self.retry_at = time.time() + seconds
        self.retry_job = self.root.after(int(seconds * 1000), lambda: self.send(automatic=True))
        self.render()

    def watch(self):
        """Mira si el juego ha vuelto a escribir el archivo; espera a que deje de cambiar."""
        game = core.normalize_game_dir(self.cfg.get("carpeta", ""))
        if game:
            mark = core.fingerprint(core.saved_variable_files(game) + core.rc_files(game))
            if self.seen is None:
                self.seen = mark
            elif mark != self.seen:
                if mark == self.stable:
                    self.seen = mark
                    self.refresh_file()
                    if self.auto.get() and not self.busy:
                        self.send(automatic=True)
                self.stable = mark
        self.root.after(WATCH_EVERY_MS, self.watch)


def main():
    root = tk.Tk()
    App(root)
    root.mainloop()


if __name__ == "__main__":
    main()
