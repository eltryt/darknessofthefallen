-- DotFSync · la wishlist de la web dentro del juego.
--
-- El programa DotFSync la baja de darknessofthefallen.com (solo con la clave de un rango que
-- ve todas las wishlists: oficiales de botín, líderes de raid y más) y la escribe en
-- Wishlist.lua, dentro de esta carpeta. El juego lo lee al entrar o con /reload: no hay que
-- copiar ni pegar nada. Formato del texto (public/addon-export.js), una línea por registro:
--   DWISH;1;<fecha legible>;<marca de tiempo>
--   R;<nombre>;<CLASE en inglés>;<asistencia del mes 0-100>;<objetos recibidos este mes>
--   W;<id del objeto>;<nombre>;<B|M|m: BiS, Mejora mayor, Mejora menor>;<prioridad 1-5>;<1 si ya lo tiene>;<nota>
--   I;<id del objeto>;<nombre del objeto>;<jefe>
local _, ns = ...

ns.ORO = "|cffc9a25a"
function ns.Avisar(msg) DEFAULT_CHAT_FRAME:AddMessage(ns.ORO .. "DotFSync|r: " .. msg) end

local function SinReino(n) return n and (n:gsub("%-.*$", "")) or "" end
local function Clave(n) return string.lower(SinReino(n)) end
ns.Clave = Clave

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
	local d = { raiders = {}, deseos = {}, objetos = {}, porJugador = {}, nDeseos = 0 }
	local cabecera = false
	for linea in texto:gmatch("[^\n]+") do
		linea = linea:gsub("^%s+", ""):gsub("%s+$", "")
		local c = Campos(linea)
		if c[1] == "DWISH" then
			if c[2] ~= "1" then return nil, "la wishlist es de una versión más nueva: actualiza el addon." end
			cabecera = true
			d.fecha = c[3]
			d.t = tonumber(c[4])
		elseif c[1] == "R" and c[2] and c[2] ~= "" then
			d.raiders[Clave(c[2])] = { n = c[2], clase = c[3], asist = tonumber(c[4]), botin = tonumber(c[5]) }
		elseif c[1] == "W" then
			local id = tonumber(c[2])
			if id and c[3] and c[3] ~= "" and ns.ESTADOS[c[4]] then
				local w = { id = id, n = c[3], e = c[4], p = tonumber(c[5]) or 5, tiene = c[6] == "1",
					nota = (c[7] and c[7] ~= "") and c[7] or nil }
				d.deseos[id] = d.deseos[id] or {}
				table.insert(d.deseos[id], w)
				local k = Clave(c[3])
				d.porJugador[k] = d.porJugador[k] or {}
				table.insert(d.porJugador[k], w)
				d.nDeseos = d.nDeseos + 1
			end
		elseif c[1] == "I" then
			local id = tonumber(c[2])
			if id then d.objetos[id] = { nombre = c[3], jefe = c[4] } end
		end
	end
	if not cabecera then return nil, "el archivo de la wishlist está dañado: vuelve a abrir el programa." end
	return d
end

local datos, motivo
-- La wishlist, o nil y el motivo (para la ventana).
function ns.Datos()
	if datos or motivo then return datos, motivo end
	local w = DotFSyncWishlist
	if type(w) ~= "table" or type(w.texto) ~= "string" then
		motivo = "sin archivo"
		return nil, motivo
	end
	datos, motivo = Leer(w.texto)
	if datos then datos.bajada = tonumber(w.bajada) end
	return datos, motivo
end

-- ---------------------------------------------------------------------------------------
-- Quién quiere un objeto, en el orden de la web: lo que pide → prioridad → asistencia → menos botín
-- ---------------------------------------------------------------------------------------
function ns.EnBanda()
	local l = {}
	if IsInRaid() or IsInGroup() then
		for i = 1, GetNumGroupMembers() do
			local nombre = IsInRaid() and GetRaidRosterInfo(i)
				or (i == 1 and UnitName("player") or UnitName("party" .. (i - 1)))
			-- La banda puede dar «Mishuko» y la web «Mishuko Uchiha»: vale también la primera palabra
			local k = nombre and Clave(nombre) or ""
			if k ~= "" then
				l[k] = true
				l[k:match("^(%S+)") or k] = true
			end
		end
	end
	return l
end
local function Dentro(banda, nombre)
	local k = Clave(nombre)
	return banda[k] or banda[k:match("^(%S+)") or k] or false
end

function ns.Candidatos(id)
	local d = ns.Datos()
	local lista = d and d.deseos[id]
	if not lista then return {}, false end
	local banda = ns.EnBanda()
	local enGrupo = next(banda) ~= nil
	local l = {}
	for _, w in ipairs(lista) do
		local r = d.raiders[Clave(w.n)] or {}
		l[#l + 1] = {
			n = w.n, e = w.e, p = w.p, tiene = w.tiene, nota = w.nota,
			clase = r.clase, asist = r.asist, botin = r.botin,
			dentro = not enGrupo or Dentro(banda, w.n),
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

function ns.ColorClase(clase)
	local c = clase and RAID_CLASS_COLORS and RAID_CLASS_COLORS[clase]
	return c and c.colorStr and ("|c" .. c.colorStr) or "|cffffffff"
end

-- Icono del objeto: el juego lo sabe aunque el objeto no esté en caché.
function ns.Icono(id)
	local icon = (C_Item and C_Item.GetItemIconByID and C_Item.GetItemIconByID(id)) or (GetItemIcon and GetItemIcon(id))
	return icon or 134400 -- interrogación
end

function ns.Nombre(id)
	local nombre, _, calidad = GetItemInfo(id)
	local d = ns.Datos()
	if nombre then
		local c = ITEM_QUALITY_COLORS and ITEM_QUALITY_COLORS[calidad or 1]
		return (c and c.hex or "|cffffffff") .. nombre .. "|r"
	end
	return "|cffa335ee" .. ((d and d.objetos[id] and d.objetos[id].nombre) or ("Objeto " .. id)) .. "|r"
end

-- ---------------------------------------------------------------------------------------
-- Descripción emergente de los objetos: quién lo pide
-- ---------------------------------------------------------------------------------------
local function AlTooltipObjeto(tt, id)
	if not id or not ns.Datos() then return end
	local l, enGrupo = ns.Candidatos(id)
	if #l == 0 then return end
	tt:AddLine(" ")
	tt:AddLine(ns.ORO .. "Darkness · wishlist|r")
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
