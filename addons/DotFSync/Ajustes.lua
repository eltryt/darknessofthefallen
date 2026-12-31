-- DotFSync · la pestaña «Ajustes»: qué hace el addon y qué no. Se guarda por cuenta en
-- DotFSyncOpciones.ajustes; lo que no se ha tocado vale lo que diga DEFECTO.
local _, ns = ...
local E = ns.E

local DEFECTO = {
	abrirJefe = true, raid_barrow = true, raid_hyjal = true, raid_onyxia = true,
	abrirBotin = true, abrirVotacion = true,
	wowhead = true, wowheadOtros = true,
	altClic = true, tooltip = true, marcaBarrow = true, soloBanda = false,
	compartir = true, compartirTodo = false, recibir = true, llevar = true, entera = true,
	bolsas = true, banco = true, oro = true, avisoBanco = true, gargul = true, pases = true, puesto = true, avisoNuevo = true,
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
	gargul = function(si) if not si and DotFSyncDB then DotFSyncDB.entregas = nil end end,
	pases = function(si) if not si then Olvidar("pases") end end,
	puesto = function() ns.EquipoCambiado() end,
	compartir = function(si) if not si then ns.OlvidarCopias(true) end end,
	llevar = function(si) if not si then ns.OlvidarCopias() end end,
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
-- La que cabe: en pantallas bajas, al 120 % la ventana se saldría por arriba
function ns.EscalaQueCabe() return math.min(ns.Escala(), (UIParent:GetHeight() or 768) / 656) end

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
-- Tres columnas de tarjetas; en cada una, { clave, texto, explicación, de qué otro ajuste depende }
local COLUMNAS = {
	{
		{ titulo = "Abrir la ventana sola",
			{ "abrirJefe", "Al matar a un jefe", "Con todo su botín y quién lo pide" },
			{ "raid_barrow", "En Barrow Deeps", nil, "abrirJefe" },
			{ "raid_hyjal", "En Hyjal Summit", nil, "abrirJefe" },
			{ "raid_onyxia", "En Onyxia", nil, "abrirJefe" },
			{ "abrirBotin", "Al despojar", "Solo si cae algo que alguien pide" },
			{ "abrirVotacion", "Al votar con el RCLootCouncil", "Con todo lo que ha caído en la raid" } },
		{ titulo = "Actualizaciones",
			{ "avisoNuevo", "Avisar si hay una versión nueva", "Del addon y del programa, al entrar" } },
		{ titulo = "Tamaño de la ventana", { escalas = true } },
	},
	{
		{ titulo = "Recomendaciones de Wowhead",
			{ "wowhead", "Enseñar qué es BiS según Wowhead", "Solo es una recomendación: nunca marca nada por ti" },
			{ specs = true },
			{ "wowheadOtros", "Verlo también de los demás", "Para los oficiales: en Botín y en Jugadores" } },
		{ titulo = "Qué se ve",
			{ "minimapa", "Botón del minimapa", "Sin él: la bolsa de addons o /dotf" },
			{ "tooltip", "Quién pide cada objeto, en su descripción" },
			{ "altClic", "Alt + clic en un objeto: quién lo pide" },
			{ "marcaBarrow", "Señalar lo de Barrow Deeps", "En turquesa, en Jugadores" },
			{ "soloBanda", "En grupo, solo los de la banda" } },
	},
	{
		{ titulo = "Qué se guarda para la web",
			{ "bolsas", "Bolsas" },
			{ "banco", "Banco" },
			{ "oro", "Oro" },
			{ "gargul", "Lo que se reparte con Gargul" },
			{ "pases", "El botín que das o recibes al comerciar" },
			{ "puesto", "Lo que llevas puesto, como conseguido" },
			{ "avisoBanco", "Avisar en el chat al leer el banco" },
			{ nota = "Lo que apagues se borra de Mi perfil › Inventario." } },
		{ titulo = "Pasar datos entre addons",
			{ "compartir", "Pasar los míos", "Equipo, profesiones y marcas" },
			{ "compartirTodo", "También bolsas, banco y oro", "Solo a un oficial de botín, nunca a los demás", "compartir" },
			{ "llevar", "Guardar y pasar los de los demás", "Para quien no estaba. No se enseñan" },
			{ "recibir", "Recibir los de la hermandad", "Con programa y si eres oficial de botín" },
			{ "entera", "La wishlist de todos, entre oficiales", "Se pasa a los oficiales sin programa" } },
	},
}
local ANCHO, HUECO, MARGEN = 341, 12, 16
local DENTRO = ANCHO - 2 * MARGEN

-- Botones en fila que llenan el ancho de la tarjeta
local function Fila(t, n, y, crear)
	local ancho = (DENTRO - (n - 1) * 4) / n
	for i = 1, n do
		local b = crear(i, ancho)
		b:SetPoint("TOPLEFT", MARGEN + (i - 1) * (ancho + 4), y)
	end
end

-- Tu especialización: sin elegir ninguna, vale la que tienes en la web
local function Specs(p, t, y)
	p.specTexto = E.Texto(t, 11, "suave", false, DENTRO)
	p.specTexto:SetPoint("TOPLEFT", MARGEN, y - 2)
	p.specNota = E.Texto(t, 11, "suave", false, DENTRO)
	p.specNota:SetPoint("TOPLEFT", MARGEN, y - 49)
	local _, clase = UnitClass("player")
	local specs = ns.Specs(clase)
	Fila(t, #specs, y - 20, function(i, ancho)
		local s = specs[i]
		local b = E.Boton(t, s.nombre, ancho, 24)
		b.spec = s
		b:SetScript("OnClick", function()
			ns.ElegirSpec(s.id)
			ns.Pintar()
		end)
		p.specs[i] = b
		return b
	end)
end

local function Escalas(p, t, y, f)
	Fila(t, #ESCALAS, y - 2, function(i, ancho)
		local escala = ESCALAS[i]
		local b = E.Boton(t, math.floor(escala * 100 + 0.5) .. " %", ancho, 26)
		b.escala = escala
		b:SetScript("OnClick", function()
			DotFSyncOpciones.escala = escala
			-- La posición guardada se mide a la escala anterior: la ventana vuelve al centro
			DotFSyncOpciones.pos = nil
			f:SetScale(ns.EscalaQueCabe())
			f:ClearAllPoints()
			f:SetPoint("CENTER")
			ns.Pintar()
		end)
		p.escalas[i] = b
		return b
	end)
end

-- Una tarjeta con sus interruptores; devuelve su alto
local function Tarjeta(p, f, datos, x, y)
	local t = CreateFrame("Frame", nil, p)
	t:SetPoint("TOPLEFT", x, y)
	E.Caja(t, "panel", "linea", 6)
	local titulo = E.Texto(t, 14, "blanco", true)
	titulo:SetPoint("TOPLEFT", MARGEN, -13)
	titulo:SetText(datos.titulo)
	local alto = 40
	for _, a in ipairs(datos) do
		if a.nota then
			local n = E.Texto(t, 11, "suave", false, DENTRO)
			n:SetPoint("TOPLEFT", MARGEN, -alto - 4)
			n:SetText(a.nota)
			alto = alto + 20
		elseif a.specs then
			Specs(p, t, -alto)
			alto = alto + 68
		elseif a.escalas then
			Escalas(p, t, -alto, f)
			alto = alto + 34
		else
			local clave, texto, detalle, depende = unpack(a, 1, 4)
			local sangria = depende and 16 or 0
			local c = E.Casilla(t, texto, detalle, DENTRO - sangria)
			c:SetPoint("TOPLEFT", MARGEN + sangria, -alto)
			c.clave, c.depende = clave, depende
			c:SetScript("OnClick", function(self)
				ns.Poner(self.clave, not self:GetChecked())
				ns.Pintar()
			end)
			p.casillas[#p.casillas + 1] = c
			alto = alto + (detalle and 38 or 27)
		end
	end
	alto = alto + 10
	t:SetSize(ANCHO, alto)
	return alto
end

function ns.CrearAjustes(f)
	local p = CreateFrame("Frame", nil, f)
	p:SetPoint("TOPLEFT", 16, -80)
	p:SetPoint("BOTTOMRIGHT", -16, 16)
	p.casillas, p.escalas, p.specs = {}, {}, {}
	for i, tarjetas in ipairs(COLUMNAS) do
		local y = 0
		for _, datos in ipairs(tarjetas) do y = y - Tarjeta(p, f, datos, (i - 1) * (ANCHO + HUECO), y) - HUECO end
	end
	-- Restablecer pide un segundo clic: también cambia lo que se comparte
	local r = E.Boton(p, "Restablecer ajustes", 190, 28)
	r:SetPoint("BOTTOMLEFT", 0, 0)
	r:SetScript("OnHide", function(self)
		self.seguro = false
		self:SetText("Restablecer ajustes")
	end)
	r:SetScript("OnClick", function(self)
		self.seguro = not self.seguro
		self:SetText(self.seguro and "¿Seguro? Pulsa otra vez" or "Restablecer ajustes")
		if self.seguro then return end
		DotFSyncOpciones.ajustes, DotFSyncOpciones.specs = {}, nil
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
	local s, origen = ns.MiSpec()
	local si = ns.Op("wowhead")
	local clase = UnitClass("player")
	p.specTexto:SetText("Tu especialización" .. (clase and " de " .. clase or "") .. (origen == "web" and " (la de la web)" or s and "" or ": elige una"))
	p.specNota:SetText(not s and "" or next(s.bis) and "Guía de Wowhead del " .. ns.BIS_FECHA .. "."
		or "Wowhead aún no valora el botín de raid para " .. s.nombre .. ".")
	for _, b in ipairs(p.specs) do
		b:Elegir(b.spec == s)
		b:SetEnabled(si)
	end
	for _, b in ipairs(p.escalas) do b:Elegir(b.escala == ns.Escala()) end
end
