-- DotFSync · marcar objetos desde el juego, como en la wishlist de la web.
--
-- El juego no puede escribir en internet: la marca se guarda en DotFSyncDB.marcas, el programa
-- la sube después de un /reload y deja la respuesta de la web en Wishlist.lua
-- (DotFSyncRespuestas["Reino-Nombre|id|t"] = { r = "ok" | "peticion" | "error", texto }).
-- La nota (para los oficiales) va en la misma marca; sin ella, la web deja la que hubiera.
-- Un arma de una mano se marca mano por mano (mano = "P" o "S") si la clase lleva dos.
-- Reglas: BiS es siempre prioridad 1; Mejora mayor y Mejora menor van de 1 a 5.
local _, ns = ...

local CADUCA = 7 * 86400 -- una petición o un aviso contestado deja de enseñarse a la semana

-- ---------------------------------------------------------------------------------------
-- El botín de cada jefe (Botin.lua), por id de objeto
-- ---------------------------------------------------------------------------------------
local porId, porEncuentro
local function Indexar()
	porId, porEncuentro = {}, {}
	for _, raid in ipairs(ns.BOTIN or {}) do
		for _, jefe in ipairs(raid.jefes) do
			if jefe.enc then porEncuentro[jefe.enc] = { raid = raid, jefe = jefe } end
			for _, o in ipairs(jefe.objetos) do
				porId[o[1]] = porId[o[1]] or { nombre = o[2], calidad = o[3], tipo = o[4], jefe = jefe, raid = raid }
			end
		end
	end
end
function ns.DelBotin(id)
	if not porId then Indexar() end
	return porId[id]
end
function ns.DelEncuentro(enc)
	if not porEncuentro then Indexar() end
	return porEncuentro[enc]
end

-- ---------------------------------------------------------------------------------------
-- Patrones: solo los pide quien tiene la profesión
-- ---------------------------------------------------------------------------------------
-- Subclase de las recetas del juego → { id de la profesión, nombre, nombre en inglés }
local OFICIOS = {
	[1] = { 165, "Peletería", "Leatherworking" },
	[2] = { 197, "Sastrería", "Tailoring" },
	[3] = { 202, "Ingeniería", "Engineering" },
	[4] = { 164, "Herrería", "Blacksmithing" },
	[5] = { 185, "Cocina", "Cooking" },
	[6] = { 171, "Alquimia", "Alchemy" },
	[7] = { 129, "Primeros auxilios", "First Aid" },
	[8] = { 333, "Encantamiento", "Enchanting" },
	[9] = { 356, "Pesca", "Fishing" },
	[10] = { 755, "Joyería", "Jewelcrafting" },
}
local RECETA = 9 -- clase de objeto «Receta»

-- nil si no es un patrón; si lo es, el nombre de la profesión y si este personaje la tiene.
function ns.Patron(id)
	local get = (C_Item and C_Item.GetItemInfoInstant) or GetItemInfoInstant
	if not get then return nil end
	local clase, subclase = select(6, get(id))
	local oficio = clase == RECETA and OFICIOS[subclase]
	if not oficio then return nil end
	local char = ns.Registro and ns.Registro()
	for _, p in ipairs(char and char.profesiones or {}) do
		if p.id == oficio[1] or p.nombre == oficio[2] or p.nombre == oficio[3] then return oficio[2], true end
	end
	return oficio[2], false
end

-- ---------------------------------------------------------------------------------------
-- Marcas
-- ---------------------------------------------------------------------------------------
local function Yo()
	local nombre, reino = ns.Identidad()
	if not nombre or nombre == "" or not reino or reino == "" then return nil end
	return reino .. "-" .. nombre, nombre
end

-- La clave de este personaje en la wishlist de la web («nombre apellido», o solo el nombre si
-- en la web se registró sin apellido).
function ns.MiClave()
	local _, nombre = Yo()
	if not nombre then return nil end
	local d = ns.Datos()
	local k = ns.Clave(nombre)
	local corta = k:match("^(%S+)") or k
	if d and not d.raiders[k] and d.raiders[corta] then return corta end
	return k
end

local function Buscar(clave, id, mano)
	for i, m in ipairs(DotFSyncDB and DotFSyncDB.marcas or {}) do
		if m.clave == clave and m.id == id and (m.mano or "P") == (mano or "P") then return m, i end
	end
end

-- Mis dos manos de un arma, según la web; nil si la web solo tiene una marca normal.
local function MisManos(id)
	local d, yo = ns.Datos(), ns.MiClave()
	local l = d and yo and d.manos[yo]
	return l and l[id]
end

-- Las mismas clases que la web (public/wish-states.js)
local DOS_ARMAS = { WARRIOR = true, ROGUE = true, HUNTER = true, SHAMAN = true }
function ns.PorMano(id)
	local info = ns.DelBotin(id)
	if not info or not info.tipo:find("^Una mano") then return false end
	local _, clase = UnitClass("player")
	local manos = MisManos(id)
	return DOS_ARMAS[clase] or (manos and manos.P and manos.S and true) or false
end

local function Respuesta(m)
	local r = DotFSyncRespuestas
	r = type(r) == "table" and r[m.clave .. "|" .. m.id .. "|" .. m.t]
	if r then return r end
	local p = DotFSyncDB.prestadas and DotFSyncDB.prestadas[m.clave]
	return p and p.respuestas[m.id .. "|" .. m.t] or nil
end

-- Al entrar: lo que la web ya aceptó viene en la wishlist descargada, así que la marca sobra.
function ns.LimpiarMarcas()
	local quedan = {}
	for _, m in ipairs(DotFSyncDB and DotFSyncDB.marcas or {}) do
		local r = Respuesta(m)
		if not (r and (r.r == "ok" or time() - m.t > CADUCA)) then quedan[#quedan + 1] = m end
	end
	if DotFSyncDB then DotFSyncDB.marcas = quedan end
end

-- Lo que este personaje pide de un objeto: { e, p, tiene, nota, estado, texto, mano } o nil.
-- estado: nil (es lo que dice la web), "pendiente", "peticion" o "error".
local function Deseo(id, mano)
	local clave = Yo()
	local d = ns.Datos()
	local mia = { mano = mano }
	local yo = ns.MiClave()
	local manos = MisManos(id)
	if manos then
		local w = manos[mano or (manos.P and "P" or "S")]
		if w then mia = { e = w.e, p = w.p, tiene = w.tiene, puesto = w.puesto, nota = w.nota, mano = mano } end
	elseif mano ~= "S" then
		for _, w in ipairs(d and yo and d.porJugador[yo] or {}) do
			if w.id == id then mia = { e = w.e, p = w.p, tiene = w.tiene, puesto = w.puesto, nota = w.nota, mano = mano } end
		end
	end
	local m = clave and Buscar(clave, id, mano)
	if m then
		local r = Respuesta(m)
		if not r then
			return { e = m.e ~= "X" and m.e or nil, p = m.p, tiene = mia.tiene or (ns.Puesto()[id] or 0) >= (mano == "S" and 2 or 1),
				nota = m.nota or mia.nota, mano = mano, estado = "pendiente" }
		end
		mia.estado, mia.texto = r.r, r.texto
	end
	return (mia.e or mia.estado) and mia or nil
end

-- Sin decir la mano, en un arma que va por manos: la que más cuenta (lo que falta, el estado,
-- la prioridad), con «dos» si está marcada en las dos.
function ns.MiDeseo(id, mano)
	if mano or not ns.PorMano(id) then return Deseo(id, mano) end
	local a, b = Deseo(id, "P"), Deseo(id, "S")
	if not a or not b then return a or b end
	local function Peso(w)
		return (w.e and 0 or 1000) + (w.tiene and 100 or 0) + (w.e and ns.ESTADOS[w.e].orden or 0) * 10 + (w.p or 5)
	end
	if Peso(b) < Peso(a) then a, b = b, a end
	a.dos = a.e ~= nil and b.e ~= nil
	if b.estado == "pendiente" then a.estado = "pendiente" end
	return a
end

-- mano: P, S o nil; e: B, M, m o X (quitar); nota: solo si cambia ("" la borra)
function ns.Marcar(id, mano, e, p, nota)
	local clave, nombre = Yo()
	if not clave then return end
	DotFSyncDB = DotFSyncDB or {}
	DotFSyncDB.marcas = DotFSyncDB.marcas or {}
	local anterior, i = Buscar(clave, id, mano)
	if anterior then
		-- La nota que aún no está en la web pasa a la marca nueva
		local r = Respuesta(anterior)
		if nota == nil and (not r or r.r == "error") then nota = anterior.nota end
		table.remove(DotFSyncDB.marcas, i)
	end
	local info = ns.DelBotin(id)
	local t = time()
	if anterior and t <= anterior.t then t = anterior.t + 1 end
	-- La respuesta de la web se busca por objeto y hora: las dos manos no pueden llevar la misma
	local otra = mano and Buscar(clave, id, mano == "P" and "S" or "P")
	if otra and otra.t == t then t = t + 1 end
	table.insert(DotFSyncDB.marcas, {
		clave = clave,
		personaje = nombre,
		id = id,
		e = e,
		p = e == "B" and 1 or (e ~= "X" and p) or nil,
		jefe = info and info.jefe.id or nil,
		nota = e ~= "X" and nota or nil,
		mano = mano,
		t = t,
	})
	ns.AlMarcar()
end

-- Cambia solo la nota de un objeto ya marcado. Devuelve true si había algo que cambiar.
function ns.Anotar(id, mano, nota)
	local w = ns.MiDeseo(id, mano)
	if not w or not w.e then return false end
	nota = (nota or ""):gsub("[|;~%c]+", " "):gsub("%s+", " "):gsub("^ ", ""):gsub(" $", "")
	if nota == (w.nota or "") then return false end
	ns.Marcar(id, mano, w.e, w.p, nota)
	return true
end

-- La web manda como mucho 200 letras: una nota más larga llega cortada y no se toca desde aquí.
function ns.NotaCortada(nota) return nota ~= nil and #nota >= 200 and nota:sub(-3) == "…" end

function ns.MarcasSinRespuesta(clave)
	local l = {}
	for _, m in ipairs(DotFSyncDB and DotFSyncDB.marcas or {}) do
		if m.clave == clave and not Respuesta(m) then l[#l + 1] = m end
	end
	return l
end
function ns.UltimaMarca(clave)
	local t = 0
	for _, m in ipairs(ns.MarcasSinRespuesta(clave)) do t = math.max(t, m.t) end
	return t
end

function ns.MarcasPendientes()
	local n = 0
	for _, m in ipairs(DotFSyncDB and DotFSyncDB.marcas or {}) do
		if not Respuesta(m) then n = n + 1 end
	end
	return n
end

-- Qué hace falta para que las marcas lleguen a la web.
function ns.ComoSubir()
	if DotFSyncPrograma then return "se sube a la web al hacer /reload con el programa DotFSync abierto." end
	if ns.SoyEmisor() then
		local clave = Yo()
		local e = clave and DotFSyncDB.envios and DotFSyncDB.envios[clave]
		if e and e.inicio >= ns.UltimaMarca(clave) then
			return "se lo has pasado a " .. e.a .. "; sube a la web cuando haga /reload."
		end
		return ns.Op("compartir") and "se pasa sola entre los addons de la hermandad hasta que la recibe un oficial con el programa."
			or "se pasa solo a un oficial de botín con el programa cuando coincidáis."
	end
	if DotFSyncWishlist then return "para subirlo, actualiza el programa DotFSync a la versión 1.2.0." end
	return "para subirlo a la web necesitas el programa DotFSync con tu clave (Mi perfil › Inventario)."
end
