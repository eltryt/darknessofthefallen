-- DotFSync · la ventana: el botín de cada jefe con quién lo pide y tus marcas, la wishlist por
-- objeto (para repartir), por jugador (qué pide cada uno) y el estado de la sincronización. Se abre con el botón del minimapa,
-- desde la bolsa de addons, con /dotf, al matar o despojar a un jefe o con Alt + clic en un objeto.
-- El aspecto (colores, letra, botones, listas) está en Estilo.lua.
local _, ns = ...
local E = ns.E
local SUAVE = E.SUAVE

local ANCHO, ALTO, IZQ = 980, 620, 280
local X0 = 12 + IZQ + 16 -- donde empieza la derecha
local FILA_IZQ, FILA_DER, FILA_BOTIN = 44, 34, 46
local ANCHO_PIDEN = 580 -- hueco de «quién lo pide» en una fila del botín
local v -- la ventana
local modo = "jefe" -- jefe | objeto | jugador | reparto | sync | ajustes
local elegidoObjeto, elegidoJugador
local vista = "wishlist" -- «Por jugador»: wishlist | recibido | wowhead
local ordenReparto, ordenAlReves = "B", false -- columna que ordena la tabla «Reparto»
local elegidaMano -- P o S en un arma que se marca por manos; nil en lo demás
local elegidoRaid, elegidoJefe, elegidoBotin -- pestaña «Por jefe»: raid, jefe e id del objeto
local listaBotin -- ids que han caído (nil = todo lo pedido)
local jefeBotin
local filtro = ""
local soloBanda = false -- el ajuste «Solo los de la banda», leído al pintar
local anunciado -- id del objeto recién anunciado: el botón descansa unos segundos

local Texto = E.Texto
local function Opciones() return DotFSyncOpciones end

-- Una pastilla de color delante del texto: qué pide cada uno no depende solo del color de la letra
local function Pastilla(r, g, b, ancho)
	return ("|TInterface\\Buttons\\WHITE8X8:%d:%d:0:0:8:8:0:8:0:8:%d:%d:%d|t "):format(ancho and 8 or 11, ancho or 4, r, g, b)
end
local PASTILLA = { B = Pastilla(255, 181, 74), M = Pastilla(183, 166, 255), m = Pastilla(127, 192, 255) }
local VERDE, AMBAR, ROJA = Pastilla(143, 224, 164, 8), Pastilla(255, 208, 138, 8), Pastilla(255, 138, 138, 8)
-- Con qué se lo llevó. «O» en los recuentos: offspec, o que el RCLootCouncil no dice qué marcó
local LLEVO = { B = PASTILLA.B .. ns.ESTADOS.B.color .. "BiS|r", M = PASTILLA.M .. ns.ESTADOS.M.color .. "Mejora mayor|r",
	m = PASTILLA.m .. ns.ESTADOS.m.color .. "Mejora menor|r", O = SUAVE .. "Offspec|r" }
local function TextoLlevado(n)
	if n.total == 0 then return "Todavía no se ha llevado nada" end
	local p = {}
	if n.B > 0 then p[#p + 1] = ns.ESTADOS.B.color .. n.B .. " BiS|r" end
	if n.M > 0 then p[#p + 1] = ns.ESTADOS.M.color .. n.M .. " mayor|r" end
	if n.m > 0 then p[#p + 1] = ns.ESTADOS.m.color .. n.m .. " menor|r" end
	if n.O > 0 then p[#p + 1] = n.O .. (n.O == 1 and " otro" or " otros") end
	return "Se ha llevado " .. n.total .. ": " .. table.concat(p, ", ")
end
-- Lo que dice Wowhead, siempre en plata: nunca con los colores de lo que marca un jugador
local PLATA = "|cffdfe1e6"
local function TextoRango(r) return (r == 1 and PLATA or SUAVE) .. ns.RANGOS[r] .. "|r" end
local CORTO = { B = "BiS", M = "Mayor", m = "Menor" }

local function Recuento(id)
	local n = { B = 0, M = 0, m = 0 }
	local d = ns.Datos()
	for _, w in ipairs(d and d.deseos[id] or {}) do
		if not w.tiene then n[w.e] = n[w.e] + 1 end
	end
	return n
end
local function TextoRecuento(n)
	local p = {}
	if n.B > 0 then p[#p + 1] = "|cffffb54a" .. n.B .. " BiS|r" end
	if n.M > 0 then p[#p + 1] = "|cffb7a6ff" .. n.M .. " mayor|r" end
	if n.m > 0 then p[#p + 1] = "|cff7fc0ff" .. n.m .. " menor|r" end
	return #p > 0 and table.concat(p, "   ") or SUAVE .. "Todos lo tienen ya|r"
end
local function Coincide(texto)
	return filtro == "" or (texto or ""):lower():find(filtro, 1, true) ~= nil
end

-- El juego avisa del cambio de texto más tarde: el filtro se quita ya
local function LimpiarBusqueda()
	filtro = ""
	if v and v.buscar:GetText() ~= "" then v.buscar:SetText("") end
end

local function TooltipObjeto(self)
	if not self.id then return end
	GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
	GameTooltip:SetHyperlink("item:" .. self.id)
	GameTooltip:Show()
end

-- Los iconos del juego traen un borde gastado: se recorta. Los retratos van enteros.
local function IconoObjeto(t, id)
	t:SetTexture(ns.Icono(id))
	t:SetTexCoord(0.07, 0.93, 0.07, 0.93)
end
local function Retrato(t, jefe)
	t:SetTexture(jefe.npc and ("Interface\\AddOns\\DotFSync\\Media\\Jefes\\" .. jefe.npc) or "Interface\\TargetingFrame\\UI-TargetingFrame-Skull")
	t:SetTexCoord(0, 1, 0, 1)
end

-- ---------------------------------------------------------------------------------------
-- Filas
-- ---------------------------------------------------------------------------------------
-- Fila de la izquierda: icono, nombre, una línea pequeña y, a la derecha de ella, «lado»
local function FilaIzq(cont)
	local b = CreateFrame("Button", nil, cont)
	local fondo = E.Fondo(b, "alto")
	local raya = b:CreateTexture(nil, "BORDER")
	raya:SetColorTexture(unpack(E.COLOR.rojo))
	raya:SetPoint("TOPLEFT")
	raya:SetPoint("BOTTOMLEFT")
	raya:SetWidth(3)
	b.sel = { SetShown = function(_, si) fondo:SetShown(si) raya:SetShown(si) end }
	E.Luz(b)
	b.icono = b:CreateTexture(nil, "ARTWORK")
	b.icono:SetSize(34, 34)
	b.icono:SetPoint("LEFT", 9, 0)
	b.nombre = Texto(b, 13, "texto", true)
	b.nombre:SetPoint("TOPLEFT", 52, -5)
	b.nombre:SetPoint("TOPRIGHT", -8, -5)
	b.lado = Texto(b, 11, "plata")
	b.lado:SetPoint("BOTTOMRIGHT", -8, 6)
	b.sub = Texto(b, 11, "suave")
	b.sub:SetPoint("BOTTOMLEFT", 52, 6)
	b.sub:SetPoint("BOTTOMRIGHT", b.lado, "BOTTOMLEFT", -6, 0)
	b:SetScript("OnLeave", function() GameTooltip:Hide() end)
	return b
end

-- Fila del botín de un jefe: objeto y mi marca arriba, quién lo pide debajo
local function FilaBotin(cont)
	local b = CreateFrame("Button", nil, cont)
	E.Fondo(b, "panel")
	local fondo = E.Fondo(b, "alto", 1)
	local raya = b:CreateTexture(nil, "BORDER")
	raya:SetColorTexture(unpack(E.COLOR.rojo))
	raya:SetPoint("TOPLEFT")
	raya:SetPoint("BOTTOMLEFT")
	raya:SetWidth(3)
	b.sel = { SetShown = function(_, si) fondo:SetShown(si) raya:SetShown(si) end }
	E.Luz(b)
	b.icono = b:CreateTexture(nil, "ARTWORK")
	b.icono:SetSize(34, 34)
	b.icono:SetPoint("LEFT", 9, 0)
	b.nombre = Texto(b, 13, "texto", true)
	b.nombre:SetPoint("TOPLEFT", 53, -6)
	b.marca = Texto(b, 12, "suave")
	b.marca:SetPoint("TOPRIGHT", -10, -7)
	-- El hueco y, si toca, lo que dice Wowhead: lejos de la marca, que es lo que pides tú
	b.tipo = Texto(b, 11, "suave")
	b.tipo:SetPoint("BOTTOMLEFT", b.nombre, "BOTTOMRIGHT", 8, 1)
	b.sub = Texto(b, 12, "texto")
	b.sub:SetPoint("BOTTOMLEFT", 53, 7)
	b.sub:SetPoint("BOTTOMRIGHT", -6, 7)
	b:SetScript("OnLeave", function() GameTooltip:Hide() end)
	return b
end

-- Fila de una tabla: icono pequeño (opcional) y columnas
local function FilaDer(columnas, conIcono)
	return function(cont)
		local f = CreateFrame("Button", nil, cont)
		f.fondo = E.Fondo(f, "panel")
		E.Luz(f)
		f.icono = f:CreateTexture(nil, "ARTWORK")
		f.icono:SetSize(24, 24)
		f.icono:SetPoint("LEFT", 8, 0)
		f.c = {}
		local x = conIcono and 44 or 12
		for k, c in ipairs(columnas) do
			local t = Texto(f, k == 1 and c[1] == "Jugador" and 13 or 12, "texto", k == 1, c[2])
			t:SetPoint("LEFT", x, 0)
			f.c[k] = t
			x = x + c[2] + 8
		end
		f:SetScript("OnLeave", function() GameTooltip:Hide() end)
		return f
	end
end

-- Columnas de la derecha: { título, ancho }
local COL_OBJETO = { { "Jugador", 132 }, { "Pide", 100 }, { "Prioridad", 56 }, { "Según Wowhead", 104 }, { "Asistencia", 62 }, { "Este mes", 52 }, { "En la banda", 74 } }
local COL_JUGADOR = { { "Objeto", 196 }, { "Pide", 92 }, { "Prioridad", 50 }, { "Wowhead", 64 }, { "Jefe", 118 }, { "", 44 } }
-- La vista «Wowhead» de un jugador: lo que recomienda su guía y si lo pide
local COL_BIS = { { "Objeto", 206 }, { "Wowhead", 64 }, { "Hueco", 88 }, { "Jefe", 126 }, { "Su wishlist", 88 } }

local COL_RECIBIDO = { { "Objeto", 236 }, { "Se lo llevó como", 118 }, { "Jefe", 136 }, { "Fecha", 76 } }
-- La tabla de toda la raid: { título, ancho, campo por el que ordena }
local COL_REPARTO = { { "Jugador", 200, "n" }, { "BiS", 70, "B" }, { "Mejora mayor", 104, "M" }, { "Mejora menor", 104, "m" },
	{ "Otros", 70, "O" }, { "Total", 70, "total" }, { "Este mes", 80, "mes" }, { "Asistencia", 90, "asist" } }

-- Cabeceras que se pulsan para ordenar; otra vez, al revés
local function CabecerasReparto(padre)
	local l = {}
	local x = 12 + 44
	for _, c in ipairs(COL_REPARTO) do
		local b = CreateFrame("Button", nil, padre)
		b:SetSize(c[2] + 8, 24)
		b:SetPoint("TOPLEFT", x - 4, -128)
		E.Luz(b)
		b.titulo, b.campo = c[1], c[3]
		b.letra = Texto(b, 11, "suave", false, c[2])
		b.letra:SetPoint("LEFT", 4, 0)
		b:SetScript("OnClick", function(self)
			ordenAlReves = ordenReparto == self.campo and not ordenAlReves
			ordenReparto = self.campo
			v.tabla:Ir(0)
			ns.Pintar()
		end)
		l[#l + 1] = b
		x = x + c[2] + 8
	end
	return l
end

local function Cabeceras(padre, columnas, conIcono)
	local l = {}
	local x = X0 + (conIcono and 44 or 12)
	for _, c in ipairs(columnas) do
		local t = Texto(padre, 11, "suave", false, c[2])
		t:SetPoint("TOPLEFT", x, -158)
		t:SetText(c[1])
		l[#l + 1] = t
		x = x + c[2] + 8
	end
	return l
end

-- ---------------------------------------------------------------------------------------
-- Crear la ventana
-- ---------------------------------------------------------------------------------------
-- Barra para marcar el objeto elegido, con las reglas de la web
local ALTO_EDITOR, ALTO_MANOS = 116, 32
local PRIORIDAD = 3 -- la de una mejora recién marcada, como en la web
local function CrearEditor(f)
	local e = CreateFrame("Frame", nil, f)
	e:SetPoint("BOTTOMLEFT", X0, 12)
	e:SetPoint("BOTTOMRIGHT", -12, 12)
	e:SetHeight(ALTO_EDITOR)
	E.Fondo(e, "panel")
	E.Marco(e)
	e.titulo = Texto(e, 12, "suave", false, 510)
	e.titulo:SetPoint("TOPLEFT", 12, -10)
	-- Lo de abajo no se mueve; con las manos, el editor crece por arriba
	local c = CreateFrame("Frame", nil, e)
	c:SetPoint("BOTTOMLEFT")
	c:SetPoint("BOTTOMRIGHT")
	c:SetHeight(ALTO_EDITOR)
	e.estado = Texto(c, 11, "texto", false, 636)
	e.estado:SetPoint("BOTTOMLEFT", 12, 8)
	-- De aquí al reparto: quién lo pide, con asistencia y botín, y el botón de anunciarlo
	e.reparto = E.Boton(e, "Ver reparto", 98, 24)
	e.reparto:SetPoint("TOPRIGHT", -10, -6)
	e.reparto:SetScript("OnClick", function()
		local id = elegidoBotin
		if not id then return end
		LimpiarBusqueda()
		listaBotin, jefeBotin, elegidoObjeto = nil, nil, id
		modo = "objeto"
		ns.Pintar()
	end)
	local function Boton(texto, x, ancho, alPulsar)
		local b = E.Boton(c, texto, ancho, 26)
		b:SetPoint("TOPLEFT", x, -34)
		b:Elegir(false)
		b:SetScript("OnClick", function()
			if not elegidoBotin then return end
			e.GuardarNota()
			alPulsar(ns.MiDeseo(elegidoBotin, elegidaMano) or {})
			ns.Pintar()
		end)
		return b
	end
	local function Mejora(estado)
		return function(w)
			ns.Marcar(elegidoBotin, elegidaMano, estado, (w.e == "M" or w.e == "m") and w.p or PRIORIDAD)
		end
	end
	e.marcas = {
		B = Boton("BiS", 12, 60, function() ns.Marcar(elegidoBotin, elegidaMano, "B") end),
		M = Boton("Mejora mayor", 71, 104, Mejora("M")),
		m = Boton("Mejora menor", 174, 104, Mejora("m")),
	}
	-- La elegida, con el color de su marca en toda la ventana
	e.marcas.B.color, e.marcas.M.color, e.marcas.m.color = { 1, 0.71, 0.29, 1 }, { 0.718, 0.651, 1, 1 }, { 0.498, 0.753, 1, 1 }
	-- Un patrón no es BiS ni mejora: se necesita o no. En la web queda como Mejora mayor, P1.
	e.necesito = Boton("Lo necesito", 12, 110, function() ns.Marcar(elegidoBotin, elegidaMano, "M", 1) end)
	e.prioTxt = Texto(c, 12, "suave")
	e.prioTxt:SetPoint("TOPLEFT", 294, -41)
	e.prios = {}
	for p = 1, 5 do
		e.prios[p] = Boton(tostring(p), 356 + (p - 1) * 27, 28, function(w) ns.Marcar(elegidoBotin, elegidaMano, w.e, p) end)
	end
	e.quitar = Boton("Quitar", 580, 70, function() ns.Marcar(elegidoBotin, elegidaMano, "X") end)

	-- Las armas de una mano se marcan mano por mano
	e.manos = {}
	for i, mano in ipairs({ "P", "S" }) do
		local b = E.Boton(e, "", 314, 26)
		b:SetPoint("TOPLEFT", 12 + (i - 1) * 324, -34)
		b:SetScript("OnClick", function()
			e.GuardarNota()
			elegidaMano = mano
			ns.Pintar()
		end)
		e.manos[mano] = b
	end

	-- La nota para los oficiales: se guarda sola con Intro, Esc, al elegir otro objeto o al cerrar
	local n = E.Buscador(c, 638, "", function() end)
	n:SetHeight(24)
	n:SetMaxLetters(200)
	n:SetPoint("TOPLEFT", 12, -65)
	e.nota = n
	-- true si había algo que guardar
	function e.GuardarNota()
		if not n.id or not n:IsEnabled() or n:GetText() == n.cargada then return false end
		n.cargada = n:GetText()
		return ns.Anotar(n.id, n.mano, n.cargada)
	end
	local function Guardar() if e.GuardarNota() then ns.Pintar() end end
	n:HookScript("OnEditFocusLost", Guardar)
	n:HookScript("OnHide", Guardar)
	n.borrar:HookScript("OnClick", Guardar)
	return e
end

local function Crear()
	local f = CreateFrame("Frame", "DotFSyncVentana", UIParent)
	f:SetSize(ANCHO, ALTO)
	f:SetScale(ns.Escala())
	f:SetPoint("CENTER")
	f:SetFrameStrata("HIGH")
	f:SetToplevel(true)
	f:SetClampedToScreen(true)
	f:SetMovable(true)
	f:EnableMouse(true)
	f:RegisterForDrag("LeftButton")
	f:SetScript("OnDragStart", f.StartMoving)
	f:SetScript("OnDragStop", function(self)
		self:StopMovingOrSizing()
		local p, _, rp, x, y = self:GetPoint()
		Opciones().pos = { p = p, rp = rp, x = x, y = y }
	end)
	local pos = Opciones().pos
	if pos then
		f:ClearAllPoints()
		f:SetPoint(pos.p, UIParent, pos.rp, pos.x, pos.y)
	end
	E.Fondo(f, "fondo")
	E.Marco(f)

	-- Cabecera: logo, nombre, dónde estás, fecha de la wishlist y cerrar
	local cab = f:CreateTexture(nil, "BACKGROUND", nil, 1)
	cab:SetColorTexture(unpack(E.COLOR.panel))
	cab:SetPoint("TOPLEFT", 1, -1)
	cab:SetPoint("TOPRIGHT", -1, -1)
	cab:SetHeight(84)
	E.Raya(f, 1, -85, ANCHO - 2)
	local rojo = f:CreateTexture(nil, "ARTWORK")
	rojo:SetColorTexture(unpack(E.COLOR.rojo))
	rojo:SetPoint("TOPLEFT")
	rojo:SetPoint("TOPRIGHT")
	rojo:SetHeight(3)
	local logo = f:CreateTexture(nil, "ARTWORK")
	logo:SetTexture("Interface\\AddOns\\DotFSync\\Media\\logo-128")
	logo:SetSize(38, 38)
	logo:SetPoint("TOPLEFT", 12, -9)
	local titulo = Texto(f, 15, "plata", true)
	titulo:SetPoint("TOPLEFT", 60, -10)
	titulo:SetText("Darkness of the Fallen")
	f.titulo = Texto(f, 11, "suave")
	f.titulo:SetPoint("TOPLEFT", 60, -30)
	f.fecha = Texto(f, 11, "suave") -- sin ancho fijo ni pastilla: así llegó a no verse
	f.fecha:SetPoint("TOPRIGHT", -52, -20)
	local cerrar = CreateFrame("Button", nil, f)
	cerrar:SetSize(32, 32)
	cerrar:SetPoint("TOPRIGHT", -8, -10)
	E.Luz(cerrar)
	local equis = Texto(cerrar, 22, "suave")
	equis:SetPoint("CENTER")
	equis:SetText("×")
	cerrar:SetScript("OnClick", function() f:Hide() end)

	f.pestanas = {}
	local x = 12
	for i, p in ipairs({ { "Por jefe", "jefe" }, { "Por objeto", "objeto" }, { "Por jugador", "jugador" }, { "Reparto", "reparto" }, { "Sincronización", "sync" }, { "Ajustes", "ajustes" } }) do
		local b = E.Pestana(f, p[1])
		b:SetPoint("TOPLEFT", x, -50)
		b.clave = p[2]
		b:SetScript("OnClick", function(self)
			modo = self.clave
			ns.Pintar()
		end)
		x = x + b:GetWidth()
		f.pestanas[i] = b
	end

	-- Raids (pestaña «Por jefe»)
	f.raids = {}
	for i, raid in ipairs(ns.BOTIN) do
		local b = E.Boton(f, raid.corto, ({ 104, 104, 74 })[i] or 94, 26)
		b:SetPoint("TOPLEFT", 12 + (i - 1) * 103, -96)
		b.raid = raid
		b:SetScript("OnClick", function()
			elegidoRaid, elegidoJefe, elegidoBotin = raid, nil, nil
			Opciones().raid = raid.id
			f.izq:Ir(0)
			f.derJefe:Ir(0)
			ns.Pintar()
		end)
		f.raids[i] = b
	end

	-- Izquierda
	f.buscar = E.Buscador(f, IZQ, "Buscar jefe, objeto o jugador", function(texto)
		filtro = texto:lower():gsub("^%s+", ""):gsub("%s+$", "")
		ns.Pintar()
	end)
	f.izq = E.Lista(f, FILA_IZQ, FilaIzq)
	f.izq.sf:SetWidth(IZQ)
	f.izq.sf:SetPoint("BOTTOMLEFT", 12, 12)

	-- Derecha: cabecera del elegido
	f.icono = f:CreateTexture(nil, "ARTWORK")
	f.icono:SetSize(48, 48)
	f.icono:SetPoint("TOPLEFT", X0, -95)
	f.nombre = Texto(f, 17, "texto", true, 416)
	f.nombre:SetPoint("TOPLEFT", X0 + 60, -98)
	f.detalle = Texto(f, 12, "suave", false, 416)
	f.detalle:SetPoint("TOPLEFT", X0 + 60, -123)
	local zona = CreateFrame("Frame", nil, f)
	zona:SetAllPoints(f.icono)
	zona:EnableMouse(true)
	zona:SetScript("OnEnter", function(self)
		if modo == "objeto" and elegidoObjeto then
			self.id = elegidoObjeto
			TooltipObjeto(self)
		end
	end)
	zona:SetScript("OnLeave", function() GameTooltip:Hide() end)

	f.chk = E.Casilla(f, "Solo los de la banda")
	f.chk:SetPoint("TOPRIGHT", -12, -108)
	f.chk:SetScript("OnClick", function(self)
		ns.Poner("soloBanda", not self:GetChecked())
		ns.Pintar()
	end)

	-- Derecha: tablas
	f.cabObjeto = Cabeceras(f, COL_OBJETO, false)
	f.cabJugador = Cabeceras(f, COL_JUGADOR, true)
	f.derObjeto = E.Lista(f, FILA_DER, FilaDer(COL_OBJETO, false))
	f.derJugador = E.Lista(f, FILA_DER, FilaDer(COL_JUGADOR, true))
	f.cabRecibido = Cabeceras(f, COL_RECIBIDO, true)
	f.derRecibido = E.Lista(f, FILA_DER, FilaDer(COL_RECIBIDO, true))
	f.cabBis = Cabeceras(f, COL_BIS, true)
	f.derBis = E.Lista(f, FILA_DER, FilaDer(COL_BIS, true))
	for _, l in ipairs({ f.derObjeto, f.derJugador, f.derRecibido, f.derBis }) do
		l.sf:SetPoint("TOPLEFT", X0, -178)
		l.sf:SetPoint("BOTTOMRIGHT", -12, 68)
	end
	f.vistas = {}
	for i, k in ipairs({ "wishlist", "recibido", "wowhead" }) do
		local b = E.Boton(f, "", 98, 26)
		b:SetPoint("TOPRIGHT", -12 - (3 - i) * 97, -95)
		b.vista = k
		b:SetScript("OnClick", function(self) vista = self.vista ns.Pintar() end)
		f.vistas[i] = b
	end
	f.cabReparto = CabecerasReparto(f)
	f.tabla = E.Lista(f, FILA_DER, FilaDer(COL_REPARTO, true))
	f.tabla.sf:SetPoint("TOPLEFT", 12, -154)
	f.tabla.sf:SetPoint("BOTTOMRIGHT", -12, 12)
	f.ayudaReparto = Texto(f, 12, "suave", false, 480)
	f.ayudaReparto:SetPoint("TOPLEFT", X0, -102)
	f.ayudaReparto:SetText("Clic en una columna: ordenar. Clic en un jugador: qué se ha llevado.")
	f.derJefe = E.Lista(f, FILA_BOTIN, FilaBotin)
	-- La primera vez: con qué especialización se mira el BiS de Wowhead
	local p = CreateFrame("Frame", nil, f)
	p:SetPoint("TOPLEFT", X0, -152)
	p:SetPoint("TOPRIGHT", -12, -152)
	p:SetHeight(38)
	E.Fondo(p, "panel")
	E.Marco(p, "borde")
	local pt = Texto(p, 12, "texto")
	pt:SetPoint("LEFT", 12, 0)
	pt:SetText("Tu especialización, para el BiS de Wowhead:")
	local _, miClase = UnitClass("player")
	local specs = ns.Specs(miClase)
	local function Elegir(id)
		return function()
			ns.ElegirSpec(id)
			ns.Pintar()
		end
	end
	for i, s in ipairs(specs) do
		local b = E.Boton(p, s.nombre, 80, 24)
		b:SetPoint("LEFT", 270 + (i - 1) * 79, 0)
		b:SetScript("OnClick", Elegir(s.id))
	end
	local no = E.Boton(p, "Ahora no", 62, 24)
	no:SetPoint("RIGHT", -7, 0)
	no:SetScript("OnClick", Elegir("no"))
	f.pregunta = p
	f.medir = Texto(f, 12) -- sin ancho: mide un texto antes de recortarlo
	f.medir:SetPoint("TOPLEFT")
	f.medir:SetAlpha(0)
	f.editor = CrearEditor(f)
	f.derJefe.sf:SetPoint("BOTTOMRIGHT", f.editor, "TOPRIGHT", 0, 10)
	f.vacio = Texto(f, 13, "suave", false, ANCHO - X0 - 40)
	f.vacio:SetWordWrap(true)
	f.vacio:SetPoint("TOPLEFT", X0 + 12, -210)

	-- Pie
	local barra = CreateFrame("Frame", nil, f)
	barra:SetPoint("BOTTOMLEFT", X0, 12)
	barra:SetPoint("BOTTOMRIGHT", -12, 12)
	barra:SetHeight(48)
	E.Fondo(barra, "panel")
	E.Marco(barra)
	f.barra = barra
	f.pie = Texto(barra, 11, "suave")
	f.pie:SetWordWrap(true)
	f.pie:SetMaxLines(2)
	f.pie:SetPoint("LEFT", 12, 0)
	f.anunciar = E.Boton(barra, "Anunciar quién lo pide", 150, 28, "principal")
	f.anunciar:SetPoint("RIGHT", -10, 0)
	f.anunciar:SetScript("OnClick", function() ns.Anunciar() end)
	f.todo = E.Boton(barra, "Ver todo lo pedido", 124, 28)
	f.todo:SetPoint("RIGHT", f.anunciar, "LEFT", -8, 0)
	f.todo:SetScript("OnClick", function() ns.Abrir() end)

	-- Sincronización: un bloque de texto
	f.sync = Texto(f, 13, "texto", false, ANCHO - 48)
	f.sync:SetWordWrap(true)
	f.sync:SetJustifyV("TOP")
	f.sync:SetSpacing(5)
	f.sync:SetPoint("TOPLEFT", 24, -100)

	f.ajustes = ns.CrearAjustes(f)

	tinsert(UISpecialFrames, "DotFSyncVentana")
	return f
end

-- ---------------------------------------------------------------------------------------
-- Pintar
-- ---------------------------------------------------------------------------------------
local function Mostrar(lista, si) for _, x in ipairs(lista) do x:SetShown(si) end end

local function ObjetosVisibles(d)
	local l = {}
	if listaBotin then
		for _, id in ipairs(listaBotin) do l[#l + 1] = id end
	elseif d then
		for id in pairs(d.deseos) do
			local info = d.objetos[id]
			if Coincide(info and info.nombre) or Coincide(info and info.jefe) then l[#l + 1] = id end
		end
	end
	local function Peso(x)
		local n = Recuento(x)
		return n.B * 100 + n.M * 10 + n.m
	end
	table.sort(l, function(a, b)
		local pa, pb = Peso(a), Peso(b)
		if pa ~= pb then return pa > pb end
		return a < b
	end)
	return l
end

local function JugadoresVisibles(d)
	local l = {}
	if not d then return l end
	for clave, deseos in pairs(d.porJugador) do
		local r = d.raiders[clave] or { n = deseos[1].n }
		if Coincide(r.n) then l[#l + 1] = { clave = clave, r = r, deseos = deseos } end
	end
	-- Y quien ha recibido algo sin tener wishlist
	for clave in pairs(d.recibidos) do
		local r = d.raiders[clave]
		if r and not d.porJugador[clave] and Coincide(r.n) then l[#l + 1] = { clave = clave, r = r, deseos = {} } end
	end
	table.sort(l, function(a, b) return a.r.n < b.r.n end)
	return l
end

-- «Lo necesita» en los patrones; si no, el estado de la web con su prioridad
local function TextoMarca(w, patron)
	local est = ns.ESTADOS[w.e]
	if patron and w.e == "M" then return est.color .. "Lo necesito|r" end
	return est.color .. est.texto .. "|r" .. (w.e ~= "B" and (" P" .. w.p) or "")
end

-- Para quién es BiS según Wowhead sin que lo pida ni lo tenga: { clave, n, clase, asist, mes, dentro }
local function SinPedir(d, id)
	local l = {}
	if not d or d.mia or not ns.Op("wowheadOtros") then return l end
	local piden = {}
	for _, w in ipairs(d.deseos[id] or {}) do piden[w.clave] = true end
	for _, j in ipairs((ns.Reparto())) do
		if not piden[j.clave] and (j.dentro or not soloBanda) and ns.BisDe(j.clave, id) == 1 then
			local tiene = false
			for _, o in ipairs(d.recibidos[j.clave] or {}) do if o.id == id then tiene = true end end
			if not tiene then l[#l + 1] = j end
		end
	end
	table.sort(l, function(a, b)
		if a.dentro ~= b.dentro then return a.dentro end
		return a.n < b.n
	end)
	return l
end
local function NadieLoPide(d, id)
	local l = SinPedir(d, id)
	if #l == 0 then return SUAVE .. "Nadie lo pide|r" end
	local n = {}
	for i = 1, math.min(#l, 4) do n[i] = l[i].n end
	return SUAVE .. "Nadie lo pide. Wowhead: BiS para " .. table.concat(n, ", ") .. (#l > 4 and " y " .. (#l - 4) .. " más" or "") .. "|r"
end

-- Quién lo pide, en una línea. Si no caben todos, los que faltan se cuentan: nunca se cortan sin decirlo.
local function QuienPide(id)
	local personas, trozos = {}, {}
	local ultimo
	for _, e in ipairs({ "B", "M", "m" }) do
		for _, c in ipairs(ns.Candidatos(id)) do
			if c.e == e and not c.tiene and (c.dentro or not soloBanda) then
				personas[c.clave] = true
				local antes = ultimo == e and "   " or (ultimo and "      " or "") .. PASTILLA[e] .. CORTO[e] .. "  "
				ultimo = e
				trozos[#trozos + 1] = antes .. (c.dentro and ns.ColorClase(c.clase) or SUAVE) .. c.n .. "|r"
					.. (e ~= "B" and (SUAVE .. " P" .. c.p .. "|r") or "")
			end
		end
	end
	local n = #trozos
	local texto = table.concat(trozos)
	v.medir:SetText(texto)
	while n > 1 and v.medir:GetStringWidth() > ANCHO_PIDEN do
		n = n - 1
		texto = table.concat(trozos, "", 1, n) .. "   +" .. (#trozos - n) .. " más"
		v.medir:SetText(texto)
	end
	return texto, personas
end

local function Pedido(d, id)
	if soloBanda then return next((select(2, QuienPide(id)))) ~= nil end
	for _, w in ipairs(d.deseos[id] or {}) do if not w.tiene then return true end end
	return false
end

local function PintarEditor(d, completo)
	local e = v.editor
	local id = elegidoBotin
	local nombre = ns.Identidad()
	e:SetShown(id ~= nil)
	if not id then return end
	e.reparto:SetShown(completo and Pedido(d, id))
	local n = e.nota
	local porMano = ns.PorMano(id)
	if n.id ~= id then elegidaMano = porMano and ((ns.MiDeseo(id) or {}).mano or "P") or nil end
	if n.id ~= id or n.mano ~= elegidaMano then
		e.GuardarNota()
		n:ClearFocus() -- antes de cambiar de dueño: al soltar el cursor también se guarda
		n.id, n.mano, n.cargada = id, elegidaMano, nil
	end
	e:SetHeight(ALTO_EDITOR + (porMano and ALTO_MANOS or 0))
	for mano, b in pairs(e.manos) do
		b:SetShown(porMano)
		if porMano then
			local suya = ns.MiDeseo(id, mano)
			b:SetText((mano == "P" and "Mano principal: " or "Mano secundaria: ")
				.. (suya and suya.e and TextoMarca(suya) .. (suya.tiene and SUAVE .. " (la tienes)|r" or "") or SUAVE .. "sin marcar|r"))
			b:Elegir(mano == elegidaMano)
		end
	end
	local w = ns.MiDeseo(id, elegidaMano) or {}
	local oficio, tiene = ns.Patron(id)
	local nota = w.e and w.nota or ""
	local cortada = ns.NotaCortada(nota)
	n:SetEnabled(w.e ~= nil and not cortada)
	n.borrar:SetEnabled(w.e ~= nil and not cortada)
	n.pista:SetText(w.e and "Nota para los oficiales: por qué lo necesitas, qué te sustituye…" or "Marca el objeto para poder dejar una nota a los oficiales")
	-- Mientras se escribe no se toca el texto
	if n.cargada ~= nota and (n.cargada == nil or not n:HasFocus()) then
		n.cargada = nota
		n:SetText(nota)
		n:SetCursorPosition(0)
	end
	e.titulo:SetText("Tu marca en " .. ns.Nombre(id) .. ", para " .. (nombre or "?"))
	for est, b in pairs(e.marcas) do
		b:SetShown(not oficio)
		b:Elegir(w.e == est)
	end
	e.necesito:SetShown(oficio ~= nil)
	e.necesito:SetEnabled(tiene == true)
	e.necesito:Elegir(w.e ~= nil)
	local mejora = not oficio and (w.e == "M" or w.e == "m")
	e.prioTxt:SetText(mejora and "Prioridad" or (not oficio and w.e == "B" and "Prioridad 1, siempre") or "")
	for p, b in ipairs(e.prios) do
		b:SetShown(mejora)
		b:Elegir(mejora and w.p == p)
	end
	e.quitar:SetEnabled(w.e ~= nil)

	local texto
	if w.estado == "pendiente" then
		texto = AMBAR .. "|cffffd08aSin subir:|r " .. ns.ComoSubir()
	elseif w.estado == "peticion" then
		texto = AMBAR .. "|cffffd08a" .. (w.texto ~= "" and w.texto or "Petición enviada a los oficiales de botín.") .. "|r"
	elseif w.estado == "error" then
		texto = ROJA .. "|cffff8a8aLa web no lo aceptó:|r " .. (w.texto or "")
	elseif w.tiene then
		texto = "Ya lo tienes, según la web."
	elseif w.e then
		texto = VERDE .. "Está así en tu wishlist de la web."
	elseif oficio and not tiene then
		texto = "Patrón de " .. oficio .. ": este personaje no tiene esa profesión."
	elseif oficio then
		texto = "Patrón de " .. oficio .. ": coincide con tu profesión."
	else
		texto = "No lo tienes marcado."
	end
	local rango, spec = ns.MiBis(id)
	if rango then texto = texto .. PLATA .. "  Wowhead: " .. ns.RANGOS[rango] .. " para " .. spec.nombre .. ".|r" end
	if cortada then texto = texto .. " La nota es larga: cámbiala en la web." end
	e.estado:SetText(texto)
end

local function ObjetoCoincide(o) return Coincide(o[2]) or Coincide((ns.InfoObjeto(o[1]))) end

local function PintarJefe(d)
	local completo = d ~= nil and not d.mia
	if v.editor.nota.id ~= elegidoBotin then v.editor.GuardarNota() end -- antes de pintar las marcas
	if not elegidoRaid then
		elegidoRaid = ns.BOTIN[1]
		for _, raid in ipairs(ns.BOTIN) do if raid.id == Opciones().raid then elegidoRaid = raid end end
	end

	-- Izquierda: los jefes; con búsqueda, los de cualquier raid que coinciden o tienen algo que coincide
	local lista, raidDe = {}, {}
	for _, raid in ipairs(ns.BOTIN) do
		if filtro ~= "" or raid == elegidoRaid then
			for _, jefe in ipairs(raid.jefes) do
				local vale = Coincide(jefe.nombre)
				for _, o in ipairs(jefe.objetos) do vale = vale or ObjetoCoincide(o) end
				if vale then
					lista[#lista + 1] = jefe
					raidDe[jefe] = raid
				end
			end
		end
	end
	if not tContains(lista, elegidoJefe) then
		elegidoJefe = lista[1]
		for i = #lista, 1, -1 do if raidDe[lista[i]] == elegidoRaid then elegidoJefe = lista[i] end end
	end
	if elegidoJefe then elegidoRaid = raidDe[elegidoJefe] end
	for _, b in ipairs(v.raids) do b:Elegir(b.raid == elegidoRaid) end
	for i, jefe in ipairs(lista) do
		local b = v.izq:Fila(i)
		b.id, b.clave = nil, nil
		Retrato(b.icono, jefe)
		b.nombre:SetText(jefe.nombre)
		local pedidos, mios = 0, 0
		for _, o in ipairs(jefe.objetos) do
			if completo and Pedido(d, o[1]) then pedidos = pedidos + 1 end
			local w = ns.MiDeseo(o[1])
			if w and w.e and not w.tiene then mios = mios + 1 end
		end
		b.sub:SetText(filtro ~= "" and raidDe[jefe].corto or (completo and (pedidos .. " de " .. #jefe.objetos .. " pedidos") or (#jefe.objetos .. " objetos")))
		b.lado:SetText(mios > 0 and (mios .. (mios == 1 and " tuyo" or " tuyos")) or "")
		b.sel:SetShown(jefe == elegidoJefe)
		b:SetScript("OnClick", function()
			elegidoJefe, elegidoBotin = jefe, nil
			v.derJefe:Ir(0)
			ns.Pintar()
		end)
		b:SetScript("OnEnter", nil)
	end
	v.izq:Fin(#lista)

	-- Derecha: su botín
	local objetos, gente = {}, {}
	if elegidoJefe then
		local todo = Coincide(elegidoJefe.nombre)
		for _, o in ipairs(elegidoJefe.objetos) do
			if todo or ObjetoCoincide(o) then objetos[#objetos + 1] = o end
		end
		-- Lo que alguien pide, primero; dentro de cada grupo, el orden del catálogo
		if completo then
			local si, no = {}, {}
			for _, o in ipairs(objetos) do table.insert(Pedido(d, o[1]) and si or no, o) end
			for _, o in ipairs(no) do si[#si + 1] = o end
			objetos = si
		end
	end
	local esta = false
	for _, o in ipairs(objetos) do if o[1] == elegidoBotin then esta = true end end
	if not esta then elegidoBotin = objetos[1] and objetos[1][1] end
	for i, o in ipairs(objetos) do
		local b = v.derJefe:Fila(i)
		local id = o[1]
		b.id = id
		IconoObjeto(b.icono, id)
		b.nombre:SetText(ns.Nombre(id))
		local rango = ns.MiBis(id)
		b.tipo:SetText(o[4] .. (rango and (o[4] ~= "" and " · " or "") .. (rango == 1 and PLATA or "") .. "Wowhead: " .. ns.RANGOS[rango] .. (rango == 1 and "|r" or "") or ""))
		local oficio = ns.Patron(id)
		if completo then
			local texto, personas = QuienPide(id)
			for k in pairs(personas) do gente[k] = true end
			b.sub:SetText(texto ~= "" and texto or NadieLoPide(d, id))
		else
			b.sub:SetText(oficio and (SUAVE .. "Patrón de " .. oficio .. "|r") or "")
		end
		local w = ns.MiDeseo(id)
		local marca = ""
		if w and w.e then
			marca = TextoMarca(w, oficio) .. (w.dos and " ×2" or "") .. (w.tiene and " " .. SUAVE .. "(lo tienes)|r" or "")
		end
		if w and w.estado == "pendiente" then marca = (w.e and marca or SUAVE .. "Quitado|r") .. " |cffffd08a(sin subir)|r" end
		if w and w.estado == "peticion" then marca = "|cffffd08aPetición enviada|r" end
		if w and w.estado == "error" then marca = marca .. " |cffff8a8a(rechazado)|r" end
		b.marca:SetText(marca ~= "" and "Tu marca: " .. marca or "")
		b.sel:SetShown(id == elegidoBotin)
		b:SetScript("OnEnter", function(self)
			TooltipObjeto(self)
			if not completo then return end
			local hay = false
			for _, c in ipairs(ns.Candidatos(self.id)) do
				if c.nota and not c.tiene and (c.dentro or not soloBanda) then
					if not hay then GameTooltip:AddLine(" ") end
					hay = true
					GameTooltip:AddLine(ns.ColorClase(c.clase) .. c.n .. ":|r " .. c.nota, 1, 1, 1, true)
				end
			end
			if hay then GameTooltip:Show() end
		end)
		b:SetScript("OnClick", function(self)
			if IsModifiedClick("CHATLINK") then
				ns.Enlazar(self.id)
				return
			end
			elegidoBotin = self.id
			ns.Pintar()
		end)
	end
	v.derJefe:Fin(#objetos)

	if elegidoJefe then
		Retrato(v.icono, elegidoJefe)
		v.nombre:SetText(elegidoJefe.nombre)
		local n = 0
		for _ in pairs(gente) do n = n + 1 end
		v.detalle:SetText(elegidoRaid.corto .. ", " .. #objetos .. " objetos"
			.. (completo and (", " .. n .. (n == 1 and " persona pide algo" or " personas piden algo")) or ""))
	end
	v.vacio:SetText(#lista == 0 and ("Nada coincide con «" .. filtro .. "».") or "")
	PintarEditor(d, completo)
end

-- A quién se nombra: los de la banda que lo piden y no lo tienen
local function TextoAnuncio(id)
	local partes = {}
	for _, e in ipairs({ "B", "M", "m" }) do
		local nombres = {}
		for _, c in ipairs(ns.Candidatos(id)) do
			if c.e == e and c.dentro and not c.tiene then nombres[#nombres + 1] = c.n end
		end
		if #nombres > 0 then partes[#partes + 1] = ns.ESTADOS[e].texto .. ": " .. table.concat(nombres, ", ") end
	end
	return table.concat(partes, " · "), partes
end

local function PintarObjeto(d)
	local lista = ObjetosVisibles(d)
	if elegidoObjeto and not tContains(lista, elegidoObjeto) and not listaBotin then elegidoObjeto = nil end
	elegidoObjeto = elegidoObjeto or lista[1]
	for i, id in ipairs(lista) do
		local b = v.izq:Fila(i)
		b.id = id
		IconoObjeto(b.icono, id)
		b.lado:SetText("")
		b.nombre:SetText(ns.Nombre(id))
		b.sub:SetText(TextoRecuento(Recuento(id)))
		b.sel:SetShown(id == elegidoObjeto)
		b:SetScript("OnClick", function(self)
			elegidoObjeto = self.id
			ns.Pintar()
		end)
		b:SetScript("OnEnter", TooltipObjeto)
	end
	v.izq:Fin(#lista)

	local filas = {}
	if elegidoObjeto then
		for _, c in ipairs(ns.Candidatos(elegidoObjeto)) do
			if not soloBanda or (c.dentro and not c.tiene) then filas[#filas + 1] = c end
		end
		local piden = #filas
		-- Al final, para quién es BiS según Wowhead aunque no lo pida: solo informa, no se anuncia
		for _, j in ipairs(SinPedir(d, elegidoObjeto)) do
			filas[#filas + 1] = { n = j.n, clave = j.clave, clase = j.clase, asist = j.asist, botin = j.mes, dentro = j.dentro }
		end
		IconoObjeto(v.icono, elegidoObjeto)
		v.nombre:SetText(ns.Nombre(elegidoObjeto))
		local _, _, _, _, _, tipo, subtipo, _, hueco = ns.InfoObjeto(elegidoObjeto)
		local jefe = d and d.objetos[elegidoObjeto] and d.objetos[elegidoObjeto].jefe
		local partes = {}
		for _, x in ipairs({ hueco and _G[hueco] or "", subtipo or tipo or "", jefe or "" }) do
			if x ~= "" then partes[#partes + 1] = x end
		end
		partes[#partes + 1] = piden == 1 and "1 lo pide" or piden .. " lo piden"
		v.detalle:SetText(table.concat(partes, ", "))
	end
	for i, c in ipairs(filas) do
		local fila = v.derObjeto:Fila(i)
		local est = ns.ESTADOS[c.e]
		fila.icono:Hide()
		fila.fondo:SetShown(i % 2 == 0)
		-- El que no está o ya lo tiene sale en gris, pero se lee igual de bien
		local vale = c.dentro and not c.tiene
		local gris = vale and "" or SUAVE
		local fin = vale and "" or "|r"
		fila.c[1]:SetText(ns.ColorClase(c.clase) .. c.n .. "|r" .. (c.nota and SUAVE .. " (nota)|r" or ""))
		fila.c[2]:SetText(est and PASTILLA[c.e] .. (vale and est.color or SUAVE) .. est.texto .. "|r" or SUAVE .. "No lo pide|r")
		fila.c[3]:SetText(gris .. (c.p or "—") .. fin)
		local rango, spec = ns.BisDe(c.clave, elegidoObjeto)
		fila.c[4]:SetText(not ns.Op("wowheadOtros") and "" or rango and TextoRango(rango) or SUAVE .. (not spec and "Sin especializ." or next(spec.bis) and "No está" or "Sin datos") .. "|r")
		fila.c[5]:SetText(c.asist and ((not vale and SUAVE or c.asist >= 85 and "|cffececee" or "|cffffb54a") .. c.asist .. " %|r") or "—")
		fila.c[6]:SetText(gris .. (c.botin and tostring(c.botin) or "—") .. fin)
		fila.c[7]:SetText(SUAVE .. (c.tiene and "Ya lo tiene" or (c.dentro and "|cff9ff3b3Dentro|r" or "Fuera")) .. "|r")
		fila.clave = c.clave
		fila.nota = c.nota
		fila:SetScript("OnEnter", function(self)
			GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
			GameTooltip:AddLine(c.n)
			if self.nota then GameTooltip:AddLine(self.nota, 1, 1, 1, true) end
			local _, n = ns.Recibidos(self.clave)
			GameTooltip:AddLine(TextoLlevado(n), 1, 1, 1, true)
			local r, s = ns.BisDe(self.clave, elegidoObjeto)
			if ns.Op("wowheadOtros") then
				GameTooltip:AddLine("Wowhead: " .. (not s and "en la web no consta su especialización" or (r and ns.RANGOS[r] or next(s.bis) and "no está en su guía" or "su guía aún no valora las raids") .. " (" .. s.nombre .. ")"), 0.87, 0.88, 0.9)
			end
			GameTooltip:AddLine("Clic: su wishlist entera", 0.68, 0.67, 0.7)
			GameTooltip:Show()
		end)
		fila:SetScript("OnClick", function(self)
			elegidoJugador = self.clave
			modo, vista = "jugador", "wishlist"
			ns.Pintar()
		end)
	end
	v.derObjeto:Fin(#filas)

	if not d then
		v.vacio:SetText("")
	elseif #lista == 0 then
		v.vacio:SetText(listaBotin and "Nadie de la wishlist quiere lo que ha caído." or ("Nada coincide con «" .. filtro .. "»."))
	elseif #filas == 0 then
		v.vacio:SetText(soloBanda and "Nadie de la banda lo tiene en la wishlist." or "Nadie lo tiene en la wishlist.")
	else
		v.vacio:SetText("")
	end
	-- Lo que saldrá en el chat se lee antes de mandarlo
	local texto = elegidoObjeto and (IsInRaid() or IsInGroup()) and TextoAnuncio(elegidoObjeto) or ""
	v.pie:SetWidth(listaBotin and 330 or 474)
	v.pie:SetText(texto ~= "" and ("Se enviará: " .. texto) or "Orden: lo que pide, prioridad, asistencia y menos botín, igual que en la web." .. (ns.Op("wowheadOtros") and "\nWowhead solo orienta: no cambia el orden." or ""))
	local hecho = anunciado ~= nil and anunciado == elegidoObjeto
	v.anunciar:SetText(hecho and "Anunciado" or "Anunciar quién lo pide")
	v.anunciar:SetEnabled(texto ~= "" and not hecho)
	v.todo:SetShown(listaBotin ~= nil)
end

local function IconoClase(t, clase)
	local coords = clase and CLASS_ICON_TCOORDS and CLASS_ICON_TCOORDS[clase]
	if coords then
		t:SetTexture("Interface\\Glues\\CharacterCreate\\UI-CharacterCreate-Classes")
		t:SetTexCoord(unpack(coords))
	else
		t:SetTexture(134400)
		t:SetTexCoord(0, 1, 0, 1)
	end
end
local function TextoAsistencia(asist)
	return asist and ((asist >= 85 and "|cffececee" or "|cffffb54a") .. asist .. " %|r") or SUAVE .. "—|r"
end

-- Lo que se ha llevado el jugador elegido, lo último primero
local function PintarRecibido(lista)
	for i, o in ipairs(lista) do
		local fila = v.derRecibido:Fila(i)
		fila.icono:Show()
		fila.icono:SetTexCoord(0.07, 0.93, 0.07, 0.93)
		fila.icono:SetTexture(o.id and ns.Icono(o.id) or 134400)
		fila.fondo:SetShown(i % 2 == 0)
		fila.c[1]:SetText(o.id and ns.Nombre(o.id) or o.nombre)
		fila.c[2]:SetText(LLEVO[o.e] or SUAVE .. "No consta|r")
		fila.c[3]:SetText(o.jefe ~= "" and o.jefe or "—")
		fila.c[4]:SetText(o.t > 0 and date("%d/%m/%y", o.t) or "—")
		fila.id = o.id
		fila:SetScript("OnEnter", TooltipObjeto)
		fila:SetScript("OnClick", function(self)
			if self.id and IsModifiedClick("CHATLINK") then ns.Enlazar(self.id) end
		end)
	end
	v.derRecibido:Fin(#lista)
end

-- Lo que recomienda Wowhead a su especialización, por hueco, y si lo pide
local function PintarBis(d, lista, recibido)
	local pide, tiene = {}, {}
	for _, w in ipairs(d and d.porJugador[elegidoJugador] or {}) do pide[w.id] = w end
	for _, o in ipairs(recibido) do if o.id then tiene[o.id] = true end end
	for i, o in ipairs(lista) do
		local fila = v.derBis:Fila(i)
		local w = pide[o.id]
		fila.id = o.id
		fila.icono:Show()
		IconoObjeto(fila.icono, o.id)
		fila.fondo:SetShown(i % 2 == 0)
		fila.c[1]:SetText(ns.Nombre(o.id))
		fila.c[2]:SetText(TextoRango(o.rango))
		fila.c[3]:SetText(SUAVE .. o.hueco .. "|r")
		fila.c[4]:SetText(o.jefe)
		fila.c[5]:SetText((tiene[o.id] or w and w.tiene) and "|cff8fe0a4Lo tiene|r" or w and PASTILLA[w.e] .. ns.ESTADOS[w.e].color .. ns.ESTADOS[w.e].texto .. "|r" or SUAVE .. "No lo pide|r")
		fila:SetScript("OnEnter", TooltipObjeto)
		fila:SetScript("OnClick", function(self)
			if IsModifiedClick("CHATLINK") then return ns.Enlazar(self.id) end
			-- A su jefe: allí se ve quién lo pide y se puede marcar
			local info = ns.DelBotin(self.id)
			elegidoRaid, elegidoJefe, elegidoBotin, modo = info.raid, info.jefe, self.id, "jefe"
			LimpiarBusqueda()
			ns.Pintar()
		end)
	end
	v.derBis:Fin(#lista)
end

-- Toda la raid de un vistazo: cuánto se ha llevado cada uno y con qué
local function PintarReparto()
	local lista = {}
	for _, j in ipairs((ns.Reparto())) do
		if Coincide(j.n) and (not soloBanda or j.dentro) then lista[#lista + 1] = j end
	end
	local campo = ordenReparto
	local menorPrimero = (campo == "n") ~= ordenAlReves
	table.sort(lista, function(a, b)
		local x, y = a[campo] or -1, b[campo] or -1
		if x ~= y then
			if menorPrimero then return x < y end
			return x > y
		end
		for _, k in ipairs({ "B", "M", "m", "total" }) do
			if a[k] ~= b[k] then return a[k] > b[k] end
		end
		return a.n < b.n
	end)
	for _, b in ipairs(v.cabReparto) do
		local si = b.campo == campo
		b.letra:SetText(b.titulo .. (si and (menorPrimero and " ↑" or " ↓") or ""))
		b.letra:SetTextColor(unpack(E.COLOR[si and "claro" or "suave"]))
	end
	for i, j in ipairs(lista) do
		local fila = v.tabla:Fila(i)
		fila.clave = j.clave
		fila.icono:Show()
		IconoClase(fila.icono, j.clase)
		fila.fondo:SetShown(i % 2 == 0)
		local function Numero(n, color) return (n > 0 and (color or "|cffececee") or SUAVE) .. n .. "|r" end
		fila.c[1]:SetText(ns.ColorClase(j.clase) .. j.n .. "|r")
		fila.c[2]:SetText(Numero(j.B, ns.ESTADOS.B.color))
		fila.c[3]:SetText(Numero(j.M, ns.ESTADOS.M.color))
		fila.c[4]:SetText(Numero(j.m, ns.ESTADOS.m.color))
		fila.c[5]:SetText(Numero(j.O))
		fila.c[6]:SetText(Numero(j.total))
		fila.c[7]:SetText(Numero(j.mes))
		fila.c[8]:SetText(TextoAsistencia(j.asist))
		fila:SetScript("OnEnter", function(self)
			local l = ns.Recibidos(self.clave)
			if #l == 0 then return end
			GameTooltip:SetOwner(self, "ANCHOR_CURSOR")
			GameTooltip:AddLine(j.n)
			for k = 1, math.min(#l, 12) do
				local o = l[k]
				GameTooltip:AddLine((LLEVO[o.e] or SUAVE .. "No consta|r") .. "  " .. (o.id and ns.Nombre(o.id) or o.nombre), 1, 1, 1)
			end
			if #l > 12 then GameTooltip:AddLine("Y " .. #l - 12 .. " más", 0.66, 0.69, 0.74) end
			GameTooltip:Show()
		end)
		fila:SetScript("OnClick", function(self)
			elegidoJugador, vista, modo = self.clave, "recibido", "jugador"
			LimpiarBusqueda()
			v.derRecibido:Ir(0)
			ns.Pintar()
		end)
	end
	v.tabla:Fin(#lista)
	v.vacio:SetText(#lista > 0 and "" or filtro ~= "" and ("Nada coincide con «" .. filtro .. "».") or "Nadie de la banda está en la wishlist.")
end

local function PintarJugador(d)
	local lista = JugadoresVisibles(d)
	local esta = false
	for _, j in ipairs(lista) do if j.clave == elegidoJugador then esta = true end end
	if not esta then
		-- De entrada, tu propia wishlist
		local yo = ns.MiClave()
		elegidoJugador = lista[1] and lista[1].clave
		for _, j in ipairs(lista) do if j.clave == yo then elegidoJugador = yo end end
	end
	for i, j in ipairs(lista) do
		local b = v.izq:Fila(i)
		b.id = nil
		b.clave = j.clave
		local clase = j.r.clase
		IconoClase(b.icono, clase)
		b.nombre:SetText(ns.ColorClase(clase) .. j.r.n .. "|r")
		b.lado:SetText("")
		local n = { B = 0, M = 0, m = 0 }
		for _, w in ipairs(j.deseos) do if not w.tiene then n[w.e] = n[w.e] + 1 end end
		b.sub:SetText(#j.deseos > 0 and TextoRecuento(n) or SUAVE .. "Sin wishlist|r")
		b.sel:SetShown(j.clave == elegidoJugador)
		b:SetScript("OnClick", function(self)
			elegidoJugador = self.clave
			ns.Pintar()
		end)
		b:SetScript("OnEnter", nil)
	end
	v.izq:Fin(#lista)

	local r = d and elegidoJugador and d.raiders[elegidoJugador]
	local deseos = elegidoJugador and ns.DeseosDe(elegidoJugador) or {}
	local recibido, llevado = ns.Recibidos(elegidoJugador)
	local _, spec = ns.BisDe(elegidoJugador)
	local bis = ns.ListaBis(spec)
	for i, t in ipairs({ "Wishlist (" .. #deseos .. ")", "Recibido (" .. #recibido .. ")", "Wowhead (" .. #bis .. ")" }) do
		v.vistas[i]:SetText(t)
		v.vistas[i]:Elegir(v.vistas[i].vista == vista)
	end
	PintarRecibido(recibido)
	PintarBis(d, bis, recibido)
	if elegidoJugador then
		local clase = r and r.clase
		IconoClase(v.icono, clase)
		v.nombre:SetText(ns.ColorClase(clase) .. ((r and r.n) or (deseos[1] and deseos[1].n) or "") .. "|r")
		v.detalle:SetText((spec and spec.nombre .. ". " or "") .. (r and r.asist and "Asistencia del mes " .. r.asist .. " %. " or "") .. TextoLlevado(llevado)
			.. (llevado.total > 0 and ". Este mes: " .. llevado.mes or "") .. ".")
	end
	for i, w in ipairs(deseos) do
		local fila = v.derJugador:Fila(i)
		local est = ns.ESTADOS[w.e]
		fila.icono:Show()
		IconoObjeto(fila.icono, w.id)
		fila.fondo:SetShown(i % 2 == 0)
		fila.c[1]:SetText(ns.Nombre(w.id) .. (w.nota and SUAVE .. " (nota)|r" or ""))
		fila.c[2]:SetText(PASTILLA[w.e] .. (w.tiene and SUAVE or est.color) .. est.texto .. "|r")
		fila.c[3]:SetText(tostring(w.p))
		local rango = ns.BisDe(elegidoJugador, w.id)
		fila.c[4]:SetText(rango and TextoRango(rango) or SUAVE .. "—|r")
		local info = d and d.objetos[w.id]
		local botin = ns.DelBotin(w.id)
		fila.c[5]:SetText(info and info.jefe ~= "" and info.jefe or botin and botin.jefe.nombre or "—")
		fila.c[6]:SetText(w.tiene and SUAVE .. "Lo tiene|r" or "")
		fila.id = w.id
		fila:SetScript("OnEnter", function(self)
			TooltipObjeto(self)
			if w.nota then
				GameTooltip:AddLine(" ")
				GameTooltip:AddLine("Nota: " .. w.nota, 1, 1, 1, true)
				GameTooltip:Show()
			end
		end)
		fila:SetScript("OnClick", function(self)
			if IsModifiedClick("CHATLINK") then
				ns.Enlazar(self.id)
				return
			end
			local info = ns.DelBotin(self.id)
			if d.mia and info then
				-- Sin la wishlist de los demás, el objeto se ve (y se cambia) en su jefe
				elegidoRaid, elegidoJefe, elegidoBotin = info.raid, info.jefe, self.id
				modo = "jefe"
			elseif not d.mia then
				elegidoObjeto = self.id
				listaBotin, jefeBotin = nil, nil
				modo = "objeto"
			end
			ns.Pintar()
		end)
	end
	v.derJugador:Fin(#deseos)
	v.vacio:SetText(d and #lista == 0 and ("Nada coincide con «" .. filtro .. "».")
		or vista == "recibido" and #recibido == 0 and "Todavía no se ha llevado nada."
		or vista == "wowhead" and #bis == 0 and (spec and "La guía de Wowhead de " .. spec.nombre .. " aún no valora el botín de raid." or "En la web no consta su especialización: sin ella no se sabe qué le recomienda Wowhead.")
		or vista == "wishlist" and #deseos == 0 and "No tiene nada en la wishlist." or "")
	v.pie:SetWidth(630)
	v.pie:SetText(vista == "wowhead" and "Guía de Wowhead del " .. ns.BIS_FECHA .. ", no lo que marca el jugador. 2.ª opción: «Great»; 3.ª: «Good».\nClic en un objeto: verlo en su jefe."
		or vista == "recibido" and "Todo lo que se ha llevado, según el historial de botín de la web. Mayús + clic: enlazarlo en el chat."
		or "Clic en un objeto: " .. (d and d.mia and "cambiarlo" or "quién más lo pide") .. ". Mayús + clic: enlazarlo en el chat.")
	v.anunciar:Hide()
	v.todo:Hide()
end

local function Hace(stamp)
	if not stamp then return "nunca" end
	local s = time() - stamp
	if s < 90 then return "hace un momento" end
	if s < 3600 then return ("hace %d min"):format(math.floor(s / 60)) end
	if s < 86400 then return ("hace %d h"):format(math.floor(s / 3600)) end
	return date("el %d/%m a las %H:%M", stamp)
end

local function TextoSync(d, motivo)
	local l = {}
	local char = ns.Personaje and ns.Personaje()
	l[#l + 1] = ns.ACENTO .. "Tus personajes en la web|r"
	if char and char.capturado then
		l[#l + 1] = ("%s: datos capturados %s."):format(char.nombre or "?", Hace(char.capturado))
		l[#l + 1] = not ns.Op("banco") and "Banco: apagado en Ajustes." or char.bancoFecha and ("Banco: copia de %s (se actualiza al abrir el banco)."):format(Hace(char.bancoFecha))
			or "Banco: sin leer todavía. Abre el banco una vez con este personaje."
	else
		l[#l + 1] = "Este personaje todavía no está capturado: espera unos segundos."
	end
	if not ns.SoyEmisor() then l[#l + 1] = "El juego solo guarda al hacer |cffffd08a/reload|r o al salir; entonces el programa DotFSync lo sube a darknessofthefallen.com › Mi perfil › Inventario." end
	l[#l + 1] = " "
	l[#l + 1] = ns.ACENTO .. "Wishlist de la hermandad|r"
	if d then
		local n = 0
		for _ in pairs(d.porJugador) do n = n + 1 end
		l[#l + 1] = ("%d deseos de %d jugadores. Datos de la web del %s; %s %s."):format(d.nDeseos, n, d.fecha or "?", DotFSyncWishlist and "el programa la bajó" or "te la pasó otro addon", Hace(d.bajada))
		if DotFSyncWishlist then l[#l + 1] = "El programa la vuelve a bajar cada 15 minutos; el juego la lee al hacer /reload." end
	elseif motivo == "sin archivo" then
		l[#l + 1] = "No hay wishlist en el addon todavía. Genera tu clave en la web (Mi perfil › Inventario), pégala en el programa DotFSync con «Clave…» y haz /reload."
		l[#l + 1] = "Verás la tuya; la de todos, solo los rangos que la ven en la web (oficiales de botín, líderes de raid y más)."
	else
		l[#l + 1] = "|cffff8a8a" .. (motivo or "La wishlist no se pudo leer.") .. "|r"
	end
	local pendientes = ns.MarcasPendientes()
	if pendientes > 0 then
		l[#l + 1] = ("|cffffd08a%d %s sin subir:|r %s"):format(pendientes, pendientes == 1 and "marca tuya" or "marcas tuyas", ns.ComoSubir())
	end
	local compartir = ns.TextoCompartir(Hace)
	if #compartir > 0 then
		l[#l + 1] = " "
		l[#l + 1] = ns.ACENTO .. "Entre addons|r"
		for _, x in ipairs(compartir) do l[#l + 1] = x end
	end
	l[#l + 1] = " "
	l[#l + 1] = ns.ACENTO .. "Atajos|r"
	l[#l + 1] = "/dotf: abrir esta ventana.  Alt + clic en un objeto: quién lo pide.  /dotf ajustes: qué hace el addon y qué no."
	l[#l + 1] = "/dotfsync: resumen de la captura en el chat.  /dotf minimapa: enseñar u ocultar el botón del minimapa."
	return table.concat(l, "\n")
end

function ns.Pintar()
	if not v or not v:IsShown() then return end
	soloBanda = ns.Op("soloBanda")
	v.chk:SetChecked(soloBanda)
	local d, motivo = ns.Datos()
	-- El botín y tus marcas se ven siempre; quién pide cada cosa, solo con la wishlist entera
	local completo = d ~= nil and not d.mia
	if ((modo == "objeto" or modo == "reparto") and not completo) or (modo == "jugador" and not d) then modo = "jefe" end
	for _, b in ipairs(v.pestanas) do
		b:Elegir(b.clave == modo)
		b:SetEnabled(b.clave == "sync" or b.clave == "ajustes" or b.clave == "jefe" or completo or (b.clave == "jugador" and d ~= nil))
	end
	local enSync = modo == "sync"
	local enAjustes = modo == "ajustes"
	local enObjeto = modo == "objeto"
	local enJefe = modo == "jefe"
	local enReparto = modo == "reparto"
	local enJugador = modo == "jugador"
	v.titulo:SetText(enSync and "Qué se sube y qué se baja" or enAjustes and "Qué hace el addon y qué no"
		or enObjeto and listaBotin and ("Reparto" .. (jefeBotin and (" de " .. jefeBotin) or "")) or enJefe and "Botín por jefe" or enReparto and "Qué se ha llevado cada uno" or "Wishlist")
	v.fecha:SetText(d and ("Wishlist de la web del " .. (d.fecha or "?")) or "|cffffd08aSin wishlist: mira Sincronización|r")
	for _, x in ipairs({ v.buscar, v.vacio }) do x:SetShown(not enSync and not enAjustes) end
	for _, x in ipairs({ v.izq.sf, v.icono, v.nombre, v.detalle }) do x:SetShown(not enSync and not enAjustes and not enReparto) end
	v.nombre:SetWidth(enJugador and 296 or 416)
	v.detalle:SetWidth(enJugador and 590 or 416)
	local otros = ns.Op("wowheadOtros")
	if not otros and vista == "wowhead" then vista = "wishlist" end
	local pregunta = enJefe and ns.PreguntarSpec()
	v.pregunta:SetShown(pregunta)
	v.derJefe.sf:SetPoint("TOPLEFT", X0, pregunta and -198 or -152)
	v.chk:SetShown(enObjeto or enReparto or (enJefe and completo))
	v.chk:SetPoint("TOPRIGHT", -12, enReparto and -102 or -108)
	v.buscar:SetPoint("TOPLEFT", 12, enJefe and -130 or -96)
	v.izq.sf:SetPoint("TOPLEFT", 12, enJefe and -166 or -132)
	v.barra:SetShown(enObjeto or enJugador)
	Mostrar(v.raids, enJefe)
	v.derJefe.sf:SetShown(enJefe)
	v.editor:SetShown(enJefe)
	v.derObjeto.sf:SetShown(enObjeto)
	v.derJugador.sf:SetShown(enJugador and vista == "wishlist")
	v.derRecibido.sf:SetShown(enJugador and vista == "recibido")
	v.derBis.sf:SetShown(enJugador and vista == "wowhead")
	Mostrar(v.vistas, enJugador)
	v.vistas[3]:SetShown(enJugador and otros)
	v.tabla.sf:SetShown(enReparto)
	v.ayudaReparto:SetShown(enReparto)
	Mostrar(v.cabReparto, enReparto)
	Mostrar(v.cabObjeto, enObjeto)
	v.cabObjeto[4]:SetShown(enObjeto and otros)
	Mostrar(v.cabJugador, enJugador and vista == "wishlist")
	v.cabJugador[4]:SetShown(enJugador and vista == "wishlist" and otros)
	Mostrar(v.cabRecibido, enJugador and vista == "recibido")
	Mostrar(v.cabBis, enJugador and vista == "wowhead")
	v.sync:SetShown(enSync)
	v.ajustes:SetShown(enAjustes)
	v.icono:SetTexCoord(0, 1, 0, 1)
	v.icono:SetTexture(nil)
	v.nombre:SetText("")
	v.detalle:SetText("")
	v.anunciar:SetShown(enObjeto)
	-- Si algo falla al pintar, se dice en la ventana: una captura basta para saber qué es
	local ok, fallo = pcall(function()
		if enSync then
			v.sync:SetText(TextoSync(d, motivo))
		elseif enAjustes then
			ns.PintarAjustes(v.ajustes)
		elseif enJefe then
			PintarJefe(d)
		elseif enObjeto then
			PintarObjeto(d)
		elseif enReparto then
			PintarReparto()
		else
			PintarJugador(d)
		end
	end)
	if not ok then
		v.derJefe:Fin(0)
		v.editor:Hide()
		v.vacio:Show()
		v.vacio:SetText("|cffff8a8aEl addon ha fallado (" .. ns.VERSION .. "). Manda una captura de esto a Tryt:|r\n" .. tostring(fallo))
		geterrorhandler()(fallo)
	end
end

-- ---------------------------------------------------------------------------------------
-- Abrir
-- ---------------------------------------------------------------------------------------
-- ids: lo que ha caído (nil = todo lo pedido); jefe: para el título; id: el elegido
function ns.Abrir(ids, jefe, id)
	v = v or Crear()
	listaBotin, jefeBotin = ids, jefe
	if ids or id then modo = "objeto" end
	if ids then elegidoObjeto = id or ids[1] elseif id then elegidoObjeto = id end
	if ids then LimpiarBusqueda() end
	v:Show()
	ns.Pintar()
end

function ns.AbrirAjustes()
	modo = "ajustes"
	ns.Abrir()
end

function ns.Alternar()
	if v and v:IsShown() then v:Hide() else ns.Abrir() end
end

function ns.Anunciar()
	if not elegidoObjeto then return end
	local _, partes = TextoAnuncio(elegidoObjeto)
	if #partes == 0 then return end
	local _, enlace = ns.InfoObjeto(elegidoObjeto)
	local d = ns.Datos()
	local nombre = enlace or (d and d.objetos[elegidoObjeto] and d.objetos[elegidoObjeto].nombre) or ("objeto " .. elegidoObjeto)
	-- El chat admite 255 caracteres por mensaje: si no cabe, sigue en otro
	local canal = IsInRaid() and "RAID" or "PARTY"
	local linea = nombre .. " · wishlist: "
	for i, parte in ipairs(partes) do
		if i > 1 and #linea + #parte > 245 then
			ns.Decir(linea, canal)
			linea = parte
		else
			linea = linea .. (i > 1 and " · " or "") .. parte
		end
	end
	ns.Decir(linea, canal)
	anunciado = elegidoObjeto
	C_Timer.After(5, function() anunciado = nil ns.Pintar() end)
	ns.Pintar()
end

-- ---------------------------------------------------------------------------------------
-- Al despojar: los objetos que alguien pide; y Alt + clic en un objeto
-- ---------------------------------------------------------------------------------------
local f = CreateFrame("Frame")
f:SetScript("OnEvent", function(_, evento, ...)
	if evento == "PLAYER_LOGOUT" then
		-- También salta con /reload, antes de guardar: la nota a medio escribir no se pierde
		if v then v.editor.GuardarNota() end
		return
	end
	if evento == "ENCOUNTER_END" then
		-- Jefe muerto: se abre con su botín (si está apagado en Ajustes, sale al abrirla a mano)
		local enc, _, _, _, matado = ...
		local sitio = (matado == 1 or matado == true) and ns.DelEncuentro(enc)
		if sitio then
			elegidoRaid, elegidoJefe, elegidoBotin = sitio.raid, sitio.jefe, nil
			if not ns.Op("abrirJefe") or ns.Op("raid_" .. sitio.raid.id) == false then return ns.Pintar() end
			modo = "jefe"
			LimpiarBusqueda()
			if v then v.derJefe:Ir(0) end
			ns.Abrir()
		end
		return
	end
	if evento == "GET_ITEM_INFO_RECEIVED" then
		if v and v:IsShown() and modo ~= "sync" and modo ~= "ajustes" then
			-- Muchos objetos llegan a la vez: se repinta una sola vez
			if not f.pendiente then
				f.pendiente = true
				C_Timer.After(0.2, function() f.pendiente = false ns.Pintar() end)
			end
		end
		return
	end
	if evento == "GROUP_ROSTER_UPDATE" then
		if v and v:IsShown() then ns.Pintar() end
		return
	end
	local d = ns.Datos()
	if not ns.Op("abrirBotin") or not d or d.mia or not (IsInRaid() or IsInGroup()) then return end
	local ids, vistos = {}, {}
	for i = 1, GetNumLootItems() do
		local id = ns.IdDe(GetLootSlotLink(i))
		if id and not vistos[id] and d.deseos[id] then
			vistos[id] = true
			ids[#ids + 1] = id
		end
	end
	if #ids == 0 then return end
	local objetivo = UnitExists("target") and UnitIsDead("target") and UnitName("target") or nil
	ns.Abrir(ids, objetivo)
end)
f:RegisterEvent("LOOT_OPENED")
f:RegisterEvent("PLAYER_LOGOUT")
pcall(f.RegisterEvent, f, "ENCOUNTER_END")
f:RegisterEvent("GET_ITEM_INFO_RECEIVED")
f:RegisterEvent("GROUP_ROSTER_UPDATE")

if HandleModifiedItemClick then
	hooksecurefunc("HandleModifiedItemClick", function(enlace)
		if not ns.Op("altClic") or not IsAltKeyDown() or IsShiftKeyDown() or IsControlKeyDown() then return end
		local id = ns.IdDe(enlace)
		local d = ns.Datos()
		if id and d and not d.mia and d.deseos[id] then ns.Abrir({ id }, nil, id) end
	end)
end
