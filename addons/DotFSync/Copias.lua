-- DotFSync · cada addon guarda los últimos cambios de todos y se los pasa a quien no estaba.
--
-- Mishuko marca algo y se desconecta; quien estaba conectado se quedó una copia y se la da al oficial
-- que entra después. Las copias NO se enseñan en ningún sitio: solo se pasan. Quién ve las wishlists lo
-- sigue decidiendo la web. No llevan bolsas, banco ni oro, aunque el jugador se los pase a un oficial.
--
-- Todo va por el canal de la hermandad (prefijo DotFSync, cola de Compartir.lua):
--   I;<tx>;<i>;<n>;…   mi lista: de quién tengo copia y de cuándo (al entrar y cada media hora)
--   C;<tx>;<i>;<n>;…   una copia, en trozos: «T;<t>~» y lo mismo que se manda a un oficial
--   G;<t>;<clave>      que alguien pase la de ese personaje
-- Antes de pasar o pedir algo se espera un rato al azar: si otro se adelanta, sobra.
-- Lo que pasa un tercero no se puede comprobar: solo se acepta de alguien de la hermandad, de un personaje de
-- la hermandad, y nunca sobre uno propio. La web apunta qué oficial lo subió.
local _, ns = ...
local C = ns.Entre

local VIVE = 14 * 86400
local MAX_COPIAS = 80
local MAX_TEXTO = 24000
local CADA = 1800 -- la lista, cada media hora
local CALMA = 600 -- un cambio de equipo espera; una marca, no
local ADELANTO = 300 -- los relojes van con el del servidor: una copia del futuro es falsa

local porPasar, porPedir = {}, {} -- [clave] = { t, cuando }

local function Copias()
	DotFSyncDB = DotFSyncDB or {} -- la primera vez todavía no hay nada guardado
	DotFSyncDB.copias = DotFSyncDB.copias or {}
	return DotFSyncDB.copias
end
local function Mio(clave) return DotFSyncDB.personajes and DotFSyncDB.personajes[clave] ~= nil end
local function Vale(t) return t and t <= GetServerTime() + ADELANTO and t > GetServerTime() - VIVE end
local function Llevo() return ns.Op("llevar") and IsInGuild() end

local function Plan(cola, clave, t, min, max)
	local p = cola[clave]
	if p then
		p.t = math.max(p.t, t)
	else
		cola[clave] = { t = t, cuando = GetTime() + math.random(min, max) }
	end
end
local function YaEsta(cola, clave, t)
	if cola[clave] and cola[clave].t <= t then cola[clave] = nil end
end

-- ---------------------------------------------------------------------------------------
-- La mía: se rehace cuando cambia algo
-- ---------------------------------------------------------------------------------------
local function ActualizarMia()
	local texto, firma, clave = C.Empaquetar(true)
	if not texto or #texto > MAX_TEXTO then return end
	local antes = Copias()[clave]
	if not ns.Op("compartir") then
		Copias()[clave] = nil
		return
	end
	local ultima = ns.UltimaMarca(clave)
	if antes and antes.firma == firma then
		-- Con marcas sin subir se renueva antes de que las copias de los demás caduquen
		if ultima == 0 or GetServerTime() - antes.t < VIVE / 2 then return end
	elseif antes and antes.hecha and time() - antes.hecha < CALMA and ultima <= antes.hecha then
		return
	end
	local t = math.max(GetServerTime(), antes and antes.t + 1 or 0)
	Copias()[clave] = { t = t, firma = firma, hecha = time(), texto = texto }
	Plan(porPasar, clave, t, 0, 0)
end

-- ---------------------------------------------------------------------------------------
-- Pasar
-- ---------------------------------------------------------------------------------------
local function Mandar(tipo, texto)
	local l = C.Trocear(texto)
	local tx = tipo .. math.random(1, 99999)
	for i, trozo in ipairs(l) do C.Encolar(table.concat({ tipo, tx, i, #l, trozo }, ";"), "GUILD") end
end
local function MandarLista()
	if not Llevo() then return end
	local l = {}
	for clave, c in pairs(Copias()) do
		if Vale(c.t) then l[#l + 1] = clave .. "=" .. c.t end
	end
	Mandar("I", #l > 0 and table.concat(l, "~") or "-")
end
-- Una cosa cada vez, y solo cuando la cola está libre: lo demás del addon va antes
local function Turno()
	if not IsInGuild() or C.Ocupada() then return end
	local ahora = GetTime()
	for clave, p in pairs(porPasar) do
		if p.cuando <= ahora then
			porPasar[clave] = nil
			local c = Copias()[clave]
			if c and Vale(c.t) and (Mio(clave) or Llevo()) then return Mandar("C", "T;" .. c.t .. "~" .. c.texto) end
		end
	end
	for clave, p in pairs(porPedir) do
		if p.cuando <= ahora then
			porPedir[clave] = nil
			local c = Copias()[clave]
			if not c or c.t < p.t then return C.Encolar("G;" .. p.t .. ";" .. clave, "GUILD") end
		end
	end
end

-- ---------------------------------------------------------------------------------------
-- Recibir
-- ---------------------------------------------------------------------------------------
-- Si la lista de la hermandad enseña también a los desconectados, el personaje tiene que salir en ella.
local function EnLaHermandad(nombre)
	local k, desconectados = ns.Clave(nombre), false
	for i = 1, GetNumGuildMembers() or 0 do
		local n, _, _, _, _, _, _, _, conectado = GetGuildRosterInfo(i)
		if n and ns.Clave(n) == k then return true end
		if n and not conectado then desconectados = true end
	end
	return not desconectados
end

-- Lo que llevo de otros pasa a lo que sube el programa, si soy un oficial que recibe.
local function Aplicar(clave)
	local c = Copias()[clave]
	if not c or Mio(clave) or not ns.SoyReceptor() then return end
	local r = DotFSyncDB.recibidos and DotFSyncDB.recibidos[clave]
	if r and (r.t or r.recibido or 0) >= c.t then return end
	local char, marcas = C.Desempaquetar(c.texto, c.de)
	if char then char.pases = nil end -- un pase solo vale si lo cuenta uno de los dos
	if char then C.GuardarRecibido(clave, char, marcas, c.t) end
end

local function RecibirCopia(texto, quien)
	local t, resto = texto:match("^T;(%d+)~(.+)$")
	t = tonumber(t)
	if not Vale(t) or #resto > MAX_TEXTO then return end
	local char = C.Desempaquetar(resto, quien)
	if not char or (char.nombre or "") == "" or (char.reino or "") == "" or char.oro or char.bolsas or char.banco then return end
	local clave = char.reino .. "-" .. char.nombre
	local antes = Copias()[clave]
	if Mio(clave) or (antes and antes.t >= t) or not EnLaHermandad(char.nombre) then return end
	Copias()[clave] = { t = t, texto = resto, de = quien }
	Aplicar(clave)
	-- Sobra la más vieja
	local n, vieja = 0, nil
	for k, c in pairs(Copias()) do
		n = n + 1
		if not Mio(k) and (not vieja or c.t < Copias()[vieja].t) then vieja = k end
	end
	if n > MAX_COPIAS and vieja then Copias()[vieja] = nil end
end

local function RecibirLista(texto)
	local suyas = {}
	for clave, t in texto:gmatch("([^~=]+)=(%d+)") do suyas[clave] = tonumber(t) end
	if Llevo() then
		for clave, c in pairs(Copias()) do
			if Vale(c.t) and (suyas[clave] or 0) < c.t then Plan(porPasar, clave, c.t, 3, 25) end
		end
	end
	for clave, t in pairs(suyas) do
		local c = Copias()[clave]
		if Vale(t) and not Mio(clave) and (not c or c.t < t) then Plan(porPedir, clave, t, 5, 40) end
	end
end

-- Lo llama Compartir.lua con cada mensaje de la hermandad que no es suyo.
function ns.OirCopias(k, quien, texto)
	if not (Llevo() or ns.SoyReceptor()) then return end
	local t, clave = texto:match("^G;(%d+);(.+)$")
	if t then
		local c = Copias()[clave]
		YaEsta(porPedir, clave, tonumber(t))
		if c and c.t >= tonumber(t) and Vale(c.t) then Plan(porPasar, clave, c.t, 1, 12) end
		return
	end
	local tipo, tx, i, n, trozo = texto:match("^([IC]);(%w+);(%d+);(%d+);(.*)$")
	if not tipo then return end
	if tipo == "C" and i == "1" then -- otro ya la está pasando
		local hora, nombre, reino = trozo:match("^T;(%d+)~P;([^;]*);([^;]*);")
		if hora then
			YaEsta(porPasar, reino .. "-" .. nombre, tonumber(hora))
			YaEsta(porPedir, reino .. "-" .. nombre, tonumber(hora))
		end
	end
	local entero = C.Juntar(k, tipo, tx, i, n, trozo)
	if not entero then return end
	if tipo == "C" then RecibirCopia(entero, quien) else RecibirLista(entero) end
end

-- ---------------------------------------------------------------------------------------
-- Cuándo
-- ---------------------------------------------------------------------------------------
function ns.OlvidarCopias(mias) -- al apagarlo en Ajustes: las de los demás, o las mías
	for clave in pairs(DotFSyncDB and DotFSyncDB.copias or {}) do
		if Mio(clave) == (mias or false) then DotFSyncDB.copias[clave] = nil end
	end
end
function ns.CuantasCopias()
	local n = 0
	for clave in pairs(DotFSyncDB and DotFSyncDB.copias or {}) do if not Mio(clave) then n = n + 1 end end
	return n
end
function ns.CopiarMarca() C_Timer.After(20, ActualizarMia) end

local f = CreateFrame("Frame")
f:SetScript("OnEvent", function()
	for clave, c in pairs(Copias()) do if not Vale(c.t) then Copias()[clave] = nil end end
	C_Timer.After(18, function()
		for clave in pairs(Copias()) do Aplicar(clave) end
		ActualizarMia()
	end)
	C_Timer.After(math.random(22, 45), MandarLista)
	C_Timer.NewTicker(3, Turno)
	C_Timer.NewTicker(60, ActualizarMia)
	C_Timer.NewTicker(CADA + math.random(0, 300), MandarLista)
end)
if C_ChatInfo and C_ChatInfo.SendAddonMessage then f:RegisterEvent("PLAYER_LOGIN") end
