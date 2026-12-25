-- DotFSync · la ventana. «Botín», en tres columnas: raids y jefes, sus objetos, y quién pide el elegido con tu marca.
-- Además, la wishlist de cada jugador, la tabla de reparto, la sincronización y los ajustes. Se abre con el botón del minimapa,
-- desde la bolsa de addons, con /dotf, al matar o despojar a un jefe o con Alt + clic en un objeto.
-- El aspecto (colores, letra, botones, listas) está en Estilo.lua.
local _, ns = ...
local E = ns.E
local SUAVE = E.SUAVE

local ANCHO, ALTO, IZQ = 1080, 650, 280
local X0 = 12 + IZQ + 16 -- donde empieza la derecha
local X2, X3 = 215, 555 -- «Botín»: donde empiezan la segunda y la tercera columna
local FILA_IZQ, FILA_DER, FILA_NAV, FILA_BOTIN = 44, 34, 33, 46
local v -- la ventana
local modo = "botin" -- botin | jugador | reparto | sync | ajustes
local elegidoJugador
local vista = "wishlist" -- «Por jugador»: wishlist | recibido | wowhead
local ordenReparto, ordenAlReves = "B", false -- columna que ordena la tabla «Reparto»
local elegidaMano -- P o S en un arma que se marca por manos; nil en lo demás
local elegidoRaid, elegidoJefe, elegidoBotin -- pestaña «Botín»: raid, jefe e id del objeto
local raidAbierta -- la desplegada
local editando = false -- «Cambiar» pulsado en tu marca
local llevar = false -- el siguiente Pintar lleva la lista hasta el objeto elegido
local IrA, TextoAnuncio
local listaBotin -- ids que han caído (nil = todo el botín)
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

local function TextoRecuento(n)
	local p = {}
	if n.B > 0 then p[#p + 1] = "|cffffb54a" .. n.B .. " BiS|r" end
	if n.M > 0 then p[#p + 1] = "|cffb7a6ff" .. n.M .. " mayor|r" end
	if n.m > 0 then p[#p + 1] = "|cff7fc0ff" .. n.m .. " menor|r" end
	return #p > 0 and table.concat(p, "   ") or SUAVE .. "Todos lo tienen ya|r"
end
local function Coincide(texto)
	return filtro == "" or ns.Plano(texto):find(filtro, 1, true) ~= nil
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

-- Pestaña «Botín», columna 1: una raid (se despliega) o uno de sus jefes
local function FilaNav(cont)
	local b = CreateFrame("Button", nil, cont)
	local panel = E.Fondo(b, "panel")
	local fondo = E.Fondo(b, "alto", 1)
	local raya = b:CreateTexture(nil, "BORDER")
	raya:SetColorTexture(unpack(E.COLOR.rojo))
	raya:SetPoint("TOPLEFT")
	raya:SetPoint("BOTTOMLEFT")
	raya:SetWidth(3)
	b.sel = { SetShown = function(_, si) fondo:SetShown(si) raya:SetShown(si) end }
	E.Luz(b)
	b.icono = b:CreateTexture(nil, "ARTWORK")
	b.icono:SetSize(26, 26)
	b.icono:SetPoint("LEFT", 12, 0)
	b.titulo = Texto(b, 13, "plata", true) -- la raid
	b.titulo:SetPoint("LEFT", 12, 0)
	b.signo = Texto(b, 14, "suave")
	b.signo:SetPoint("RIGHT", -12, 0)
	b.jefe = Texto(b, 12, "texto") -- o el jefe
	b.jefe:SetPoint("LEFT", 47, 0)
	b.jefe:SetPoint("RIGHT", -6, 0)
	function b:EsRaid(si)
		panel:SetShown(si)
		self.titulo:SetShown(si)
		self.signo:SetShown(si)
		self.icono:SetShown(not si)
		self.jefe:SetShown(not si)
	end
	return b
end

-- Columna 2: un objeto y cuántos lo piden; o un rótulo («Nadie los pide»)
local ANCHO_CUENTA = 72
local function FilaBotin(cont)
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
	b.nombre:SetPoint("TOPLEFT", 52, -6)
	b.nombre:SetPoint("TOPRIGHT", -ANCHO_CUENTA, -6)
	b.tipo = Texto(b, 11, "suave")
	b.tipo:SetPoint("BOTTOMLEFT", 52, 7)
	b.tipo:SetPoint("BOTTOMRIGHT", -ANCHO_CUENTA, 7)
	b.arriba = Texto(b, 12, "suave", false, nil, "RIGHT")
	b.arriba:SetPoint("TOPRIGHT", -10, -7)
	b.abajo = Texto(b, 12, "suave", false, nil, "RIGHT")
	b.abajo:SetPoint("BOTTOMRIGHT", -10, 7)
	b.solo = Texto(b, 12, "suave", false, nil, "RIGHT") -- si solo hay una de las dos, centrada
	b.solo:SetPoint("RIGHT", -10, 0)
	b.rotulo = Texto(b, 11, "suave")
	b.rotulo:SetPoint("BOTTOMLEFT", 12, 5)
	-- Lo que dice a la derecha: una línea o dos
	function b:Lado(uno, dos)
		self.arriba:SetText(uno and dos and uno or "")
		self.abajo:SetText(uno and dos or "")
		self.solo:SetText(not (uno and dos) and (uno or dos) or "")
	end
	b:SetScript("OnLeave", function() GameTooltip:Hide() end)
	return b
end

-- Columna 3: quién lo pide. Una fila es una persona (con su nota debajo), un grupo («BiS · 3») o un texto.
-- Columnas de la persona: { título, x, ancho }; los números, a la derecha.
local COL_PIDE = { { "", 16, 194 }, { "Prioridad", 214, 56 }, { "Wowhead", 274, 92 }, { "Asistencia", 370, 62 }, { "Este mes", 438, 54 } }
local function FilaPide(cont)
	local f = CreateFrame("Button", nil, cont)
	f.fondo = E.Fondo(f, "panel")
	E.Luz(f)
	f.yo = f:CreateTexture(nil, "BORDER") -- mi personaje
	f.yo:SetColorTexture(unpack(E.COLOR.plata))
	f.yo:SetPoint("TOPLEFT")
	f.yo:SetPoint("BOTTOMLEFT")
	f.yo:SetWidth(3)
	f.c = {}
	for k, c in ipairs(COL_PIDE) do
		f.c[k] = Texto(f, k == 1 and 13 or 12, "texto", k == 1, c[3], k > 1 and "RIGHT" or nil)
		f.c[k]:SetPoint("TOPLEFT", c[2], k == 1 and -5 or -6)
	end
	f.grupo = Texto(f, 13, "suave", true)
	f.grupo:SetPoint("BOTTOMLEFT", 16, 5)
	f.nota = Texto(f, 12, "suave", false, 476)
	f.nota:SetWordWrap(true)
	f.nota:SetMaxLines(4)
	f.nota:SetPoint("TOPLEFT", 16, -23)
	f:SetScript("OnLeave", function() GameTooltip:Hide() end)
	return f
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
local COL_JUGADOR = { { "Objeto", 258 }, { "Pide", 92 }, { "Prioridad", 50 }, { "Wowhead", 64 }, { "Jefe", 150 }, { "", 50 } }
-- La vista «Wowhead» de un jugador: lo que recomienda su guía y si lo pide
local COL_BIS = { { "Objeto", 270 }, { "Wowhead", 64 }, { "Hueco", 88 }, { "Jefe", 156 }, { "Su wishlist", 88 } }

local COL_RECIBIDO = { { "Objeto", 300 }, { "Se lo llevó como", 118 }, { "Jefe", 170 }, { "Fecha", 76 } }
-- La tabla de toda la raid: { título, ancho, campo por el que ordena }
local COL_REPARTO = { { "Jugador", 290, "n" }, { "BiS", 70, "B" }, { "Mejora mayor", 104, "M" }, { "Mejora menor", 104, "m" },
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
-- Tu marca en el objeto elegido, con las reglas de la web. En una línea hasta que se pulsa «Cambiar».
local ALTO_CORTO, ALTO_EDITOR, ALTO_MANOS = 52, 130, 32
local PRIORIDAD = 3 -- la de una mejora recién marcada, como en la web
local function CrearEditor(f)
	local e = CreateFrame("Frame", nil, f)
	e:SetPoint("BOTTOMLEFT", X3, 1)
	e:SetPoint("BOTTOMRIGHT", -1, 1)
	e:SetHeight(ALTO_CORTO)
	E.Fondo(e, "panel")
	local raya = e:CreateTexture(nil, "ARTWORK")
	raya:SetColorTexture(unpack(E.COLOR.linea))
	raya:SetPoint("TOPLEFT")
	raya:SetPoint("TOPRIGHT")
	raya:SetHeight(1)
	-- Una línea: qué has marcado y, debajo, si está en la web y qué dice Wowhead
	local r = CreateFrame("Frame", nil, e)
	r:SetAllPoints()
	r.marca = Texto(r, 13, "texto", false, 400)
	r.marca:SetPoint("TOPLEFT", 16, -9)
	r.estado = Texto(r, 11, "suave", false, 400)
	r.estado:SetPoint("BOTTOMLEFT", 16, 9)
	e.cambiar = E.Boton(r, "Cambiar", 84, 28)
	e.cambiar:SetPoint("RIGHT", -12, 0)
	e.cambiar:SetScript("OnClick", function()
		editando = true
		ns.Pintar()
	end)
	e.resumen = r
	-- Abierto: lo de abajo no se mueve; con las manos, el editor crece por arriba
	local c = CreateFrame("Frame", nil, e)
	c:SetPoint("BOTTOMLEFT")
	c:SetPoint("BOTTOMRIGHT")
	c:SetHeight(ALTO_EDITOR)
	e.abierto = c
	e.titulo = Texto(e, 12, "suave", false, 400)
	e.titulo:SetPoint("TOPLEFT", 16, -11)
	e.listo = E.Boton(e, "Listo", 70, 24)
	e.listo:SetPoint("TOPRIGHT", -12, -6)
	e.listo:SetScript("OnClick", function()
		e.GuardarNota()
		editando = false
		ns.Pintar()
	end)
	e.estado = Texto(c, 11, "texto", false, 500)
	e.estado:SetWordWrap(true)
	e.estado:SetMaxLines(2)
	e.estado:SetPoint("TOPLEFT", 16, -95)
	local function Boton(texto, x, ancho, alPulsar)
		local b = E.Boton(c, texto, ancho, 26)
		b:SetPoint("TOPLEFT", x, -35)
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
		B = Boton("BiS", 16, 48, function() ns.Marcar(elegidoBotin, elegidaMano, "B") end),
		M = Boton("Mejora mayor", 63, 98, Mejora("M")),
		m = Boton("Mejora menor", 160, 98, Mejora("m")),
	}
	-- La elegida, con el color de su marca en toda la ventana
	e.marcas.B.color, e.marcas.M.color, e.marcas.m.color = { 1, 0.71, 0.29, 1 }, { 0.718, 0.651, 1, 1 }, { 0.498, 0.753, 1, 1 }
	-- Un patrón no es BiS ni mejora: se necesita o no. En la web queda como Mejora mayor, P1.
	e.necesito = Boton("Lo necesito", 16, 110, function() ns.Marcar(elegidoBotin, elegidaMano, "M", 1) end)
	e.prioTxt = Texto(c, 12, "suave")
	e.prioTxt:SetPoint("TOPLEFT", 268, -41)
	e.prios = {}
	for p = 1, 5 do
		e.prios[p] = Boton(tostring(p), 326 + (p - 1) * 24, 25, function(w) ns.Marcar(elegidoBotin, elegidaMano, w.e, p) end)
	end
	e.quitar = Boton("Quitar", 457, 56, function() ns.Marcar(elegidoBotin, elegidaMano, "X") end)

	-- Las armas de una mano se marcan mano por mano
	e.manos = {}
	for i, mano in ipairs({ "P", "S" }) do
		local b = E.Boton(e, "", 245, 26)
		b:SetPoint("TOPLEFT", 16 + (i - 1) * 251, -35)
		b:SetScript("OnClick", function()
			e.GuardarNota()
			elegidaMano = mano
			ns.Pintar()
		end)
		e.manos[mano] = b
	end

	-- La nota para los oficiales: se guarda sola con Intro, Esc, al elegir otro objeto o al cerrar
	local n = E.Buscador(c, 496, "", function() end)
	n:SetHeight(24)
	n:SetMaxLetters(200)
	n:SetPoint("TOPLEFT", 16, -66)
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

-- La pestaña «Botín»: raids y jefes, los objetos y quién pide el elegido
local function CrearBotin(f)
	local b = CreateFrame("Frame", nil, f)
	b:SetPoint("TOPLEFT", 0, -86)
	b:SetPoint("BOTTOMRIGHT")
	for _, x in ipairs({ X2 - 1, X3 - 1 }) do
		local t = b:CreateTexture(nil, "ARTWORK")
		t:SetColorTexture(unpack(E.COLOR.linea))
		t:SetPoint("TOPLEFT", x, 0)
		t:SetPoint("BOTTOMLEFT", x, 1)
		t:SetWidth(1)
	end
	b.nav = E.Lista(b, FILA_NAV, FilaNav)
	b.nav.margen = 0 -- casi nunca hay que bajarla: las filas llegan al borde
	b.nav.sf:SetPoint("TOPLEFT", 1, 0)
	b.nav.sf:SetPoint("BOTTOMRIGHT", b, "BOTTOMLEFT", X2 - 1, 1)

	-- Encima de los objetos, si ha caído botín: de quién, y la vuelta a la lista entera
	b.caido = Texto(b, 12, "plata", true, 216)
	b.caido:SetPoint("TOPLEFT", X2 + 12, -51)
	b.todo = E.Boton(b, "Ver todo", 82, 24)
	b.todo:SetPoint("TOPLEFT", X3 - 95, -45)
	b.todo:SetScript("OnClick", function()
		listaBotin, jefeBotin = nil, nil
		IrA(elegidoRaid, elegidoJefe, elegidoBotin)
		ns.Pintar()
	end)
	b.objetos = E.Lista(b, FILA_BOTIN, FilaBotin)

	-- El objeto elegido
	b.icono = b:CreateTexture(nil, "ARTWORK")
	b.icono:SetSize(44, 44)
	b.icono:SetPoint("TOPLEFT", X3 + 16, -13)
	b.nombre = Texto(b, 16, "texto", true)
	b.nombre:SetPoint("TOPLEFT", X3 + 72, -16)
	b.detalle = Texto(b, 12, "suave")
	b.detalle:SetPoint("TOPLEFT", X3 + 72, -39)
	local zona = CreateFrame("Button", nil, b)
	zona:SetPoint("TOPLEFT", b.icono)
	zona:SetPoint("BOTTOMRIGHT", b.icono)
	zona:SetScript("OnEnter", function(self)
		self.id = elegidoBotin
		TooltipObjeto(self)
	end)
	zona:SetScript("OnLeave", function() GameTooltip:Hide() end)
	zona:SetScript("OnClick", function() if elegidoBotin and IsModifiedClick("CHATLINK") then ns.Enlazar(elegidoBotin) end end)
	b.anunciar = E.Boton(b, "Anunciar en la banda", 148, 28, "principal")
	b.anunciar:SetPoint("TOPRIGHT", -13, -21)
	b.anunciar:SetScript("OnClick", function() ns.Anunciar() end)
	-- Lo que saldrá en el chat se lee antes de mandarlo
	b.anunciar:SetScript("OnEnter", function(self)
		GameTooltip:SetOwner(self, "ANCHOR_BOTTOMRIGHT")
		GameTooltip:AddLine("Se enviará al chat:")
		GameTooltip:AddLine((TextoAnuncio(elegidoBotin)), 1, 1, 1, true)
		GameTooltip:Show()
	end)
	b.anunciar:SetScript("OnLeave", function() GameTooltip:Hide() end)
	E.Raya(b, X3, -70, ANCHO - X3 - 1)
	b.cab = {}
	for k, c in ipairs(COL_PIDE) do
		local t = Texto(b, 11, "suave", false, c[3], k > 1 and "RIGHT" or nil)
		t:SetPoint("TOPLEFT", X3 + c[2], -78)
		t:SetText(c[1])
		b.cab[k] = t
	end
	b.piden = E.Lista(b, 26, FilaPide)
	b.aviso = Texto(b, 13, "suave", false, 470)
	b.aviso:SetWordWrap(true)
	b.aviso:SetSpacing(4)

	-- La primera vez: con qué especialización se mira el BiS de Wowhead
	local p = CreateFrame("Frame", nil, b)
	p:SetPoint("TOPLEFT", X3 + 12, -78)
	p:SetPoint("TOPRIGHT", -13, -78)
	p:SetHeight(64)
	E.Fondo(p, "panel")
	E.Marco(p, "borde")
	local pt = Texto(p, 12, "texto")
	pt:SetPoint("TOPLEFT", 12, -9)
	pt:SetText("Tu especialización, para el BiS de Wowhead:")
	local _, miClase = UnitClass("player")
	local function Elegir(id)
		return function()
			ns.ElegirSpec(id)
			ns.Pintar()
		end
	end
	for i, s in ipairs(ns.Specs(miClase)) do
		local t = E.Boton(p, s.nombre, 94, 24)
		t:SetPoint("BOTTOMLEFT", 12 + (i - 1) * 97, 9)
		t:SetScript("OnClick", Elegir(s.id))
	end
	local no = E.Boton(p, "Ahora no", 74, 24)
	no:SetPoint("BOTTOMRIGHT", -9, 9)
	no:SetScript("OnClick", Elegir("no"))
	b.pregunta = p
	return b
end

local function Crear()
	local f = CreateFrame("Frame", "DotFSyncVentana", UIParent)
	f:SetSize(ANCHO, ALTO)
	f:SetScale(ns.EscalaQueCabe())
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
	for i, p in ipairs({ { "Botín", "botin" }, { "Jugadores", "jugador" }, { "Reparto", "reparto" }, { "Sincronización", "sync" }, { "Ajustes", "ajustes" } }) do
		local b = E.Pestana(f, p[1])
		b:SetPoint("TOPLEFT", x, -50)
		b.clave = p[2]
		b:SetScript("OnClick", function(self)
			if modo ~= self.clave then LimpiarBusqueda() end
			modo = self.clave
			ns.Pintar()
		end)
		x = x + b:GetWidth()
		f.pestanas[i] = b
	end

	-- Izquierda
	f.buscar = E.Buscador(f, IZQ, "Buscar", function(texto)
		filtro = ns.Plano(texto):gsub("^%s+", ""):gsub("%s+$", "")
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
	f.chk = E.Casilla(f, "Solo los de la banda")
	f.chk:SetScript("OnClick", function(self)
		ns.Poner("soloBanda", not self:GetChecked())
		ns.Pintar()
	end)

	-- Derecha: tablas
	f.cabJugador = Cabeceras(f, COL_JUGADOR, true)
	f.derJugador = E.Lista(f, FILA_DER, FilaDer(COL_JUGADOR, true))
	f.cabRecibido = Cabeceras(f, COL_RECIBIDO, true)
	f.derRecibido = E.Lista(f, FILA_DER, FilaDer(COL_RECIBIDO, true))
	f.cabBis = Cabeceras(f, COL_BIS, true)
	f.derBis = E.Lista(f, FILA_DER, FilaDer(COL_BIS, true))
	for _, l in ipairs({ f.derJugador, f.derRecibido, f.derBis }) do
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
	f.bot = CrearBotin(f)
	f.editor = CrearEditor(f.bot)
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
-- ---------------------------------------------------------------------------------------
-- La pestaña «Botín»
-- ---------------------------------------------------------------------------------------
local function ObjetoCoincide(o) return Coincide(o[2]) or Coincide((ns.InfoObjeto(o[1]))) end

-- Lo pedido que no suelta ningún jefe del catálogo va aparte, al final de las raids
local OTROS = { id = "otros", corto = "Otros objetos", jefes = { { nombre = "Otros objetos", objetos = {} } } }
local function Raids(d, completo)
	local l, otros = {}, {}
	for _, raid in ipairs(ns.BOTIN) do l[#l + 1] = raid end
	for id in pairs(completo and d.deseos or {}) do
		local info = d.objetos[id]
		if not ns.DelBotin(id) then otros[#otros + 1] = { id, info and info.nombre or ("Objeto " .. id), 4, info and info.jefe or "" } end
	end
	table.sort(otros, function(a, b) return a[1] < b[1] end)
	OTROS.jefes[1].objetos = otros
	if #otros > 0 then l[#l + 1] = OTROS end
	return l
end

-- Elige un sitio del botín; el siguiente Pintar lleva las listas hasta él
function IrA(raid, jefe, id)
	if v then v.editor.GuardarNota() end
	elegidoRaid, elegidoJefe, elegidoBotin, raidAbierta = raid, jefe, id, raid
	editando, llevar = false, true
end
local function IrAObjeto(id)
	local info = ns.DelBotin(id)
	listaBotin, jefeBotin, modo = nil, nil, "botin"
	LimpiarBusqueda()
	if info then IrA(info.raid, info.jefe, id) else IrA(OTROS, OTROS.jefes[1], id) end
end

-- Quién lo pide de los que se enseñan (con «Solo los de la banda», solo ellos)
local function Piden(id)
	local l, tienen = {}, {}
	for _, c in ipairs(ns.Candidatos(id)) do
		if c.tiene then tienen[#tienen + 1] = c elseif c.dentro or not soloBanda then l[#l + 1] = c end
	end
	return l, tienen
end

-- A quién se nombra: los de la banda que lo piden y no lo tienen
function TextoAnuncio(id)
	local partes = {}
	for _, e in ipairs({ "B", "M", "m" }) do
		local nombres = {}
		for _, c in ipairs(ns.Candidatos(id)) do
			if c.e == e and c.dentro and not c.tiene then nombres[#nombres + 1] = c.n end
		end
		if #nombres > 0 then partes[#partes + 1] = { titulo = ns.ESTADOS[e].texto .. ": ", nombres = nombres } end
	end
	local textos = {}
	for i, p in ipairs(partes) do textos[i] = p.titulo .. table.concat(p.nombres, ", ") end
	return table.concat(textos, " · "), partes
end

local function PintarEditor(completo)
	local e = v.editor
	local id = elegidoBotin
	local nombre = ns.Identidad()
	local n = e.nota
	local porMano = id and ns.PorMano(id)
	if n.id ~= id then elegidaMano = porMano and ((ns.MiDeseo(id) or {}).mano or "P") or nil end
	if n.id ~= id or n.mano ~= elegidaMano then
		e.GuardarNota()
		n:ClearFocus() -- antes de cambiar de dueño: al soltar el cursor también se guarda
		n.id, n.mano, n.cargada = id, elegidaMano, nil
	end
	e:SetShown(id ~= nil)
	if not id then return end
	local abierto = editando or not completo -- sin los nombres de los demás, sobra sitio
	e:SetHeight(abierto and ALTO_EDITOR + (porMano and ALTO_MANOS or 0) or ALTO_CORTO)
	e.resumen:SetShown(not abierto)
	e.abierto:SetShown(abierto)
	e.titulo:SetShown(abierto)
	e.listo:SetShown(abierto and completo)
	for mano, b in pairs(e.manos) do
		b:SetShown(abierto and porMano)
		if porMano then
			local suya = ns.MiDeseo(id, mano)
			b:SetText((mano == "P" and "Principal: " or "Secundaria: ")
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
	n.pista:SetText(w.e and "Nota para los oficiales: por qué lo necesitas…" or "Marca el objeto para poder dejar una nota a los oficiales")
	-- Mientras se escribe no se toca el texto
	if n.cargada ~= nota and (n.cargada == nil or not n:HasFocus()) then
		n.cargada = nota
		n:SetText(nota)
		n:SetCursorPosition(0)
	end
	e.titulo:SetText("Tu marca, para " .. (nombre or "?"))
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
	-- La línea de cuando está cerrado
	local g = ns.MiDeseo(id) or {}
	e.resumen.marca:SetText(SUAVE .. "Tu marca:|r " .. (g.e and TextoMarca(g, oficio) .. (g.dos and " ×2" or "") or "sin marcar"))
	e.resumen.estado:SetText((texto:gsub("^No lo tienes marcado%.%s*", "")))
	e.cambiar:SetText(g.e and "Cambiar" or "Marcar")
end

-- Columna 1
local function PintarNav(raids)
	local i = 0
	for _, raid in ipairs(raids) do
		i = i + 1
		local abierta = raid == raidAbierta
		local b = v.bot.nav:Fila(i)
		b.raid, b.jefeId = raid, nil
		b:EsRaid(true)
		b.sel:SetShown(false)
		b.titulo:SetText(raid.corto)
		b.titulo:SetTextColor(unpack(E.COLOR[abierta and "blanco" or "suave"]))
		b.signo:SetText(abierta and "−" or "+")
		b:SetScript("OnClick", function()
			LimpiarBusqueda()
			if raidAbierta == raid then
				raidAbierta = nil -- plegarla no cambia lo que se está mirando
			else
				listaBotin, jefeBotin = nil, nil
				IrA(raid, raid.jefes[1])
				Opciones().raid = raid.id
			end
			ns.Pintar()
		end)
		for _, jefe in ipairs(abierta and raid.jefes or {}) do
			i = i + 1
			local j = v.bot.nav:Fila(i)
			j.raid, j.jefeId = raid, jefe
			j:EsRaid(false)
			Retrato(j.icono, jefe)
			j.jefe:SetText(jefe.nombre)
			j.sel:SetShown(jefe == elegidoJefe and filtro == "")
			j:SetScript("OnClick", function()
				LimpiarBusqueda()
				listaBotin, jefeBotin = nil, nil
				IrA(raid, jefe)
				Opciones().raid = raid.id
				ns.Pintar()
			end)
		end
	end
	v.bot.nav:Fin(i)
end

-- Qué objetos tocan: lo buscado, lo que ha caído o los del jefe. { objeto, jefe }
local function ObjetosDe(raids, completo)
	local l, vistos = {}, {}
	if filtro ~= "" then
		for _, raid in ipairs(raids) do
			for _, jefe in ipairs(raid.jefes) do
				local todo = Coincide(jefe.nombre)
				for _, o in ipairs(jefe.objetos) do
					local vale = todo or ObjetoCoincide(o)
					if not vale and completo then
						for _, c in ipairs((Piden(o[1]))) do vale = vale or Coincide(c.n) end
					end
					if vale and not vistos[o[1]] then
						vistos[o[1]] = true
						l[#l + 1] = { o, jefe }
					end
				end
			end
		end
	elseif listaBotin then
		for _, id in ipairs(listaBotin) do
			local info = ns.DelBotin(id)
			local o = { id, "", 4, "" }
			for _, x in ipairs(info and info.jefe.objetos or OTROS.jefes[1].objetos) do if x[1] == id then o = x end end
			l[#l + 1] = { o, info and info.jefe or OTROS.jefes[1] }
		end
	elseif elegidoJefe then
		for _, o in ipairs(elegidoJefe.objetos) do l[#l + 1] = { o, elegidoJefe } end
	end
	return l
end

-- Columna 2; devuelve el elegido, { objeto, jefe }
local function PintarObjetos(lista, completo)
	local pedidos, nadie = {}, {}
	for _, x in ipairs(lista) do
		x.piden = completo and Piden(x[1][1]) or {}
		table.insert((completo and #x.piden == 0) and nadie or pedidos, x)
	end
	local orden = {}
	for _, x in ipairs(pedidos) do orden[#orden + 1] = x end
	if #nadie > 0 then orden[#orden + 1] = { rotulo = "Nadie los pide" } end
	for _, x in ipairs(nadie) do orden[#orden + 1] = x end
	local elegido
	for _, x in ipairs(orden) do if x[1] and x[1][1] == elegidoBotin then elegido = x end end
	if not elegido then
		elegido = pedidos[1] or nadie[1]
		if v.editor.nota.id then v.editor.GuardarNota() end
		elegidoBotin, editando = elegido and elegido[1][1], false
	end
	for i, x in ipairs(orden) do
		local b = v.bot.objetos:Fila(i, x.rotulo and 28)
		local o = x[1]
		local id = o and o[1]
		b.id = id
		b.icono:SetShown(o ~= nil)
		b.rotulo:SetText(x.rotulo or "")
		b:EnableMouse(o ~= nil)
		b:SetAlpha(completo and o and #x.piden == 0 and x ~= elegido and 0.6 or 1)
		b.sel:SetShown(x == elegido)
		if not o then
			b.nombre:SetText("")
			b.tipo:SetText("")
			b:Lado()
		else
			IconoObjeto(b.icono, id)
			b.nombre:SetText(ns.Nombre(id))
			local w = ns.MiDeseo(id)
			local rango = ns.MiBis(id)
			local partes = {}
			if completo and w and w.e and not w.tiene then partes[1] = ns.ESTADOS[w.e].color .. "Tuyo|r" end
			if filtro ~= "" then partes[#partes + 1] = x[2].nombre end
			if rango then partes[#partes + 1] = (rango == 1 and PLATA or SUAVE) .. "Wowhead: " .. ns.RANGOS[rango] .. "|r" end
			if o[4] ~= "" then partes[#partes + 1] = o[4] end
			b.tipo:SetText(table.concat(partes, " · "))
			if completo then
				local bis = 0
				for _, c in ipairs(x.piden) do if c.e == "B" then bis = bis + 1 end end
				local mejoras = #x.piden - bis
				b:Lado(bis > 0 and ns.ESTADOS.B.color .. bis .. " BiS|r" or nil,
					mejoras > 0 and ns.ESTADOS.M.color .. mejoras .. (mejoras == 1 and " mejora|r" or " mejoras|r") or nil)
			else
				-- Solo mi wishlist: lo que he marcado y si ha llegado a la web
				local marca = w and w.e and (ns.Patron(id) and "Lo necesito" or CORTO[w.e] .. (w.e ~= "B" and " P" .. w.p or "") .. (w.dos and " ×2" or ""))
				local estado = w and (w.estado == "pendiente" and "|cffffd08a" .. (w.e and "Sin subir" or "Quitado") .. "|r"
					or w.estado == "peticion" and "|cffffd08aPetición|r" or w.estado == "error" and "|cffff8a8aRechazado|r" or w.tiene and SUAVE .. "Lo tienes|r") or nil
				b:Lado(marca and ns.ESTADOS[w.e].color .. marca .. "|r" or nil, estado)
			end
			b:SetScript("OnEnter", TooltipObjeto)
			b:SetScript("OnClick", function(self)
				if IsModifiedClick("CHATLINK") then
					ns.Enlazar(self.id)
					return
				end
				if self.id ~= elegidoBotin then
					v.editor.GuardarNota()
					elegidoBotin, editando = self.id, false
					v.bot.piden:Ir(0)
				end
				ns.Pintar()
			end)
		end
	end
	v.bot.objetos:Fin(#orden)
	if llevar then
		v.bot.objetos:Ir(0)
		for i, x in ipairs(orden) do if x == elegido then v.bot.objetos:Ver(i) end end
	end
	return elegido
end

-- Columna 3: las filas de quien lo pide, por grupos
local function PintarPiden(d, id)
	local lista = v.bot.piden
	local piden, tienen = Piden(id)
	local yo = ns.MiClave()
	local otros = ns.Op("wowheadOtros")
	local n, par = 0, false
	local function Fila(alto)
		n = n + 1
		local f = lista:Fila(n, alto)
		f.clave = nil
		f.yo:Hide()
		f.fondo:Hide()
		f.grupo:SetText("")
		f.nota:SetText("")
		for _, t in ipairs(f.c) do t:SetText("") end
		f:EnableMouse(false)
		return f
	end
	local function Grupo(texto)
		Fila(32).grupo:SetText(texto)
		par = false
	end
	local function Persona(c)
		local f = Fila(26)
		local fuera = not c.dentro
		local gris, fin = fuera and SUAVE or "", fuera and "|r" or ""
		par = not par
		f.fondo:SetShown(not par)
		f.yo:SetShown(c.clave == yo)
		-- El que no está en la banda sale en gris y lo dice
		local r = d.raiders[c.clave]
		local primero, resto = (r and r.entero or c.n):match("^(%S+)(.*)$")
		f.c[1]:SetText((fuera and SUAVE or ns.ColorClase(c.clase)) .. (primero or c.n) .. "|r" .. SUAVE .. (resto or "") .. (fuera and " · fuera" or "") .. "|r")
		f.c[2]:SetText(c.e and c.e ~= "B" and gris .. c.p .. fin or "")
		if otros then
			local rango, spec = ns.BisDe(c.clave, id)
			f.c[3]:SetText(rango and TextoRango(rango) or SUAVE .. (not spec and "Sin especializ." or next(spec.bis) and "No está" or "Sin datos") .. "|r")
		end
		f.c[4]:SetText(c.asist and ((fuera and SUAVE or c.asist >= 85 and "|cffececee" or "|cffffb54a") .. c.asist .. " %|r") or "—")
		f.c[5]:SetText(gris .. (c.botin or "—") .. fin)
		if c.nota then
			f.nota:SetText(c.nota)
			lista:Alto(n, 30 + math.ceil(f.nota:GetStringHeight() or 14))
		end
		f.clave = c.clave
		f:EnableMouse(true)
		f:SetScript("OnEnter", function(self)
			GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
			GameTooltip:AddLine(c.n)
			local _, llevado = ns.Recibidos(c.clave)
			GameTooltip:AddLine(TextoLlevado(llevado), 1, 1, 1, true)
			if otros then
				local rango, s = ns.BisDe(c.clave, id)
				GameTooltip:AddLine("Wowhead: " .. (not s and "en la web no consta su especialización" or (rango and ns.RANGOS[rango] or next(s.bis) and "no está en su guía" or "su guía aún no valora las raids") .. " (" .. s.nombre .. ")"), 0.87, 0.88, 0.9)
			end
			GameTooltip:AddLine("Clic: su wishlist entera", 0.68, 0.67, 0.7)
			GameTooltip:Show()
		end)
		f:SetScript("OnClick", function()
			v.editor.GuardarNota()
			elegidoJugador = c.clave
			modo, vista = "jugador", "wishlist"
			LimpiarBusqueda()
			ns.Pintar()
		end)
	end
	for _, e in ipairs({ "B", "M", "m" }) do
		local grupo = {}
		for _, c in ipairs(piden) do if c.e == e then grupo[#grupo + 1] = c end end
		if #grupo > 0 then
			Grupo(PASTILLA[e] .. ns.ESTADOS[e].color .. ns.ESTADOS[e].texto .. " · " .. #grupo .. "|r")
			for _, c in ipairs(grupo) do Persona(c) end
		end
	end
	if #piden == 0 then Grupo(soloBanda and "Nadie de la banda lo pide" or "Nadie lo pide") end
	-- Solo informa: ni cuenta como pedido ni se anuncia
	local sin = SinPedir(d, id)
	if #sin > 0 then
		Grupo(PLATA .. "BiS según Wowhead, pero no lo " .. (#sin == 1 and "pide" or "piden") .. " · " .. #sin .. "|r")
		for _, j in ipairs(sin) do Persona({ n = j.n, clave = j.clave, clase = j.clase, asist = j.asist, botin = j.mes, dentro = j.dentro }) end
	end
	if #tienen > 0 then
		Grupo("Ya lo " .. (#tienen == 1 and "tiene" or "tienen") .. " · " .. #tienen)
		for _, c in ipairs(tienen) do Persona(c) end
	end
	lista:Fin(n)
	return #piden
end

local function PintarBotin(d)
	local b = v.bot
	local completo = d ~= nil and not d.mia
	local raids = Raids(d, completo)
	if not elegidoRaid or not tContains(raids, elegidoRaid) then
		local raid = raids[1]
		for _, r in ipairs(raids) do if r.id == Opciones().raid then raid = r end end
		IrA(raid, raid.jefes[1], elegidoBotin)
	end
	elegidoJefe = elegidoJefe or elegidoRaid.jefes[1]
	PintarNav(raids)

	local caido = listaBotin ~= nil and filtro == ""
	b.caido:SetShown(caido)
	b.todo:SetShown(caido)
	b.caido:SetText(jefeBotin and "Ha caído de " .. jefeBotin or "Lo que ha caído")
	b.objetos.sf:SetPoint("TOPLEFT", X2, caido and -76 or -46)
	local banda = IsInRaid() or IsInGroup()
	v.chk:SetShown(completo and banda)
	b.objetos.sf:SetPoint("BOTTOMRIGHT", b, "BOTTOMLEFT", X3 - 1, completo and banda and 34 or 1)

	local elegido = PintarObjetos(ObjetosDe(raids, completo), completo)
	llevar = false
	PintarEditor(completo)
	local pregunta = ns.PreguntarSpec() and elegido ~= nil
	b.pregunta:SetShown(pregunta)
	b.icono:SetShown(elegido ~= nil)
	local anuncio = elegido and completo and banda and TextoAnuncio(elegidoBotin) or ""
	b.anunciar:SetShown(anuncio ~= "")
	local hecho = anunciado ~= nil and anunciado == elegidoBotin
	b.anunciar:SetText(hecho and "Anunciado" or "Anunciar en la banda")
	b.anunciar:SetEnabled(not hecho)
	b.nombre:SetWidth(ANCHO - X3 - 72 - (anuncio ~= "" and 170 or 14))
	b.detalle:SetWidth(ANCHO - X3 - 72 - (anuncio ~= "" and 170 or 14))
	local conLista = elegido ~= nil and completo
	Mostrar(b.cab, conLista and not pregunta)
	b.piden.sf:SetShown(conLista)
	b.nombre:SetText("")
	b.detalle:SetText("")
	b.aviso:SetText("")
	b.aviso:SetPoint("TOPLEFT", X3 + 16, elegido and (pregunta and -158 or -88) or -20)
	if not elegido then
		b.aviso:SetText(filtro ~= "" and "Nada coincide con «" .. v.buscar:GetText() .. "»." or "Aquí no hay nada.")
		return
	end
	local o, jefe = elegido[1], elegido[2]
	IconoObjeto(b.icono, o[1])
	b.nombre:SetText(ns.Nombre(o[1]))
	b.detalle:SetText((o[4] ~= "" and o[4] .. " · " or "") .. jefe.nombre)
	if conLista then
		b.piden.sf:SetPoint("TOPLEFT", X3, pregunta and -148 or -96)
		b.piden.sf:SetPoint("BOTTOMRIGHT", v.editor, "TOPRIGHT", 0, 0)
		local n = PintarPiden(d, o[1])
		b.cab[1]:SetText(n == 1 and "1 lo pide" or n .. " lo piden")
		b.cab[3]:SetShown(ns.Op("wowheadOtros") and not pregunta)
	else
		b.aviso:SetText(d and "Lo que piden los demás solo lo ven los oficiales de botín. Aquí abajo marcas lo tuyo."
			or "Todavía no hay wishlist en el addon: mira la pestaña Sincronización. Lo que marques aquí abajo se sube igual.")
	end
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
			IrAObjeto(self.id)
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
	v.vacio:SetText(#lista > 0 and "" or filtro ~= "" and ("Nada coincide con «" .. v.buscar:GetText() .. "».") or "Nadie de la banda está en la wishlist.")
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
			IrAObjeto(self.id)
			ns.Pintar()
		end)
	end
	v.derJugador:Fin(#deseos)
	v.vacio:SetText(d and #lista == 0 and ("Nada coincide con «" .. v.buscar:GetText() .. "».")
		or vista == "recibido" and #recibido == 0 and "Todavía no se ha llevado nada."
		or vista == "wowhead" and #bis == 0 and (spec and "La guía de Wowhead de " .. spec.nombre .. " aún no valora el botín de raid." or "En la web no consta su especialización: sin ella no se sabe qué le recomienda Wowhead.")
		or vista == "wishlist" and #deseos == 0 and "No tiene nada en la wishlist." or "")
	v.pie:SetWidth(630)
	v.pie:SetText(vista == "wowhead" and "Guía de Wowhead del " .. ns.BIS_FECHA .. ", no lo que marca el jugador. 2.ª opción: «Great»; 3.ª: «Good».\nClic en un objeto: verlo en su jefe."
		or vista == "recibido" and "Todo lo que se ha llevado, según el historial de botín de la web. Mayús + clic: enlazarlo en el chat."
		or "Clic en un objeto: " .. (d and d.mia and "cambiarlo" or "quién más lo pide") .. ". Mayús + clic: enlazarlo en el chat.")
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
	if (modo == "reparto" and not completo) or (modo == "jugador" and not d) then modo = "botin" end
	for _, b in ipairs(v.pestanas) do
		b:Elegir(b.clave == modo)
		if b.clave == "jugador" then b.letra:SetText(completo and "Jugadores" or "Mi wishlist") end
		b:SetEnabled(b.clave == "sync" or b.clave == "ajustes" or b.clave == "botin" or completo or (b.clave == "jugador" and d ~= nil))
	end
	local enSync = modo == "sync"
	local enAjustes = modo == "ajustes"
	local enBotin = modo == "botin"
	local enReparto = modo == "reparto"
	local enJugador = modo == "jugador"
	v.titulo:SetText(enSync and "Qué se sube y qué se baja" or enAjustes and "Qué hace el addon y qué no"
		or enBotin and "Botín de raid" or enReparto and "Qué se ha llevado cada uno" or completo and "Qué pide cada uno" or "Lo que has pedido")
	v.fecha:SetText(d and ("Wishlist de la web del " .. (d.fecha or "?")) or "|cffffd08aSin wishlist: mira Sincronización|r")
	v.buscar:SetShown(not enSync and not enAjustes)
	v.vacio:SetShown(enJugador or enReparto)
	for _, x in ipairs({ v.izq.sf, v.icono, v.nombre, v.detalle }) do x:SetShown(enJugador) end
	v.nombre:SetWidth(390)
	v.detalle:SetWidth(680)
	local otros = ns.Op("wowheadOtros")
	if not otros and vista == "wowhead" then vista = "wishlist" end
	v.bot:SetShown(enBotin)
	v.chk:SetShown(enReparto) -- en «Botín» la enseña PintarBotin, solo en grupo
	v.chk:ClearAllPoints()
	if enReparto then v.chk:SetPoint("TOPRIGHT", -12, -102) else v.chk:SetPoint("BOTTOMLEFT", X2 + 12, 9) end
	v.buscar:SetPoint("TOPLEFT", enBotin and X2 + 10 or 12, -96)
	v.buscar:SetWidth(enBotin and X3 - X2 - 21 or IZQ)
	v.buscar.pista:SetText(enBotin and (completo and "Buscar objeto, jefe o jugador" or "Buscar objeto o jefe") or "Buscar jugador")
	v.izq.sf:SetPoint("TOPLEFT", 12, -132)
	v.barra:SetShown(enJugador)
	v.derJugador.sf:SetShown(enJugador and vista == "wishlist")
	v.derRecibido.sf:SetShown(enJugador and vista == "recibido")
	v.derBis.sf:SetShown(enJugador and vista == "wowhead")
	Mostrar(v.vistas, enJugador)
	v.vistas[3]:SetShown(enJugador and otros)
	v.tabla.sf:SetShown(enReparto)
	v.ayudaReparto:SetShown(enReparto)
	Mostrar(v.cabReparto, enReparto)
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
	-- Si algo falla al pintar, se dice en la ventana: una captura basta para saber qué es
	local ok, fallo = pcall(function()
		if enSync then
			v.sync:SetText(TextoSync(d, motivo))
		elseif enAjustes then
			ns.PintarAjustes(v.ajustes)
		elseif enBotin then
			PintarBotin(d)
		elseif enReparto then
			PintarReparto()
		else
			PintarJugador(d)
		end
	end)
	if not ok then
		v.bot:Hide()
		v.vacio:Show()
		v.vacio:SetText("|cffff8a8aEl addon ha fallado (" .. ns.VERSION .. "). Manda una captura de esto a Tryt:|r\n" .. tostring(fallo))
		geterrorhandler()(fallo)
	end
end

-- ---------------------------------------------------------------------------------------
-- Abrir
-- ---------------------------------------------------------------------------------------
-- ids: lo que ha caído (nil = todo el botín); jefe: para el título; id: un objeto suelto
function ns.Abrir(ids, jefe, id)
	v = v or Crear()
	if id then
		IrAObjeto(id)
	elseif ids then
		LimpiarBusqueda()
		listaBotin, jefeBotin, modo = ids, jefe, "botin"
		-- La raid y el jefe de lo que ha caído, para volver a su lista entera
		local info
		for _, x in ipairs(ids) do info = info or ns.DelBotin(x) end
		if info then IrA(info.raid, info.jefe) else IrA(elegidoRaid, elegidoJefe) end
	end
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
	if not elegidoBotin then return end
	local _, partes = TextoAnuncio(elegidoBotin)
	if #partes == 0 then return end
	local _, enlace = ns.InfoObjeto(elegidoBotin)
	local d, info = ns.Datos(), ns.DelBotin(elegidoBotin)
	local nombre = enlace or (info and info.nombre) or (d and d.objetos[elegidoBotin] and d.objetos[elegidoBotin].nombre) or ("objeto " .. elegidoBotin)
	-- El chat admite 255 caracteres por mensaje: si no cabe, sigue en otro
	local canal = IsInRaid() and "RAID" or "PARTY"
	local linea = nombre .. " · wishlist: "
	for i, parte in ipairs(partes) do
		for j, quien in ipairs(parte.nombres) do
			local trozo = j > 1 and ", " .. quien or (i > 1 and " · " or "") .. parte.titulo .. quien
			if #linea + #trozo > 250 then
				ns.Decir(linea, canal)
				linea = parte.titulo .. quien
			else
				linea = linea .. trozo
			end
		end
	end
	ns.Decir(linea, canal)
	anunciado = elegidoBotin
	C_Timer.After(5, function() anunciado = nil ns.Pintar() end)
	ns.Pintar()
end

-- ---------------------------------------------------------------------------------------
-- Al despojar: los objetos que alguien pide; y Alt + clic en un objeto
-- ---------------------------------------------------------------------------------------
local f = CreateFrame("Frame")
-- Muchos avisos llegan a la vez: se repinta una sola vez
local function Repintar()
	if f.pendiente or not v or not v:IsShown() then return end
	f.pendiente = true
	C_Timer.After(0.2, function()
		f.pendiente = false
		ns.Pintar()
	end)
end
local llegados = {} -- cada objeto repinta una vez: uno que el juego no conoce se pediría sin parar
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
			listaBotin, jefeBotin = nil, nil
			IrA(sitio.raid, sitio.jefe)
			if not ns.Op("abrirJefe") or ns.Op("raid_" .. sitio.raid.id) == false then return ns.Pintar() end
			modo = "botin"
			LimpiarBusqueda()
			ns.Abrir()
		end
		return
	end
	if evento == "GET_ITEM_INFO_RECEIVED" then
		local id, bien = ...
		if id and bien ~= false and not llegados[id] then
			llegados[id] = true
			if modo ~= "sync" and modo ~= "ajustes" then Repintar() end
		end
		return
	end
	if evento == "GROUP_ROSTER_UPDATE" then
		Repintar()
		return
	end
	local d = ns.Datos()
	if not ns.Op("abrirBotin") or not d or d.mia or not (IsInRaid() or IsInGroup()) then return end
	-- Todo lo que ha caído del botín de raid, pero solo si alguien pide algo que no tiene
	local ids, vistos, pedido = {}, {}, false
	for i = 1, GetNumLootItems() do
		local id = ns.IdDe(GetLootSlotLink(i))
		if id and not vistos[id] and (d.deseos[id] or ns.DelBotin(id)) then
			vistos[id] = true
			ids[#ids + 1] = id
			for _, w in ipairs(d.deseos[id] or {}) do pedido = pedido or not w.tiene end
		end
	end
	if not pedido then return end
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
		if id and d and not d.mia and d.deseos[id] then ns.Abrir(nil, nil, id) end
	end)
end
