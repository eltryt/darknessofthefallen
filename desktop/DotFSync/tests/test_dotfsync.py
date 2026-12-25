"""Pruebas del lector de SavedVariables y del envío. `python -m unittest discover -s tests`."""

import json
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import sync_core as core  # noqa: E402
from lua_reader import LuaError, loads, parse_saved_variables  # noqa: E402

# Inventado, con la misma forma que escribe el juego (comentarios «-- [n]», escapes, UTF-8).
SAMPLE = """
DotFSyncDB = {
\t["formato"] = 1,
\t["addon"] = "1.0.0",
\t["interfaz"] = 16001,
\t["personajes"] = {
\t\t["PvP-Tryt Urador"] = {
\t\t\t["nombre"] = "Tryt Urador",
\t\t\t["reino"] = "PvP",
\t\t\t["clase"] = "WARLOCK",
\t\t\t["claseNombre"] = "Brujo",
\t\t\t["nivel"] = 60,
\t\t\t["oro"] = 12843700,
\t\t\t["capturado"] = 1797600000,
\t\t\t["profesiones"] = {
\t\t\t\t{
\t\t\t\t\t["id"] = 197,
\t\t\t\t\t["nombre"] = "Sastrería",
\t\t\t\t\t["nivel"] = 300,
\t\t\t\t\t["max"] = 300,
\t\t\t\t}, -- [1]
\t\t\t},
\t\t\t["equipo"] = {
\t\t\t\t{
\t\t\t\t\t["hueco"] = 13,
\t\t\t\t\t["id"] = 19337,
\t\t\t\t\t["nombre"] = "The Black Book",
\t\t\t\t\t["enlace"] = "|cffa335ee|Hitem:19337::::::::60:::::|h[The Black Book]|h|r",
\t\t\t\t\t["ilvl"] = 76.5,
\t\t\t\t\t["calidad"] = 4,
\t\t\t\t\t["cantidad"] = 1,
\t\t\t\t}, -- [1]
\t\t\t},
\t\t\t["bolsas"] = {
\t\t\t\t{
\t\t\t\t\t["id"] = 6265,
\t\t\t\t\t["nombre"] = "Fragmento de \\"alma\\"\\n",
\t\t\t\t\t["cantidad"] = 28,
\t\t\t\t}, -- [1]
\t\t\t},
\t\t},
\t},
}
OtraVariable = nil
"""


class LuaReaderTest(unittest.TestCase):
    def test_reads_saved_variables(self):
        data = core._utf8(parse_saved_variables(SAMPLE.encode("utf-8").decode("latin-1")))
        db = data["DotFSyncDB"]
        char = db["personajes"]["PvP-Tryt Urador"]
        self.assertEqual(char["profesiones"][0]["nombre"], "Sastrería")
        self.assertEqual(char["equipo"][0]["ilvl"], 76.5)
        self.assertEqual(char["bolsas"][0]["nombre"], 'Fragmento de "alma"\n')
        self.assertIsNone(data["OtraVariable"])

    def test_values(self):
        self.assertEqual(loads("{1, 2, 3}"), [1, 2, 3])
        self.assertEqual(loads("{[1]='a', [3]='c'}"), {"1": "a", "3": "c"})
        self.assertEqual(loads("{a = true, ['b'] = false}"), {"a": True, "b": False})
        self.assertEqual(loads("-0x10"), -16)
        self.assertEqual(loads("1e3"), 1000.0)
        self.assertEqual(loads("[[largo]]"), "largo")
        self.assertEqual(loads('"\\65\\066"'), "AB")
        self.assertEqual(loads("{}"), [])

    def test_never_runs_code(self):
        for bad in ("os.execute('calc')", "{f()}", "{a = b}", "function() end", "{1 + 1}", '"x" .. "y"'):
            with self.assertRaises(LuaError, msg=bad):
                loads(bad)
        with self.assertRaises(LuaError):
            loads("{" * 100 + "}" * 100)


class _Handler(BaseHTTPRequestHandler):
    calls: list = []
    statuses: list = []
    officer = False

    def do_POST(self):  # noqa: N802
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        _Handler.calls.append((self.headers.get("Authorization"), body))
        status = _Handler.statuses.pop(0) if _Handler.statuses else 200
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        if self.path.endswith("/loot"):
            self.wfile.write(json.dumps({"ok": True, "imported": len(body["entregas"])}).encode())
            return
        keys = list(body["personajes"])
        marks = [
            {"clave": m["clave"], "id": m["id"], "t": m["t"], "r": "peticion", "texto": "Plazo ]=] cerrado"}
            for m in body.get("marcas", []) + body.get("recibidos", {}).get("marcas", [])
        ]
        self.wfile.write(json.dumps({"ok": status == 200, "saved": keys, "older": [], "marcas": marks, "repartos": _Handler.officer}).encode())

    def log_message(self, *args):
        pass


class UploadTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        sv = root / "_forever_" / "WTF" / "Account" / "123#1" / "SavedVariables"
        sv.mkdir(parents=True)
        (sv / "DotFSync.lua").write_text(SAMPLE, encoding="utf-8")
        core.PENDING_FILE = root / "pendiente.json"
        core.ANSWERS_FILE = root / "marcas.json"
        self.saved = sv / "DotFSync.lua"
        self.server = HTTPServer(("127.0.0.1", 0), _Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.cfg = {
            "url": f"http://127.0.0.1:{self.server.server_port}/api/dotfsync",
            "clave": "clave-de-prueba",
            "carpeta": str(root),  # la carpeta de encima de _forever_ también vale
        }
        _Handler.calls.clear()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def test_finds_forever_folder_and_sends(self):
        answer = core.send_now(self.cfg)
        self.assertEqual(answer["saved"], ["PvP-Tryt Urador"])
        auth, body = _Handler.calls[0]
        self.assertEqual(auth, "Bearer clave-de-prueba")
        self.assertEqual(body["personajes"]["PvP-Tryt Urador"]["nivel"], 60)
        self.assertFalse(core.PENDING_FILE.exists())

    def test_marks_are_sent_once_and_the_answer_reaches_the_game(self):
        mark = """	["marcas"] = {
		{
			["clave"] = "PvP-Tryt Urador",
			["personaje"] = "Tryt Urador",
			["id"] = 278615,
			["e"] = "B",
			["p"] = 1,
			["t"] = 1797600000,
		}, -- [1]
	},
"""
        with_mark = SAMPLE.replace('	["personajes"] = {', mark + '	["personajes"] = {', 1)
        self.saved.write_text(with_mark, encoding="utf-8")
        core.send_now(self.cfg)
        self.assertEqual(_Handler.calls[0][1]["marcas"][0]["id"], 278615)
        # El juego aún la tiene en su archivo, pero ya está contestada.
        core.send_now(self.cfg)
        self.assertNotIn("marcas", _Handler.calls[1][1])
        game = Path(self.tmp.name) / "_forever_"
        core.addon_dir(game).mkdir(parents=True)
        body = core.write_wishlist(game, "DWISH;1;x;1").read_text(encoding="utf-8")
        self.assertIn("[=[\nPvP-Tryt Urador|278615|1797600000]=]", body)
        self.assertIn("texto = [==[\nPlazo ]=] cerrado]==]", body)
        # Cuando el juego la borra, su respuesta se olvida.
        self.saved.write_text(SAMPLE, encoding="utf-8")
        core.send_now(self.cfg)
        self.assertEqual(core.load_answers(), {})

    def test_forwards_what_other_addons_passed(self):
        passed = """	["recibidos"] = {
		["PvP-Mishuko Uchiha"] = {
			["nombre"] = "Mishuko Uchiha",
			["reino"] = "PvP",
			["capturado"] = 1797600000,
		},
	},
	["marcasRecibidas"] = {
		{
			["clave"] = "PvP-Mishuko Uchiha",
			["personaje"] = "Mishuko Uchiha",
			["id"] = 278615,
			["e"] = "B",
			["t"] = 1797600000,
		}, -- [1]
	},
"""
        text = SAMPLE.replace('	["personajes"] = {', passed + '	["personajes"] = {', 1)
        self.saved.write_text(text, encoding="utf-8")
        core.send_now(self.cfg)
        sent = _Handler.calls[0][1]
        self.assertEqual(list(sent["personajes"]), ["PvP-Tryt Urador"])
        self.assertEqual(list(sent["recibidos"]["personajes"]), ["PvP-Mishuko Uchiha"])
        self.assertEqual(sent["recibidos"]["marcas"][0]["id"], 278615)
        self.assertIn("PvP-Mishuko Uchiha|278615|1797600000", core.load_answers())
        core.send_now(self.cfg)
        self.assertEqual(_Handler.calls[1][1]["recibidos"]["marcas"], [])

    def test_rc_history_goes_up_only_for_loot_officers(self):
        rc = """RCLootCouncilDB = {
["global"] = {
["log"] = {
"<10:33:13> RCLootCouncilLootDB = roto { [",
},
},
["profiles"] = {
["Default"] = {
["responses"] = {
["default"] = {
{
["text"] = "Antiguo",
},
nil,
nil,
{
["text"] = "Offspec",
},
},
},
},
},
["profileKeys"] = {
},
}
RCLootCouncilLootDB = {
["factionrealm"] = {
["Alliance - PvP"] = {
["Mishuko Uchiha"] = {
{
["id"] = "1797546434-3",
["response"] = "Bis",
["instance"] = "Onyxia's Lair-40 Player",
["boss"] = "Onyxia",
["owner"] = "Tryt Urador",
["lootWon"] = "|cnIQ4:|Hitem:279031::::::::60|h[Máscara]|h|r",
["isAwardReason"] = false,
["note"] = "Es mi bis",
["responseID"] = 1,
["votes"] = 2,
["typeCode"] = "default",
["sessionResponses"] = {
["Mishuko Uchiha"] = {
["ilvl"] = 60,
},
["Aka Bigboss"] = {
["response"] = 1,
["votes"] = 1,
["note"] = "también",
},
["Pop Khaos"] = {
["response"] = 3,
["note"] = false,
},
["Sorik Ko"] = {
["response"] = 4,
},
},
},
{
["id"] = "1797546312-1",
["response"] = "Disenchant",
["lootWon"] = "|cnIQ4:|Hitem:1|h[Master's Belt]|h|r",
["isAwardReason"] = true,
},
},
},
},
}
"""
        (self.saved.parent / "RCLootCouncil.lua").write_text(rc, encoding="utf-8")
        core.send_now(self.cfg)
        self.assertEqual(len(_Handler.calls), 1)
        _Handler.officer = True
        self.addCleanup(setattr, _Handler, "officer", False)
        answer = core.send_now(self.cfg)
        self.assertEqual(answer["botin"]["imported"], 2)
        awards = _Handler.calls[-1][1]["entregas"]
        self.assertEqual([a["motivo"] for a in awards], [True, False])
        self.assertEqual(awards[1], {
            "id": "1797546434-3", "jugador": "Mishuko Uchiha", "objeto": "Máscara", "idObjeto": 279031, "respuesta": "Bis",
            "banda": "Onyxia's Lair-40 Player", "jefe": "Onyxia", "nota": "Es mi bis",
            "reparte": "Tryt Urador", "motivo": False, "votos": 2,
            "respuestas": [
                {"jugador": "Aka Bigboss", "respuesta": "Bis", "votos": 1, "nota": "también"},
                {"jugador": "Pop Khaos", "respuesta": "Minor Upgrade", "votos": 0, "nota": ""},
                {"jugador": "Sorik Ko", "respuesta": "Offspec", "votos": 0, "nota": ""},
            ],
        })
        self.assertEqual((awards[0]["votos"], awards[0]["respuestas"]), (None, []))

    def test_gargul_awards_noted_by_the_addon_go_up_too(self):
        noted = """	["entregas"] = {
		{
			["id"] = "1798241173-278548",
			["t"] = 1798241173,
			["jugador"] = "Mishuko Uchiha",
			["objeto"] = "Máscara",
			["idObjeto"] = 278548,
			["banda"] = "Guarida de Onyxia",
			["jefe"] = "Onyxia",
			["reparte"] = "Infusiones Fumables",
		}, -- [1]
		{
			["id"] = "1798241174-1",
		}, -- [2]
	},
"""
        self.saved.write_text(SAMPLE.replace('	["personajes"] = {', noted + '	["personajes"] = {', 1), encoding="utf-8")
        _Handler.officer = True
        self.addCleanup(setattr, _Handler, "officer", False)
        core.send_now(self.cfg)
        self.assertEqual(_Handler.calls[-1][1]["entregas"], [{
            "id": "1798241173-278548", "jugador": "Mishuko Uchiha", "objeto": "Máscara", "idObjeto": 278548,
            "banda": "Guarida de Onyxia", "jefe": "Onyxia", "reparte": "Infusiones Fumables",
            "fuente": "gargul", "respuestas": [],
        }])

    def test_keeps_data_when_the_web_fails(self):
        _Handler.statuses[:] = [503]
        with self.assertRaises(core.UploadError) as caught:
            core.send_now(self.cfg)
        self.assertTrue(caught.exception.retry)
        self.assertEqual(list(core.pending()["personajes"]), ["PvP-Tryt Urador"])

    def test_bad_key_is_not_retried(self):
        _Handler.statuses[:] = [401]
        with self.assertRaises(core.UploadError) as caught:
            core.send_now(self.cfg)
        self.assertFalse(caught.exception.retry)

    def test_no_connection_is_retried(self):
        cfg = dict(self.cfg, url="http://127.0.0.1:9/api/dotfsync")
        with self.assertRaises(core.UploadError) as caught:
            core.send_now(cfg)
        self.assertTrue(caught.exception.retry)

    def test_backoff_grows_to_an_hour(self):
        self.assertLess(core.next_delay(1), 70)
        self.assertGreater(core.next_delay(4), 400)
        self.assertLessEqual(core.next_delay(30), 3600 * 1.15)


class WishlistFileTest(unittest.TestCase):
    def test_long_string_level_avoids_the_text(self):
        self.assertEqual(core.lua_long_string("a"), "[=[\na]=]")
        self.assertEqual(core.lua_long_string("x ]=] y"), "[==[\nx ]=] y]==]")

    def test_written_only_inside_the_addon_folder(self):
        with tempfile.TemporaryDirectory() as tmp:
            game = Path(tmp)
            core.ANSWERS_FILE = game / "marcas.json"
            self.assertIsNone(core.write_wishlist(game, "DWISH;1;x;1"))
            core.addon_dir(game).mkdir(parents=True)
            path = core.write_wishlist(game, "DWISH;1;x;1\nW;19337;Ana;B;1;0;", now=1797600000)
            body = path.read_text(encoding="utf-8")
            self.assertIn("bajada = 1797600000", body)
            self.assertIn("texto = [=[\nDWISH;1;x;1\nW;19337;Ana;B;1;0;]=]", body)
            self.assertEqual(path.name, "Wishlist.lua")


if __name__ == "__main__":
    unittest.main()
