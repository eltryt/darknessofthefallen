-- DotFSync · la pestaña «Ajustes»: qué hace el addon y qué no. Se guarda por cuenta en
-- DotFSyncOpciones.ajustes; lo que no se ha tocado vale lo que diga DEFECTO.
local _, ns = ...

local DEFECTO = {
	abrirJefe = true, raid_barrow = true, raid_hyjal = true, raid_onyxia = true,
	abrirBotin = true,
	altClic = true, tooltip = true, soloBanda = false,
	compartir = true, compartirTodo = false, recibir = true,
	bolsas = true, banco = true, oro = true, avisoBanco = true,
}
local ESCALAS = { 0.8, 0.9, 1, 1.1, 1.2 }

local function Guardados()
	DotFSyncOpciones.ajustes = DotFSyncOpciones.ajustes or {}
	return DotFSyncOpciones.ajustes
end

function ns.Op(clave)
	if clave == "minimapa" then return not DotFSyncOpciones.minimapa.oculto end
	local valor = Guardados()[clave]
	if valor == nil then return DEFECTO[clave] end
	return valor
end

-- Lo que se deja de guardar se borra también de lo ya guardado, en todos los personajes.
local function Olvidar(...)
	for _, char in pairs(DotFSyncDB and DotFSyncDB.personajes or {}) do
		for i = 1, select("#", ...) do char[select(i, ...)] = nil end
	end
end
local ALCAMBIAR = {
	bolsas = function(si) if not si then Olvidar("bolsas", "bolsasFecha") end end,
	banco = function(si) if not si then Olvidar("banco", "bancoFecha") end end,
	oro = function(si) if not si then Olvidar("oro") end end,
}
function ns.Poner(clave, si)
	si = si and true or false
	if clave == "minimapa" then
		DotFSyncOpciones.minimapa.oculto = not si
		ns.BotonMinimapa()
		return
	end
	Guardados()[clave] = si
	if ALCAMBIAR[clave] then ALCAMBIAR[clave](si) end
end

function ns.Escala() return DotFSyncOpciones.escala or 1 end

-- La 1.2 tenía un solo interruptor (/dotf auto) para todo lo que se abre solo.
function ns.PrepararAjustes()
	if DotFSyncOpciones.sinAuto then
		ns.Poner("abrirJefe", false)
		ns.Poner("abrirBotin", false)
	end
	DotFSyncOpciones.sinAuto = nil
end

-- ---------------------------------------------------------------------------------------
-- La pestaña
-- ---------------------------------------------------------------------------------------
-- { clave, texto, explicación, de qué otro ajuste depende }
local IZQUIERDA = {
	{ titulo = "ABRIR LA VENTANA SOLA" },
	{ "abrirJefe", "Al matar a un jefe", "Con todo su botín y quién lo pide." },
	{ "raid_barrow", "En Barrow Deeps", nil, "abrirJefe" },
	{ "raid_hyjal", "En Hyjal Summit", nil, "abrirJefe" },
	{ "raid_onyxia", "En Onyxia", nil, "abrirJefe" },
	{ "abrirBotin", "Al despojar", "Solo si cae algo que alguien pide." },
	{ titulo = "PASAR DATOS ENTRE ADDONS" },
	{ "compartir", "Pasar los míos a un oficial de botín", "Si no tienes el programa: equipo, profesiones y marcas." },
	{ "compartirTodo", "También bolsas, banco y oro", nil, "compartir" },
	{ "recibir", "Recibir los de la hermandad", "Si tienes el programa y eres oficial de botín." },
	{ titulo = "TAMAÑO DE LA VENTANA" },
}
local DERECHA = {
	{ titulo = "QUÉ SE VE" },
	{ "minimapa", "Botón del minimapa", "Sin él, la ventana sigue en la bolsa de addons y con /dotf." },
	{ "tooltip", "Quién pide cada objeto, en su descripción", "Al pasar el ratón por encima." },
	{ "altClic", "Alt + clic en un objeto", "Abre quién lo pide." },
	{ "soloBanda", "Enseñar solo a los de la banda", "Cuando estás en grupo, oculta a los que no están." },
	{ titulo = "QUÉ SE GUARDA PARA LA WEB" },
	{ "bolsas", "Bolsas", "Si apagas algo, sale vacío en Mi perfil › Inventario." },
	{ "banco", "Banco" },
	{ "oro", "Oro" },
	{ "avisoBanco", "Avisar en el chat al leer el banco" },
}

local function Letra(padre, fuente, x, y)
	local t = padre:CreateFontString(nil, "OVERLAY", fuente)
	t:SetPoint("TOPLEFT", x, y)
	t:SetJustifyH("LEFT")
	return t
end

local function Columna(p, lista, x)
	local y = 0
	for _, a in ipairs(lista) do
		if a.titulo then
			if y < 0 then y = y - 14 end
			Letra(p, "GameFontNormal", x, y):SetText(ns.ORO .. a.titulo .. "|r")
			y = y - 22
		else
			local clave, texto, detalle, depende = unpack(a, 1, 4)
			local c = CreateFrame("CheckButton", nil, p, "UICheckButtonTemplate")
			local sangria = depende and 24 or 0
			c:SetSize(24, 24)
			c:SetPoint("TOPLEFT", x + sangria, y)
			c.clave, c.depende = clave, depende
			c.letra = Letra(p, "GameFontHighlight", x + sangria + 28, y - 5)
			c.letra:SetText(texto)
			c:SetHitRectInsets(0, -c.letra:GetStringWidth() - 8, 0, 0)
			c:SetScript("OnClick", function(self)
				ns.Poner(self.clave, self:GetChecked())
				ns.Pintar()
			end)
			p.casillas[#p.casillas + 1] = c
			y = y - 26
			if detalle then
				Letra(p, "GameFontDisableSmall", x + sangria + 28, y + 2):SetText(detalle)
				y = y - 16
			end
		end
	end
	return y
end

function ns.CrearAjustes(f)
	local p = CreateFrame("Frame", nil, f)
	p:SetPoint("TOPLEFT", 30, -96)
	p:SetPoint("BOTTOMRIGHT", -20, 16)
	p.casillas, p.escalas = {}, {}
	local y = Columna(p, IZQUIERDA, 0)
	Columna(p, DERECHA, 440)
	for i, escala in ipairs(ESCALAS) do
		local b = CreateFrame("Button", nil, p, "UIPanelButtonTemplate")
		b:SetSize(62, 24)
		b:SetPoint("TOPLEFT", (i - 1) * 66, y - 2)
		b:SetText(math.floor(escala * 100 + 0.5) .. " %")
		b.escala = escala
		b:SetScript("OnClick", function()
			DotFSyncOpciones.escala = escala
			-- La posición guardada se mide a la escala anterior: la ventana vuelve al centro
			DotFSyncOpciones.pos = nil
			f:SetScale(escala)
			f:ClearAllPoints()
			f:SetPoint("CENTER")
			ns.Pintar()
		end)
		p.escalas[i] = b
	end
	local r = CreateFrame("Button", nil, p, "UIPanelButtonTemplate")
	r:SetSize(200, 26)
	r:SetPoint("BOTTOMLEFT", 0, 0)
	r:SetText("Volver a los de fábrica")
	r:SetScript("OnClick", function()
		DotFSyncOpciones.ajustes = {}
		ns.Poner("minimapa", true)
		p.escalas[3]:Click() -- 100 %
		ns.Pintar()
	end)
	return p
end

function ns.PintarAjustes(p)
	for _, c in ipairs(p.casillas) do
		c:SetChecked(ns.Op(c.clave))
		local vale = not c.depende or ns.Op(c.depende)
		c:SetEnabled(vale)
		c.letra:SetAlpha(vale and 1 or 0.45)
	end
	for _, b in ipairs(p.escalas) do b:SetEnabled(b.escala ~= ns.Escala()) end
end
