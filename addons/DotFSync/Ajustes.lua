-- DotFSync · la pestaña «Ajustes»: qué hace el addon y qué no. Se guarda por cuenta en
-- DotFSyncOpciones.ajustes; lo que no se ha tocado vale lo que diga DEFECTO.
local _, ns = ...
local E = ns.E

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
	{ titulo = "Abrir la ventana sola" },
	{ "abrirJefe", "Al matar a un jefe", "Con todo su botín y quién lo pide." },
	{ "raid_barrow", "En Barrow Deeps", nil, "abrirJefe" },
	{ "raid_hyjal", "En Hyjal Summit", nil, "abrirJefe" },
	{ "raid_onyxia", "En Onyxia", nil, "abrirJefe" },
	{ "abrirBotin", "Al despojar", "Solo si cae algo que alguien pide." },
	{ titulo = "Pasar datos entre addons" },
	{ "compartir", "Pasar los míos a un oficial de botín", "Si no tienes el programa: equipo, profesiones y marcas." },
	{ "compartirTodo", "También bolsas, banco y oro", nil, "compartir" },
	{ "recibir", "Recibir los de la hermandad", "Si tienes el programa y eres oficial de botín." },
	{ titulo = "Tamaño de la ventana" },
}
local DERECHA = {
	{ titulo = "Qué se ve" },
	{ "minimapa", "Botón del minimapa", "Sin él, la ventana sigue en la bolsa de addons y con /dotf." },
	{ "tooltip", "Quién pide cada objeto, en su descripción", "Al pasar el ratón por encima." },
	{ "altClic", "Alt + clic en un objeto", "Abre quién lo pide." },
	{ "soloBanda", "Solo los de la banda", "En grupo, oculta a los que no están. Es la misma casilla que en la ventana." },
	{ titulo = "Qué se guarda para la web" },
	{ nota = "Lo que apagues se borra y sale vacío en Mi perfil › Inventario." },
	{ "bolsas", "Bolsas" },
	{ "banco", "Banco" },
	{ "oro", "Oro" },
	{ titulo = "Avisos" },
	{ "avisoBanco", "Avisar en el chat al leer el banco" },
}

local function Columna(p, lista, x)
	local y = 0
	for _, a in ipairs(lista) do
		if a.titulo then
			if y < 0 then y = y - 14 end
			local t = E.Texto(p, 14, "oro", true)
			t:SetPoint("TOPLEFT", x, y)
			t:SetText(a.titulo)
			E.Raya(p, x, y - 22, 440)
			y = y - 32
		elseif a.nota then
			local t = E.Texto(p, 12, "suave")
			t:SetPoint("TOPLEFT", x, y)
			t:SetText(a.nota)
			y = y - 22
		else
			local clave, texto, detalle, depende = unpack(a, 1, 4)
			local c = E.Casilla(p, texto, detalle)
			c:SetPoint("TOPLEFT", x + (depende and 26 or 0), y)
			c.clave, c.depende = clave, depende
			c:SetScript("OnClick", function(self)
				ns.Poner(self.clave, not self:GetChecked())
				ns.Pintar()
			end)
			p.casillas[#p.casillas + 1] = c
			y = y - (detalle and 41 or 26)
		end
	end
	return y
end

function ns.CrearAjustes(f)
	local p = CreateFrame("Frame", nil, f)
	p:SetPoint("TOPLEFT", 24, -108)
	p:SetPoint("BOTTOMRIGHT", -24, 16)
	p.casillas, p.escalas = {}, {}
	local y = Columna(p, IZQUIERDA, 0)
	Columna(p, DERECHA, 492)
	for i, escala in ipairs(ESCALAS) do
		local b = E.Boton(p, math.floor(escala * 100 + 0.5) .. " %", 64, 30)
		b:SetPoint("TOPLEFT", (i - 1) * 63, y)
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
	-- Restablecer pide un segundo clic: también cambia lo que se comparte
	local r = E.Boton(p, "Restablecer ajustes", 210, 30)
	r:SetPoint("BOTTOMLEFT", 0, 0)
	r:SetScript("OnHide", function(self)
		self.seguro = false
		self:SetText("Restablecer ajustes")
	end)
	r:SetScript("OnClick", function(self)
		self.seguro = not self.seguro
		self:SetText(self.seguro and "¿Seguro? Pulsa otra vez" or "Restablecer ajustes")
		if self.seguro then return end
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
	end
	for _, b in ipairs(p.escalas) do b:Elegir(b.escala == ns.Escala()) end
end
