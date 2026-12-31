-- DotFSync: guarda en DotFSyncDB lo que llevan tus personajes para que el programa DotFSync
-- lo suba a darknessofthefallen.com. Un addon no puede conectarse a internet: escribe en
-- SavedVariables, y el juego vuelca ese archivo al disco con /reload, al cerrar sesión o al salir.
--
-- DotFSyncDB = {
--   formato = 1, addon = "1.0.0", interfaz = 16001,
--   personajes = {
--     ["Reino-Nombre"] = { nombre, reino, clase, claseNombre, raza, faccion, nivel, sexo,
--       oro (en cobre), capturado (epoch), profesiones = { {id, nombre, nivel, max} },
--       equipo = { {hueco, huecoNombre, id, nombre, cantidad, calidad, ilvl, enlace} },
--       bolsas = { {id, nombre, cantidad, calidad, ilvl, enlace} }, bolsasFecha,
--       banco = { ... }, bancoFecha (nil hasta abrir el banco una vez) },
--   },
--   marcas = { {clave, personaje, id, e, p, jefe, nota, mano, t} }, -- wishlist marcada en el juego (Marcas.lua)
--       pases = { {id, nombre, otro, dio, t, botin} } -- objetos dados o recibidos en un intercambio (Compartir.lua)
--   recibidos = { como personajes }, marcasRecibidas = { como marcas }, -- de otros miembros (Compartir.lua)
--   envios, prestadas -- lo que este jugador pasó a otro y lo que le contestó, si no tiene el programa
-- }

local ADDON, ns = ...
local VERSION = "1.11.0"
ns.VERSION = VERSION
local PREFIX = "|cffff7a80DotFSync|r: "
local DELAY = 2 -- segundos: los eventos de un mismo momento se agrupan en una sola captura

local function say(text) DEFAULT_CHAT_FRAME:AddMessage(PREFIX .. text) end

-- ---------------------------------------------------------------------------------------
-- Compatibilidad: WoW Forever usa las API modernas (C_Container, C_Item); se cae a las
-- antiguas si alguna no existe, para que el addon no se rompa con un parche del cliente.
-- ---------------------------------------------------------------------------------------
local Container = C_Container or {}
local function numSlots(bag)
	if Container.GetContainerNumSlots then return Container.GetContainerNumSlots(bag) or 0 end
	if GetContainerNumSlots then return GetContainerNumSlots(bag) or 0 end
	return 0
end
local function slotInfo(bag, slot)
	if Container.GetContainerItemInfo then
		local info = Container.GetContainerItemInfo(bag, slot)
		if info then return info.hyperlink, info.stackCount, info.quality, info.itemID, info.iconFileID end
		return nil
	end
	if GetContainerItemInfo then
		local icon, count, _, quality, _, _, link, _, _, id = GetContainerItemInfo(bag, slot)
		return link, count, quality, id, icon
	end
end
local function itemLevel(link)
	if C_Item and C_Item.GetDetailedItemLevelInfo then
		local ok, lvl = pcall(C_Item.GetDetailedItemLevelInfo, link)
		if ok and lvl then return lvl end
	end
	if GetDetailedItemLevelInfo then
		local ok, lvl = pcall(GetDetailedItemLevelInfo, link)
		if ok and lvl then return lvl end
	end
	local getInfo = (C_Item and C_Item.GetItemInfo) or GetItemInfo
	if getInfo then
		local lvl = select(4, getInfo(link))
		return lvl
	end
end

-- El icono es el número de archivo de la textura: la web lo pide al servidor de imágenes de Blizzard.
local function iconOf(id, icon)
	if type(icon) ~= "number" then
		local get = (C_Item and C_Item.GetItemIconByID) or GetItemIcon
		icon = get and id and get(id) or nil
	end
	return type(icon) == "number" and icon or nil
end

-- El nombre va dentro del enlace (|h[Nombre]|h), así que no hace falta que el objeto
-- esté en la caché del cliente para conocerlo.
local function describe(link, count, quality, id, icon)
	if not link then return nil end
	id = id or tonumber(link:match("item:(%d+)"))
	if not id then return nil end -- mascotas de jaula y similares: no son objetos
	return {
		id = id,
		nombre = link:match("|h%[(.-)%]|h") or ("Objeto " .. id),
		cantidad = count or 1,
		calidad = quality,
		ilvl = itemLevel(link),
		icono = iconOf(id, icon),
		enlace = link,
	}
end

-- Junta pilas iguales (mismo enlace) para que el archivo sea pequeño.
local function collect(bags)
	local list, byLink = {}, {}
	for _, bag in ipairs(bags) do
		for slot = 1, numSlots(bag) do
			local link, count, quality, id, icon = slotInfo(bag, slot)
			local item = describe(link, count, quality, id, icon)
			if item then
				local same = byLink[link]
				if same then
					same.cantidad = same.cantidad + item.cantidad
				else
					byLink[link] = item
					list[#list + 1] = item
				end
			end
		end
	end
	return list
end

local BagIndex = Enum and Enum.BagIndex
local function bagList()
	local bags = {}
	if BagIndex and BagIndex.Backpack then
		for _, key in ipairs({ "Backpack", "Bag_1", "Bag_2", "Bag_3", "Bag_4", "ReagentBag", "Keyring" }) do
			if BagIndex[key] then bags[#bags + 1] = BagIndex[key] end
		end
	else
		for bag = 0, NUM_BAG_SLOTS or 4 do bags[#bags + 1] = bag end
		if KEYRING_CONTAINER then bags[#bags + 1] = KEYRING_CONTAINER end
	end
	return bags
end
local function bankList()
	local bags = {}
	if BagIndex and BagIndex.CharacterBankTab_1 then
		for i = 1, 9 do
			local tab = BagIndex["CharacterBankTab_" .. i]
			if tab then bags[#bags + 1] = tab end
		end
	end
	if #bags == 0 then
		bags[1] = (BagIndex and BagIndex.Bank) or BANK_CONTAINER or -1
		local first = (NUM_BAG_SLOTS or 4) + 1
		for bag = first, first + (NUM_BANKBAGSLOTS or 7) - 1 do bags[#bags + 1] = bag end
	end
	return bags
end

local SLOT_NAMES = {
	[1] = "Cabeza", [2] = "Cuello", [3] = "Hombros", [4] = "Camisa", [5] = "Pecho",
	[6] = "Cintura", [7] = "Piernas", [8] = "Pies", [9] = "Muñecas", [10] = "Manos",
	[11] = "Dedo 1", [12] = "Dedo 2", [13] = "Abalorio 1", [14] = "Abalorio 2",
	[15] = "Espalda", [16] = "Mano derecha", [17] = "Mano izquierda", [18] = "A distancia",
	[19] = "Tabardo",
}
ns.HUECOS = SLOT_NAMES
local function equipment()
	local list = {}
	for slot = 1, 19 do
		local link = GetInventoryItemLink("player", slot)
		local item = describe(link, 1, GetInventoryItemQuality("player", slot), GetInventoryItemID("player", slot),
			GetInventoryItemTexture("player", slot))
		if item then
			item.hueco, item.huecoNombre = slot, SLOT_NAMES[slot]
			list[#list + 1] = item
		end
	end
	return list
end

-- Profesiones: primero C_SkillInfo (WoW Forever), si no la lista clásica de habilidades.
local PROFESSION_IDS = {
	[164] = true, [165] = true, [171] = true, [182] = true, [186] = true, [197] = true,
	[202] = true, [333] = true, [393] = true, [185] = true, [129] = true, [356] = true,
	[633] = true, [755] = true, [773] = true,
}
local function professions()
	local list = {}
	local Skill = C_SkillInfo
	if Skill and Skill.GetNumSkillLines and Skill.GetSkillLineInfo then
		for i = 1, Skill.GetNumSkillLines() or 0 do
			local info = Skill.GetSkillLineInfo(i)
			if info and not info.isHeader and PROFESSION_IDS[info.skillID or info.skillLineID or 0] then
				list[#list + 1] = {
					id = info.skillID or info.skillLineID,
					nombre = info.name or info.skillLineName,
					nivel = info.rank or info.skillLineRank or 0,
					max = info.maxRank or info.skillLineMaxRank or 0,
				}
			end
		end
		if #list > 0 then return list end
	end
	if GetNumSkillLines and GetSkillLineInfo then
		local headers = {
			[TRADE_SKILLS or "Profesiones"] = true, [SECONDARY_SKILLS or "Habilidades secundarias"] = true,
			["Profesiones"] = true, ["Profesiones secundarias"] = true, ["Habilidades secundarias"] = true,
			["Professions"] = true, ["Secondary Skills"] = true,
		}
		local inside = false
		for i = 1, GetNumSkillLines() do
			local name, isHeader, _, rank, _, _, maxRank = GetSkillLineInfo(i)
			if isHeader then
				inside = headers[name] or false
			elseif inside and name then
				list[#list + 1] = { nombre = name, nivel = rank or 0, max = maxRank or 0 }
			end
		end
		if #list > 0 then return list end
	end
	if GetProfessions and GetProfessionInfo then
		for _, index in ipairs({ GetProfessions() }) do
			if index then
				local name, _, rank, maxRank, _, _, skillLine = GetProfessionInfo(index)
				list[#list + 1] = { id = skillLine, nombre = name, nivel = rank or 0, max = maxRank or 0 }
			end
		end
	end
	return list
end

-- ---------------------------------------------------------------------------------------
-- Captura
-- ---------------------------------------------------------------------------------------
local bankOpen = false
local dirty = {}
local scheduled = false

-- WoW Forever usa nombres únicos por región: UnitName devuelve nombre y apellido, y en vez de reino
-- hay un conjunto de reglas (PvP, RP, RPPvP, HC, PvE), igual que hace Syndicator. En los demás
-- clientes, nombre y reino de siempre.
local function rulesetName()
	local rules, rule = C_GameRules, Enum and Enum.GameRule
	if not (rules and rules.IsGameRuleActive and rule) then return nil end
	local function on(r) return r and rules.IsGameRuleActive(r) end
	if on(rule.PvPRuleset) and on(rule.RPRuleset) then return "RPPvP" end
	if on(rule.PvPRuleset) then return "PvP" end
	if on(rule.RPRuleset) then return "RP" end
	if on(rule.HardcoreRuleset) then return "HC" end
	return "PvE"
end
local function playerIdentity(unit)
	local name, surname = UnitName(unit or "player")
	if RegionalUniqueNamesEnabled and RegionalUniqueNamesEnabled() then
		local sep = Constants and Constants.CharacterNameSeparatorConsts
			and Constants.CharacterNameSeparatorConsts.CHARACTERNAME_SURNAME_SEPARATOR or " "
		if surname and surname ~= "" then name = name .. sep .. surname end
		return name, rulesetName()
	end
	local realm = GetRealmName()
	if not realm or realm == "" then realm = rulesetName() end
	return name, realm
end

local function record()
	DotFSyncDB = DotFSyncDB or {}
	local db = DotFSyncDB
	db.formato = 1
	db.addon = VERSION
	db.interfaz = select(4, GetBuildInfo())
	db.personajes = db.personajes or {}
	local name, realm = playerIdentity()
	if not name or name == "" or not realm or realm == "" then return nil end
	-- Una versión anterior guardaba el personaje sin apellido ni reino («-Nombre»): se borra.
	for oldKey in pairs(db.personajes) do
		if oldKey:sub(1, 1) == "-" then db.personajes[oldKey] = nil end
	end
	local key = realm .. "-" .. name
	local char = db.personajes[key] or {}
	db.personajes[key] = char
	return char, key, name, realm
end

local function capture(parts)
	local char, _, name, realm = record()
	if not char then return end
	local now = time()
	local className, classFile = UnitClass("player")
	char.nombre, char.reino = name, realm
	char.clase, char.claseNombre = classFile, className
	char.raza = select(2, UnitRace("player"))
	char.faccion = UnitFactionGroup("player")
	char.nivel = UnitLevel("player")
	char.sexo = UnitSex("player")
	char.oro = ns.Op("oro") and GetMoney() or nil
	char.capturado = now
	if parts.equipo then char.equipo = equipment() end
	char.sinPuesto = not ns.Op("puesto") or nil -- la web no marca nada por lo que lleve
	if parts.bolsas and ns.Op("bolsas") then
		char.bolsas = collect(bagList())
		char.bolsasFecha = now
	end
	if parts.profesiones then
		local list = professions()
		if #list > 0 or not char.profesiones then char.profesiones = list end
	end
	if parts.banco and bankOpen and ns.Op("banco") then
		local list = collect(bankList())
		local first = not char.bancoFecha or (now - char.bancoFecha) > 60
		char.banco = list
		char.bancoFecha = now
		if first and ns.Op("avisoBanco") then say("banco leído (" .. #list .. " objetos). Haz /reload cuando quieras subirlo.") end
	end
end

local function flush()
	scheduled = false
	local parts = dirty
	dirty = {}
	capture(parts)
	if parts.equipo then ns.EquipoCambiado() end
end

local function mark(...)
	for i = 1, select("#", ...) do dirty[select(i, ...)] = true end
	if not scheduled then
		scheduled = true
		C_Timer.After(DELAY, flush)
	end
end

local frame = CreateFrame("Frame")
local events = {
	PLAYER_ENTERING_WORLD = function() mark("equipo", "bolsas", "profesiones") end,
	BAG_UPDATE_DELAYED = function()
		if bankOpen then mark("bolsas", "banco") else mark("bolsas") end
	end,
	PLAYER_EQUIPMENT_CHANGED = function() mark("equipo") end,
	PLAYER_MONEY = function() mark() end,
	PLAYER_LEVEL_UP = function() mark("profesiones") end,
	SKILL_LINES_CHANGED = function() mark("profesiones") end,
	BANKFRAME_OPENED = function()
		bankOpen = true
		mark("banco", "bolsas")
	end,
	BANKFRAME_CLOSED = function() bankOpen = false end,
	PLAYERBANKSLOTS_CHANGED = function() if bankOpen then mark("banco") end end,
	PLAYER_LOGOUT = function()
		-- Última captura sin esperar: el juego guarda el archivo justo después.
		capture({ equipo = true, bolsas = true })
	end,
}
-- En los clientes modernos el banco avisa a través del gestor de interacciones.
local BANKER = Enum and Enum.PlayerInteractionType and Enum.PlayerInteractionType.Banker
if BANKER then
	events.PLAYER_INTERACTION_MANAGER_FRAME_SHOW = function(kind)
		if kind == BANKER then events.BANKFRAME_OPENED() end
	end
	events.PLAYER_INTERACTION_MANAGER_FRAME_HIDE = function(kind)
		if kind == BANKER then bankOpen = false end
	end
end
-- Al actualizar el addon, Wishlist.lua vuelve a estar vacío hasta que el programa la baja otra vez:
-- mientras tanto vale la copia de la última que se leyó (de hace una semana como mucho).
local COPIA = 7 * 86400
local function GuardarCopia()
	if DotFSyncWishlist then
		DotFSyncCopia = { programa = DotFSyncPrograma, wishlist = DotFSyncWishlist, respuestas = DotFSyncRespuestas }
		return
	end
	local c = DotFSyncCopia
	if type(c) ~= "table" or type(c.wishlist) ~= "table" or time() - (tonumber(c.wishlist.bajada) or 0) > COPIA then
		DotFSyncCopia = nil
		return
	end
	DotFSyncPrograma, DotFSyncWishlist, DotFSyncRespuestas = c.programa, c.wishlist, c.respuestas
end
-- Opciones de la ventana y del botón del minimapa (por cuenta, aparte de lo que se sube).
events.ADDON_LOADED = function(name)
	if name ~= ADDON then return end
	DotFSyncOpciones = DotFSyncOpciones or {}
	DotFSyncOpciones.minimapa = DotFSyncOpciones.minimapa or {}
	ns.PrepararAjustes()
	GuardarCopia()
	ns.LimpiarMarcas()
	ns.LimpiarRecibidos()
	ns.LimpiarPases()
end
-- El programa deja dicho en Wishlist.lua (DotFSyncNovedades) si hay versiones nuevas sin instalar.
-- Puede haberse actualizado después de escribirlo: solo cuenta lo que es más nuevo que lo de ahora.
local function MasNueva(a, b)
	local x, y = {}, {}
	for n in tostring(a or ""):gmatch("%d+") do x[#x + 1] = tonumber(n) end
	for n in tostring(b or ""):gmatch("%d+") do y[#y + 1] = tonumber(n) end
	if #x == 0 or #y == 0 then return false end
	for i = 1, math.max(#x, #y) do
		if (x[i] or 0) ~= (y[i] or 0) then return (x[i] or 0) > (y[i] or 0) end
	end
	return false
end
ns.MasNueva = MasNueva
function ns.VersionAddon()
	local leer = C_AddOns and C_AddOns.GetAddOnMetadata or GetAddOnMetadata
	return leer and leer(ADDON, "Version") or ""
end
-- Qué hay nuevo y cómo se pone. Del addon también se sabe por los demás (Compartir.lua).
function ns.Novedades()
	local n = type(DotFSyncNovedades) == "table" and DotFSyncNovedades or {}
	local mia, oida = ns.VersionAddon(), DotFSyncOpciones.nueva
	if oida and not MasNueva(oida, mia) then
		oida, DotFSyncOpciones.nueva = nil, nil -- ya está puesta
	end
	local addon = MasNueva(n.addon, mia) and n.addon or nil
	if oida and MasNueva(oida, addon or mia) then addon = oida end
	local programa = MasNueva(n.programa, DotFSyncPrograma) and n.programa
	if not addon and not programa then return nil end
	local que = addon and programa and ("Hay versión nueva del addon (%s) y del programa (%s)."):format(addon, programa)
		or addon and ("Hay una versión nueva del addon: la %s. Tienes la %s."):format(addon, mia)
		or ("Hay una versión nueva del programa: la %s."):format(programa)
	-- Los programas anteriores a la 1.10 no saben actualizar el addon
	local conPrograma = programa or not MasNueva("1.10.0", DotFSyncPrograma or "0")
	return que, conPrograma and "Abre un momento el programa DotFSync y pulsa «Actualizar»."
		or "Actualízalo en la app de CurseForge; puede tardar unas horas en salir."
end

local cartel, avisado, esperando
function ns.AvisarNovedades()
	if not ns.Op("avisoNuevo") then return end
	local texto, como = ns.Novedades()
	if not texto or texto == avisado then return end
	-- En mitad de una pelea o de una mazmorra no se tapa nada: se espera
	if InCombatLockdown() or IsInInstance() then
		if not esperando then
			esperando = true
			C_Timer.After(60, function()
				esperando = false
				ns.AvisarNovedades()
			end)
		end
		return
	end
	avisado = texto
	say(texto .. " " .. como)
	-- El cartel, una vez al día; la línea del chat, cada vez que se entra
	if time() - (DotFSyncOpciones.avisoDia or 0) < 86400 then return end
	DotFSyncOpciones.avisoDia = time()
	if not cartel then
		local E = ns.E
		cartel = CreateFrame("Frame", nil, UIParent)
		cartel:SetSize(400, 130)
		cartel:SetPoint("TOP", 0, -120)
		cartel:SetFrameStrata("DIALOG")
		cartel:EnableMouse(true)
		E.Caja(cartel, "panel", "linea", 6)
		local titulo = E.Texto(cartel, 15, "blanco", true, 368)
		titulo:SetPoint("TOPLEFT", 16, -14)
		titulo:SetText("Actualiza DotFSync")
		cartel.texto = E.Texto(cartel, 12, "texto", false, 368)
		cartel.texto:SetPoint("TOPLEFT", 16, -36)
		local vale = E.Boton(cartel, "Vale", 100, 26)
		vale:SetPoint("BOTTOMRIGHT", -16, 12)
		vale:SetScript("OnClick", function() cartel:Hide() end)
	end
	cartel.texto:SetText(texto .. "\n" .. como)
	cartel:Show()
end

events.PLAYER_LOGIN = function()
	if ns.BotonMinimapa then ns.BotonMinimapa() end
	C_Timer.After(10, ns.AvisarNovedades)
end
for event in pairs(events) do pcall(frame.RegisterEvent, frame, event) end
frame:SetScript("OnEvent", function(_, event, ...) events[event](...) end)

-- ---------------------------------------------------------------------------------------
-- /dotfsync
-- ---------------------------------------------------------------------------------------
local function ago(stamp)
	if not stamp then return "nunca" end
	local s = time() - stamp
	if s < 60 then return "hace un momento" end
	if s < 3600 then return ("hace %d min"):format(math.floor(s / 60)) end
	if s < 86400 then return ("hace %d h"):format(math.floor(s / 3600)) end
	return date("el %d/%m a las %H:%M", stamp)
end
local function money(copper)
	copper = copper or 0
	return ("%d o %d p"):format(math.floor(copper / 10000), math.floor((copper % 10000) / 100))
end
local function count(list)
	local n = 0
	for _, item in ipairs(list or {}) do n = n + (item.cantidad or 1) end
	return n
end

-- Para la ventana: quién es el personaje, lo guardado de él y lo mismo con una captura nueva.
ns.Identidad = playerIdentity
function ns.Registro() return (record()) end
function ns.Personaje()
	flush()
	return (record())
end

SLASH_DOTF1 = "/dotf"
SlashCmdList.DOTF = function(arg)
	arg = (arg or ""):lower():gsub("^%s+", ""):gsub("%s+$", "")
	if arg == "minimapa" then return ns.AlternarMinimapa() end
	if arg == "auto" then
		local si = not (ns.Op("abrirJefe") or ns.Op("abrirBotin"))
		ns.Poner("abrirJefe", si)
		ns.Poner("abrirBotin", si)
		ns.Pintar()
		say(si and "la ventana se abre sola al matar a un jefe y al despojarlo." or "la ventana ya no se abre sola.")
		return
	end
	if arg == "ajustes" or arg == "config" then return ns.AbrirAjustes() end
	if arg == "raid" then return ns.AbrirCaido() end
	ns.Alternar()
end

SLASH_DOTFSYNC1 = "/dotfsync"
SlashCmdList.DOTFSYNC = function(arg)
	arg = (arg or ""):lower():gsub("^%s+", ""):gsub("%s+$", "")
	if arg == "wishlist" or arg == "ventana" then return ns.Alternar() end
	if arg == "todos" then
		local n = 0
		for key, char in pairs((DotFSyncDB or {}).personajes or {}) do
			n = n + 1
			say(("%s · %s %s · capturado %s"):format(key, char.claseNombre or "?", char.nivel or "?", ago(char.capturado)))
		end
		if n == 0 then say("todavía no hay personajes guardados.") end
		return
	end
	if arg == "banco" then
		say("el banco solo se puede leer con su ventana abierta. Visita a un banquero con cada personaje: se guarda una copia con su fecha y se sube con las demás.")
		return
	end
	flush()
	local char = record()
	if not char or not char.capturado then
		say("todavía no hay captura de este personaje; espera unos segundos.")
		return
	end
	say(("%s capturado %s."):format(char.nombre, ago(char.capturado)))
	say(("%d objetos puestos · %d en bolsas · %s · %d profesiones."):format(
		#(char.equipo or {}), count(char.bolsas), money(char.oro), #(char.profesiones or {})))
	say(char.bancoFecha and ("banco: copia de %s (se actualiza al abrir el banco)."):format(ago(char.bancoFecha))
		or "banco: sin leer todavía. Abre el banco una vez con este personaje.")
	say("|cffffd08ahaz /reload para que el programa lo vea.|r El juego solo guarda al recargar o salir.")
	say("|cff9d927f/dotfsync todos · tus personajes guardados  |  /dotfsync banco · cómo se lee el banco  |  /dotf · la ventana|r")
end
