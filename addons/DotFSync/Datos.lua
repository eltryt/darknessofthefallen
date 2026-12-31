-- DotFSync · la wishlist de la web dentro del juego.
--
-- El programa DotFSync la baja de darknessofthefallen.com y la escribe en Wishlist.lua, dentro
-- de esta carpeta: entera con la clave de un rango que ve todas las wishlists (oficiales de
-- botín, líderes de raid y más); con las demás claves, solo la tuya («mia»). El juego lo lee al entrar o con /reload: no hay que
-- copiar ni pegar nada. Formato del texto (public/addon-export.js), una línea por registro:
--   DWISH;1;<fecha legible>;<marca de tiempo>[;mia | ;pasa]
--   R;<nombre>;<CLASE en inglés>;<asistencia del mes 0-100>;<objetos recibidos este mes>;<nombre y apellido>[;<especialización, como en Bis.lua>]
--   W;<id del objeto>;<nombre>;<B|M|m: BiS, Mejora mayor, Mejora menor>;<prioridad 1-5>;<1 si ya lo tiene>;<nota>;<nombre y apellido>
--   H;<id del objeto>;<nombre y apellido>;<P|S: mano principal o secundaria>;<B|M|m>;<prioridad>;<1 si ya lo tiene>;<nota>
--     (una por mano, solo en las armas de una mano pedidas para la secundaria o para las dos)
--   L;<nombre y apellido>;<id del objeto o 0>;<B|M|m|O: offspec|vacío: no consta>;<marca de tiempo>;<nombre del objeto>;<jefe>
--     (una por objeto recibido, el último primero)
--   I;<id del objeto>;<nombre del objeto>;<jefe>
local _, ns = ...

ns.ACENTO = "|cffff7a80" -- el carmesí del logo, aclarado para leerse sobre negro
function ns.Avisar(msg) DEFAULT_CHAT_FRAME:AddMessage(ns.ACENTO .. "DotFSync|r: " .. msg) end

-- Los nombres antiguos (GetItemInfo, SendChatMessage, ChatEdit_InsertLink) solo existen si el juego
-- tiene encendida la opción loadDeprecationFallbacks, y no todos la tienen: siempre estos.
-- A medio cargar, el juego puede dar el nombre vacío («») en vez de nada: cuenta como que aún no lo sabe.
local PedirInfo = (C_Item and C_Item.GetItemInfo) or GetItemInfo
function ns.InfoObjeto(id)
	local nombre, enlace, calidad = PedirInfo(id)
	if nombre == "" then return nil end
	return nombre, enlace, calidad
end
ns.Decir = (C_ChatInfo and C_ChatInfo.SendChatMessage) or SendChatMessage
function ns.Enlazar(id)
	local _, enlace = ns.InfoObjeto(id)
	local poner = (ChatFrameUtil and ChatFrameUtil.InsertLink) or ChatEdit_InsertLink
	if enlace and poner then poner(enlace) end
end

local function SinReino(n) return n and (n:gsub("%-.*$", "")) or "" end
local function Clave(n) return string.lower(SinReino(n)) end
ns.Clave = Clave

-- Para buscar: en minúsculas y sin tildes (el juego solo pasa a minúsculas las letras inglesas)
local LETRAS = { ["á"] = "a", ["à"] = "a", ["ä"] = "a", ["â"] = "a", ["Á"] = "a", ["À"] = "a", ["Ä"] = "a", ["Â"] = "a",
	["é"] = "e", ["è"] = "e", ["ë"] = "e", ["ê"] = "e", ["É"] = "e", ["È"] = "e", ["Ë"] = "e", ["Ê"] = "e",
	["í"] = "i", ["ì"] = "i", ["ï"] = "i", ["î"] = "i", ["Í"] = "i", ["Ì"] = "i", ["Ï"] = "i", ["Î"] = "i",
	["ó"] = "o", ["ò"] = "o", ["ö"] = "o", ["ô"] = "o", ["Ó"] = "o", ["Ò"] = "o", ["Ö"] = "o", ["Ô"] = "o",
	["ú"] = "u", ["ù"] = "u", ["ü"] = "u", ["û"] = "u", ["Ú"] = "u", ["Ù"] = "u", ["Ü"] = "u", ["Û"] = "u",
	["ñ"] = "n", ["Ñ"] = "n", ["ç"] = "c", ["Ç"] = "c" }
local planos = {}
function ns.Plano(texto)
	texto = texto or ""
	local p = planos[texto]
	if not p then
		p = texto:lower()
		for letra, sin in pairs(LETRAS) do p = p:gsub(letra, sin) end
		planos[texto] = p
	end
	return p
end

ns.ESTADOS = {
	B = { orden = 0, texto = "BiS", color = "|cffffb54a" },
	M = { orden = 1, texto = "Mejora mayor", color = "|cffb7a6ff" },
	m = { orden = 2, texto = "Mejora menor", color = "|cff7fc0ff" },
}

-- ---------------------------------------------------------------------------------------
-- Leer el texto que dejó el programa
-- ---------------------------------------------------------------------------------------
local function Campos(linea)
	local l = {}
	for c in (linea .. ";"):gmatch("(.-);") do l[#l + 1] = c end
	return l
end

local function Leer(texto)
	texto = (texto or ""):gsub("\r", "")
	local d = { raiders = {}, deseos = {}, objetos = {}, porJugador = {}, manos = {}, recibidos = {}, nDeseos = 0 }
	local cabecera = false
	local cortos = {} -- cuántos comparten el nombre sin apellido
	for linea in texto:gmatch("[^\n]+") do
		linea = linea:gsub("^%s+", ""):gsub("%s+$", "")
		local c = Campos(linea)
		if c[1] == "DWISH" then
			if c[2] ~= "1" then return nil, "la wishlist es de una versión más nueva: actualiza el addon." end
			cabecera = true
			d.fecha = c[3]
			d.t = tonumber(c[4])
			d.mia = c[5] == "mia"
			d.pasa = c[5] == "pasa" -- su clave puede cambiar la wishlist de otros
		elseif c[1] == "R" and c[2] and c[2] ~= "" then
			local entero = (c[6] and c[6] ~= "") and c[6] or c[2]
			cortos[c[2]] = (cortos[c[2]] or 0) + 1
			d.raiders[Clave(entero)] = { n = c[2], entero = entero, clase = c[3], asist = tonumber(c[4]), botin = tonumber(c[5]),
				spec = c[7] ~= "" and c[7] or nil }
		elseif c[1] == "W" then
			local id = tonumber(c[2])
			if id and c[3] and c[3] ~= "" and ns.ESTADOS[c[4]] then
				local k = Clave((c[8] and c[8] ~= "") and c[8] or c[3])
				local w = { id = id, n = c[3], clave = k, e = c[4], p = tonumber(c[5]) or 5, tiene = c[6] == "1",
					nota = (c[7] and c[7] ~= "") and c[7] or nil }
				d.deseos[id] = d.deseos[id] or {}
				table.insert(d.deseos[id], w)
				d.porJugador[k] = d.porJugador[k] or {}
				table.insert(d.porJugador[k], w)
				d.nDeseos = d.nDeseos + 1
			end
		elseif c[1] == "H" then
			local id = tonumber(c[2])
			if id and c[3] and (c[4] == "P" or c[4] == "S") and ns.ESTADOS[c[5]] then
				local k = Clave(c[3])
				d.manos[k] = d.manos[k] or {}
				d.manos[k][id] = d.manos[k][id] or {}
				d.manos[k][id][c[4]] = { e = c[5], p = tonumber(c[6]) or 5, tiene = c[7] == "1",
					nota = (c[8] and c[8] ~= "") and c[8] or nil }
			end
		elseif c[1] == "L" and c[2] and c[2] ~= "" then
			local k, id = Clave(c[2]), tonumber(c[3])
			d.recibidos[k] = d.recibidos[k] or {}
			table.insert(d.recibidos[k], { id = id and id > 0 and id or nil, e = c[4] or "", t = tonumber(c[5]) or 0,
				nombre = c[6] or "", jefe = c[7] or "", diez = c[8] == "10" or nil })
		elseif c[1] == "I" then
			local id = tonumber(c[2])
			if id then d.objetos[id] = { nombre = c[3], jefe = c[4] } end
		end
	end
	if not cabecera then return nil, "el archivo de la wishlist está dañado: vuelve a abrir el programa." end
	-- Si dos se llaman igual, se enseñan con el apellido
	for _, r in pairs(d.raiders) do
		if cortos[r.n] > 1 then r.n = r.entero end
	end
	for clave, lista in pairs(d.porJugador) do
		local r = d.raiders[clave]
		for _, w in ipairs(lista) do w.n = r and r.n or w.n end
	end
	return d
end

-- ¿La que bajó el programa es la de todos?
function ns.EnteraPropia()
	local w = DotFSyncWishlist
	return type(w) == "table" and type(w.texto) == "string" and not w.texto:match("^%s*DWISH;[^\n]*;mia%s*\n") or false
end
-- La entera que pasó otro oficial, con lo mío al día si lo mío es más nuevo.
local function ConLoMio(entera, mia)
	local function Fecha(texto) return tonumber(texto:match("^%s*DWISH;1;[^;\n]*;(%d+)")) or 0 end
	local yo = mia and mia:match("\nR;[^;\n]*;[^;\n]*;[^;\n]*;[^;\n]*;([^;\r\n]+)")
	if not yo or Fecha(mia) <= Fecha(entera) then return entera end
	local l = {}
	local function EsMia(linea)
		local c = Campos(linea)
		return (c[1] == "W" and c[8] == yo) or (c[1] == "H" and c[3] == yo)
	end
	for linea in entera:gmatch("[^\r\n]+") do if not EsMia(linea) then l[#l + 1] = linea end end
	for linea in mia:gmatch("[^\r\n]+") do if EsMia(linea) then l[#l + 1] = linea end end
	return table.concat(l, "\n")
end

local datos, motivo
-- La wishlist, o nil y el motivo (para la ventana).
function ns.Datos()
	if datos or motivo then return datos, motivo end
	local w = DotFSyncWishlist
	if type(w) ~= "table" or type(w.texto) ~= "string" then
		-- Sin el programa: la que le pasó el addon de un oficial (Compartir.lua)
		local nombre, reino = ns.Identidad()
		w = DotFSyncDB and DotFSyncDB.prestadas and DotFSyncDB.prestadas[(reino or "") .. "-" .. (nombre or "")]
	end
	local e = not ns.EnteraPropia() and ns.MiEntera and ns.MiEntera()
	if e then w = { texto = ConLoMio(e.texto, type(w) == "table" and w.texto or nil), bajada = e.bajada, de = e.de } end
	if type(w) ~= "table" or type(w.texto) ~= "string" then
		motivo = "sin archivo"
		return nil, motivo
	end
	datos, motivo = Leer(w.texto)
	if datos then
		datos.bajada, datos.de = tonumber(w.bajada), e and w.de or nil
		ns.ContarPuesto(datos)
	end
	return datos, motivo
end

function ns.Refrescar() datos, motivo = nil, nil end

-- ---------------------------------------------------------------------------------------
-- Lo que llevas puesto ya lo tienes, aunque la web aún no lo sepa. Una pieza de conjunto cuenta
-- como la ficha por la que se cambia (Piezas.lua). La web hace lo mismo al subir el equipo.
-- ---------------------------------------------------------------------------------------
local fichaDe
-- { [id del botín] = cuántos llevo puestos }
function ns.Puesto()
	if not ns.Op("puesto") then return {} end
	if not fichaDe then
		fichaDe = {}
		for ficha, piezas in pairs(ns.PIEZAS or {}) do
			for _, id in ipairs(piezas) do fichaDe[id] = ficha end
		end
	end
	local l = {}
	for hueco = 1, 19 do
		local id = GetInventoryItemID("player", hueco)
		if id then
			id = fichaDe[id] or id
			l[id] = (l[id] or 0) + 1
		end
	end
	return l
end
function ns.ContarPuesto(d)
	local yo = ns.MiClave and ns.MiClave()
	if not yo then return end
	local mios, manos = d.porJugador[yo] or {}, d.manos[yo] or {}
	local puesto = ns.Puesto()
	for _, w in ipairs(mios) do
		local n, m = puesto[w.id], manos[w.id]
		if n and not m then
			w.puesto = not w.tiene
			w.tiene = true
		elseif n then
			-- Pedida para las manos: cada una puesta cuenta para una, primero la principal
			local falta
			for _, mano in ipairs({ "P", "S" }) do if m[mano] and m[mano].tiene then n = n - 1 end end
			for _, mano in ipairs({ "P", "S" }) do
				local x = m[mano]
				if x and not x.tiene and n > 0 then
					x.tiene, x.puesto = true, true
					n = n - 1
				end
				if x and not x.tiene then falta = falta or x end
			end
			if falta then
				w.e, w.p, w.nota = falta.e, falta.p, falta.nota
			else
				w.puesto = not w.tiene
				w.tiene = true
			end
		end
	end
end
-- Al cambiarse de equipo: solo se vuelve a leer si cambia algo del botín de raid
local firma
function ns.EquipoCambiado()
	local l = {}
	for id, n in pairs(ns.Puesto()) do if ns.DelBotin(id) then l[#l + 1] = id .. "x" .. n end end
	table.sort(l)
	local nueva = table.concat(l, " ")
	if nueva == firma then return end
	firma = nueva
	ns.Refrescar()
	if ns.Pintar then ns.Pintar() end
end

-- ---------------------------------------------------------------------------------------
-- Quién quiere un objeto, en el orden de la web: lo que pide → prioridad → asistencia → menos botín
-- ---------------------------------------------------------------------------------------
-- La banda puede dar «Mishuko» y la web «Mishuko Uchiha», o al revés: el nombre solo vale
-- cuando a uno de los dos le falta el apellido, para no confundir a dos que se llaman igual.
local function NombreDe(unidad)
	local nombre, apellido = UnitName(unidad)
	if nombre and apellido and apellido ~= "" and RegionalUniqueNamesEnabled and RegionalUniqueNamesEnabled() then
		return nombre .. " " .. apellido
	end
	return nombre
end
-- La lista se lee una vez por fotograma: al buscar se pregunta por cientos de objetos seguidos.
local bandaCuando, bandaNombres, bandaPrimeras
function ns.EnBanda()
	if bandaCuando == GetTime() then return bandaNombres, bandaPrimeras end
	local l, primeras = {}, {}
	if IsInRaid() or IsInGroup() then
		for i = 1, GetNumGroupMembers() do
			local nombre = IsInRaid() and GetRaidRosterInfo(i)
				or NombreDe(i == 1 and "player" or "party" .. (i - 1))
			local k = nombre and Clave(nombre) or ""
			if k ~= "" then
				l[k] = true
				primeras[k:match("^(%S+)") or k] = true
			end
		end
	end
	bandaCuando, bandaNombres, bandaPrimeras = GetTime(), l, primeras
	return l, primeras
end
local function Dentro(banda, primeras, k)
	return banda[k] or banda[k:match("^(%S+)") or k] or primeras[k] or false
end

function ns.Candidatos(id)
	local d = ns.Datos()
	local lista = d and d.deseos[id]
	if not lista then return {}, false end
	local banda, primeras = ns.EnBanda()
	local enGrupo = next(banda) ~= nil
	local l = {}
	for _, w in ipairs(lista) do
		local r = d.raiders[w.clave] or {}
		l[#l + 1] = {
			n = w.n, clave = w.clave, e = w.e, p = w.p, tiene = w.tiene, nota = w.nota,
			clase = r.clase, asist = r.asist, botin = r.botin,
			dentro = not enGrupo or Dentro(banda, primeras, w.clave),
		}
	end
	table.sort(l, function(a, b)
		if a.tiene ~= b.tiene then return not a.tiene end
		if a.dentro ~= b.dentro then return a.dentro end
		local ea, eb = ns.ESTADOS[a.e].orden, ns.ESTADOS[b.e].orden
		if ea ~= eb then return ea < eb end
		if a.p ~= b.p then return a.p < b.p end
		if (a.asist or 0) ~= (b.asist or 0) then return (a.asist or 0) > (b.asist or 0) end
		if (a.botin or 0) ~= (b.botin or 0) then return (a.botin or 0) < (b.botin or 0) end
		return a.n < b.n
	end)
	return l, enGrupo
end

-- La wishlist de un jugador: lo que no tiene primero, por estado y prioridad.
function ns.DeseosDe(clave)
	local d = ns.Datos()
	local l = {}
	for _, w in ipairs(d and d.porJugador[clave] or {}) do l[#l + 1] = w end
	table.sort(l, function(a, b)
		if a.tiene ~= b.tiene then return not a.tiene end
		local ea, eb = ns.ESTADOS[a.e].orden, ns.ESTADOS[b.e].orden
		if ea ~= eb then return ea < eb end
		if a.p ~= b.p then return a.p < b.p end
		return a.id < b.id
	end)
	return l
end

-- Lo de Barrow Deeps, la raid de 10: se enseña aparte y no cuenta para el council. La web lo dice en la fila («;10»);
-- con una wishlist de antes, se mira de qué raid sale el objeto.
local function EsDeDiez(o)
	local info = o.id and ns.DelBotin(o.id)
	return o.diez or info ~= nil and info ~= false and info.raid.id == "barrow"
end
-- Lo que se ha llevado un personaje y cuántos de cada tipo («O»: offspec o sin tipo); diez: los que no cuentan.
function ns.Recibidos(clave)
	local d = ns.Datos()
	local l = d and d.recibidos[clave] or {}
	local n = { B = 0, M = 0, m = 0, O = 0, total = 0, mes = 0, diez = 0 }
	local mes = date("!%Y-%m", d and d.t or time())
	for _, o in ipairs(l) do
		if EsDeDiez(o) then
			o.diez = true
			n.diez = n.diez + 1
		else
			local e = ns.ESTADOS[o.e] and o.e or "O"
			n[e], n.total = n[e] + 1, n.total + 1
			if date("!%Y-%m", o.t) == mes then n.mes = n.mes + 1 end
		end
	end
	return l, n
end

-- La tabla de reparto: todos los de la wishlist y los que han recibido algo.
function ns.Reparto()
	local d = ns.Datos()
	local banda, primeras = ns.EnBanda()
	local enGrupo = next(banda) ~= nil
	local l = {}
	for clave, r in pairs(d and d.raiders or {}) do
		local _, n = ns.Recibidos(clave)
		n.n, n.clave, n.clase, n.asist = r.n, clave, r.clase, r.asist
		n.dentro = not enGrupo or Dentro(banda, primeras, clave)
		l[#l + 1] = n
	end
	return l, enGrupo
end

-- ---------------------------------------------------------------------------------------
-- BiS de Wowhead (Bis.lua): solo recomienda, nunca marca nada
-- ---------------------------------------------------------------------------------------
ns.RANGOS = { "BiS", "2.ª opción", "3.ª opción" } -- «BiS», «Great» y «Good» en Wowhead
-- Las especializaciones de una clase: { { id, nombre, bis }, … }
function ns.Specs(clase) return ns.BIS and ns.BIS[clase or ""] or {} end
local function Spec(clase, id)
	for _, s in ipairs(ns.Specs(clase)) do if s.id == id then return s end end
end
local function MiSitio()
	local nombre, reino = ns.Identidad()
	return (reino or "") .. "-" .. (nombre or "")
end
-- La mía y de dónde sale: la elegida en Ajustes o, si no hay, la que tengo en la web.
function ns.MiSpec()
	local _, clase = UnitClass("player")
	local s = Spec(clase, (DotFSyncOpciones.specs or {})[MiSitio()])
	if s then return s, "elegida" end
	local d, yo = ns.Datos(), ns.MiClave()
	local r = d and yo and d.raiders[yo]
	s = r and Spec(clase, r.spec)
	if s then return s, "web" end
end
-- id nil: volver a la de la web. «no»: no volver a preguntar.
function ns.ElegirSpec(id)
	DotFSyncOpciones.specs = DotFSyncOpciones.specs or {}
	DotFSyncOpciones.specs[MiSitio()] = id
end
function ns.PreguntarSpec()
	local _, clase = UnitClass("player")
	return ns.Op("wowhead") and #ns.Specs(clase) > 0 and not ns.MiSpec() and (DotFSyncOpciones.specs or {})[MiSitio()] ~= "no"
end
-- Qué dice Wowhead del objeto para mí: 1 BiS, 2 muy bueno, 3 bueno, nil nada; y mi especialización
function ns.MiBis(id)
	if not ns.Op("wowhead") then return nil end
	local s = ns.MiSpec()
	return s and s.bis[id], s
end
-- Lo mismo para otro jugador, con la especialización que tiene en la web
function ns.BisDe(clave, id)
	if not ns.Op("wowheadOtros") then return nil end
	local d = ns.Datos()
	local r = d and d.raiders[clave]
	local s = r and (clave == ns.MiClave() and ns.MiSpec() or Spec(r.clase, r.spec))
	if not s then return nil end
	return id and s.bis[id], s
end
local HUECOS = { "Cabeza", "Cuello", "Hombro", "Espalda", "Pecho", "Muñeca", "Manos", "Cintura", "Piernas", "Pies", "Dedo", "Anillo", "Alhaja",
	"Dos manos", "Una mano", "Mano principal", "Mano secundaria", "Mano izquierda", "A distancia", "Arma arrojadiza", "Reliquia" }
-- Las fichas de conjunto no dicen el hueco en su tipo, pero sí en su nombre
local FICHAS = { Helm = "Cabeza", Pauldrons = "Hombro", Chestguard = "Pecho", Gloves = "Manos", Leggings = "Piernas", Boots = "Pies" }
function ns.Hueco(info)
	if info.tipo:find("^Sostener") then return "Mano izquierda" end
	if info.tipo ~= "" then return info.tipo:match("^(.-) ·") or info.tipo end
	return FICHAS[info.nombre:match("^Corrupted (%a+) of the") or ""] or "Otros"
end
-- La lista entera de Wowhead para una especialización, por hueco y de mejor a peor
function ns.ListaBis(s)
	local l = {}
	for id, rango in pairs(s and s.bis or {}) do
		local info = ns.DelBotin(id)
		if info then
			local hueco, orden = ns.Hueco(info), 99
			for i, h in ipairs(HUECOS) do if hueco:find(h, 1, true) == 1 then orden = i break end end
			l[#l + 1] = { id = id, rango = rango, hueco = hueco, orden = orden, jefe = info.jefe.nombre }
		end
	end
	table.sort(l, function(a, b)
		if a.orden ~= b.orden then return a.orden < b.orden end
		if a.rango ~= b.rango then return a.rango < b.rango end
		return a.id < b.id
	end)
	return l
end

function ns.ColorClase(clase)
	local c = clase and RAID_CLASS_COLORS and RAID_CLASS_COLORS[clase]
	return c and c.colorStr and ("|c" .. c.colorStr) or "|cffffffff"
end

-- Icono del objeto: el juego lo sabe aunque el objeto no esté en caché.
function ns.Icono(id)
	local icon = (C_Item and C_Item.GetItemIconByID and C_Item.GetItemIconByID(id)) or (GetItemIcon and GetItemIcon(id))
	return icon or 134400 -- interrogación
end

-- Nombre y calidad. Aún sin cargar en el juego: los de las tablas de botín o de la wishlist
local function NombreCalidad(id)
	local nombre, _, calidad = ns.InfoObjeto(id)
	if nombre then return nombre, calidad end
	local d, info = ns.Datos(), ns.DelBotin(id)
	return info and info.nombre or (d and d.objetos[id] and d.objetos[id].nombre) or ("Objeto " .. id), info and info.calidad or 4
end
function ns.Nombre(id)
	local nombre, calidad = NombreCalidad(id)
	local c = ITEM_QUALITY_COLORS and ITEM_QUALITY_COLORS[calidad or 1]
	return (c and c.hex or "|cffffffff") .. nombre .. "|r"
end
-- Para el marco de su icono
function ns.ColorCalidad(id)
	local _, calidad = NombreCalidad(id or 0)
	local c = id and ITEM_QUALITY_COLORS and ITEM_QUALITY_COLORS[calidad or 1]
	if not c or not c.r then return 0.32, 0.29, 0.33 end
	return c.r * 0.75, c.g * 0.75, c.b * 0.75
end

-- ---------------------------------------------------------------------------------------
-- Descripción emergente de los objetos: quién lo pide
-- ---------------------------------------------------------------------------------------
local function AlTooltipObjeto(tt, id)
	if not id then return end
	local rango, s = ns.MiBis(id)
	if rango then tt:AddDoubleLine("Wowhead: " .. ns.RANGOS[rango], s.nombre, 0.87, 0.88, 0.9, 0.68, 0.67, 0.7) end
	if not ns.Op("tooltip") or not ns.Datos() then return end
	local l, enGrupo = ns.Candidatos(id)
	if #l == 0 then return end
	tt:AddLine(" ")
	tt:AddLine(ns.ACENTO .. "Darkness · wishlist|r")
	local porEstado, tienen = { B = {}, M = {}, m = {} }, {}
	for _, c in ipairs(l) do
		if c.tiene then
			tienen[#tienen + 1] = c.n
		elseif enGrupo and not c.dentro then
			table.insert(porEstado[c.e], "|cff8d8478" .. c.n .. " (fuera)|r")
		else
			table.insert(porEstado[c.e], ns.ColorClase(c.clase) .. c.n .. "|r")
		end
	end
	for _, e in ipairs({ "B", "M", "m" }) do
		if #porEstado[e] > 0 then
			tt:AddDoubleLine(ns.ESTADOS[e].color .. ns.ESTADOS[e].texto .. "|r", table.concat(porEstado[e], ", "))
		end
	end
	if #tienen > 0 then tt:AddLine("Ya lo tiene: " .. table.concat(tienen, ", "), 0.62, 0.57, 0.5, true) end
	tt:Show()
end

local function IdDe(enlace) return tonumber((enlace or ""):match("item:(%d+)") or "") end
ns.IdDe = IdDe
-- Si el addon antiguo DarknessWishlist sigue activo, ya pone estas líneas: no se repiten.
local function Duplicado() return C_AddOns and C_AddOns.IsAddOnLoaded and C_AddOns.IsAddOnLoaded("DarknessWishlist") end
if TooltipDataProcessor and TooltipDataProcessor.AddTooltipPostCall and Enum and Enum.TooltipDataType then
	TooltipDataProcessor.AddTooltipPostCall(Enum.TooltipDataType.Item, function(tt, info)
		if (tt ~= GameTooltip and tt ~= ItemRefTooltip) or Duplicado() then return end
		pcall(AlTooltipObjeto, tt, info and info.id)
	end)
else
	for _, tt in ipairs({ GameTooltip, ItemRefTooltip }) do
		if tt and tt.HookScript then
			pcall(tt.HookScript, tt, "OnTooltipSetItem", function(self)
				if Duplicado() then return end
				local _, enlace = self:GetItem()
				pcall(AlTooltipObjeto, self, IdDe(enlace))
			end)
		end
	end
end
