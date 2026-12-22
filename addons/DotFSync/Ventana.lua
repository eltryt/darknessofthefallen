-- DotFSync · la ventana: el botín de cada jefe con quién lo pide y tus marcas, la wishlist por
-- objeto (para repartir), por jugador (qué pide cada uno) y el estado de la sincronización. Se abre con el botón del minimapa,
-- desde la bolsa de addons, con /dotf, al matar o despojar a un jefe o con Alt + clic en un objeto.
local _, ns = ...

local ANCHO, ALTO, IZQ = 940, 580, 310
local FILA_IZQ, FILA_DER = 44, 34
local v -- la ventana
local modo = "jefe" -- jefe | objeto | jugador | sync | ajustes
local elegidoObjeto, elegidoJugador
local elegidoRaid, elegidoJefe, elegidoBotin -- pestaña «Por jefe»: raid, jefe e id del objeto
local listaBotin -- ids que han caído (nil = todo lo pedido)
local jefeBotin
local filtro = ""
local soloBanda = false -- el ajuste «Enseñar solo a los de la banda», leído al pintar

local function Texto(padre, fuente, ancho, alinear)
	local t = padre:CreateFontString(nil, "OVERLAY", fuente or "GameFontHighlight")
	if ancho then t:SetWidth(ancho) end
	t:SetJustifyH(alinear or "LEFT")
	t:SetWordWrap(false)
	return t
end
local function Fondo(f, r, g, b, a)
	local t = f:CreateTexture(nil, "BACKGROUND")
	t:SetAllPoints()
	t:SetColorTexture(r, g, b, a)
	return t
end
local function Opciones() return DotFSyncOpciones end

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
	return #p > 0 and table.concat(p, "   ") or "|cff8d8478todos lo tienen ya|r"
end
local function Coincide(texto)
	return filtro == "" or (texto or ""):lower():find(filtro, 1, true) ~= nil
end

-- ---------------------------------------------------------------------------------------
-- Listas con barra de desplazamiento; las filas se crean al necesitarlas
-- ---------------------------------------------------------------------------------------
local function Lista(padre, alto, crearFila)
	local sf = CreateFrame("ScrollFrame", nil, padre, "UIPanelScrollFrameTemplate")
	local cont = CreateFrame("Frame", nil, sf)
	cont:SetSize(10, 10)
	sf:SetScrollChild(cont)
	sf:SetScript("OnSizeChanged", function(self, w) cont:SetWidth(w) end)
	local l = { sf = sf, cont = cont, filas = {} }
	function l:Fila(i)
		local f = self.filas[i]
		if not f then
			f = crearFila(cont)
			f:SetPoint("TOPLEFT", 0, -(i - 1) * alto)
			f:SetPoint("RIGHT", cont, "RIGHT", 0, 0)
			f:SetHeight(alto - 2)
			self.filas[i] = f
		end
		f:Show()
		return f
	end
	function l:Fin(n)
		for i = n + 1, #self.filas do self.filas[i]:Hide() end
		cont:SetHeight(math.max(10, n * alto))
	end
	return l
end

local function TooltipObjeto(self)
	if not self.id then return end
	GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
	GameTooltip:SetHyperlink("item:" .. self.id)
	GameTooltip:Show()
end

-- Fila de la izquierda: icono, nombre y una línea pequeña
local function FilaIzq(cont)
	local b = CreateFrame("Button", nil, cont)
	b.sel = Fondo(b, 0.79, 0.64, 0.35, 0.16)
	local luz = b:CreateTexture(nil, "HIGHLIGHT")
	luz:SetAllPoints()
	luz:SetColorTexture(1, 1, 1, 0.06)
	b.icono = b:CreateTexture(nil, "ARTWORK")
	b.icono:SetSize(34, 34)
	b.icono:SetPoint("LEFT", 4, 0)
	b.nombre = Texto(b, "GameFontNormal")
	b.nombre:SetPoint("TOPLEFT", b.icono, "TOPRIGHT", 8, -2)
	b.nombre:SetPoint("RIGHT", -6, 0)
	b.sub = Texto(b, "GameFontHighlightSmall")
	b.sub:SetPoint("BOTTOMLEFT", b.icono, "BOTTOMRIGHT", 8, 2)
	b.sub:SetPoint("RIGHT", -6, 0)
	b:SetScript("OnLeave", function() GameTooltip:Hide() end)
	return b
end

-- Fila de la derecha: icono pequeño (opcional) y columnas
local function FilaDer(columnas, conIcono)
	return function(cont)
		local f = CreateFrame("Button", nil, cont)
		f.fondo = Fondo(f, 1, 1, 1, 0.035)
		local luz = f:CreateTexture(nil, "HIGHLIGHT")
		luz:SetAllPoints()
		luz:SetColorTexture(1, 1, 1, 0.05)
		f.icono = f:CreateTexture(nil, "ARTWORK")
		f.icono:SetSize(26, 26)
		f.icono:SetPoint("LEFT", 4, 0)
		f.c = {}
		local x = conIcono and 38 or 6
		for k, c in ipairs(columnas) do
			local t = Texto(f, k == 1 and "GameFontNormal" or "GameFontHighlight", c[2])
			t:SetPoint("LEFT", x, 0)
			f.c[k] = t
			x = x + c[2] + 8
		end
		f:SetScript("OnLeave", function() GameTooltip:Hide() end)
		return f
	end
end

-- Fila del botín de un jefe: objeto y mi marca arriba, quién lo pide debajo
local function FilaBotin(cont)
	local b = FilaIzq(cont)
	b.nombre:ClearAllPoints()
	b.nombre:SetPoint("TOPLEFT", b.icono, "TOPRIGHT", 8, -2)
	b.nombre:SetPoint("RIGHT", -176, 0)
	b.marca = Texto(b, "GameFontHighlightSmall", 164, "RIGHT")
	b.marca:SetPoint("TOPRIGHT", -8, -5)
	return b
end

-- Columnas de la derecha: { título, ancho }
local COL_OBJETO = { { "Raider", 170 }, { "Pide", 100 }, { "Prio.", 40 }, { "Asist. mes", 74 }, { "Botín mes", 70 }, { "Banda", 120 } }
local COL_JUGADOR = { { "Objeto", 250 }, { "Pide", 100 }, { "Prio.", 40 }, { "Jefe", 150 }, { "", 50 } }

local function Cabeceras(padre, columnas, x0, y, conIcono)
	local l = {}
	local x = x0 + (conIcono and 38 or 6) - 6
	for _, c in ipairs(columnas) do
		local t = Texto(padre, "GameFontDisableSmall", c[2])
		t:SetPoint("TOPLEFT", x, y)
		t:SetText(string.upper(c[1]))
		l[#l + 1] = t
		x = x + c[2] + 8
	end
	return l
end

-- ---------------------------------------------------------------------------------------
-- Crear la ventana
-- ---------------------------------------------------------------------------------------
local function Pestana(f, texto, clave, x)
	local b = CreateFrame("Button", nil, f, "UIPanelButtonTemplate")
	b:SetSize(112, 24)
	b:SetPoint("TOPLEFT", x, -50)
	b:SetText(texto)
	b:SetScript("OnClick", function()
		modo = clave
		ns.Pintar()
	end)
	b.clave = clave
	return b
end

-- Barra para marcar el objeto elegido, con las reglas de la web
local PRIORIDAD = 3 -- la de una mejora recién marcada, como en la web
local function CrearEditor(f, x0)
	local e = CreateFrame("Frame", nil, f)
	e:SetPoint("BOTTOMLEFT", x0 - 6, 10)
	e:SetPoint("BOTTOMRIGHT", -12, 10)
	e:SetHeight(88)
	Fondo(e, 0.79, 0.64, 0.35, 0.08)
	e.titulo = Texto(e, "GameFontNormal", 576)
	e.titulo:SetPoint("TOPLEFT", 8, -8)
	e.estado = Texto(e, "GameFontHighlightSmall", 576)
	e.estado:SetPoint("BOTTOMLEFT", 8, 8)
	local function Boton(texto, x, ancho, alPulsar)
		local b = CreateFrame("Button", nil, e, "UIPanelButtonTemplate")
		b:SetSize(ancho, 24)
		b:SetPoint("TOPLEFT", x, -30)
		b:SetText(texto)
		b:SetScript("OnClick", function()
			if not elegidoBotin then return end
			alPulsar(ns.MiDeseo(elegidoBotin) or {})
			ns.Pintar()
		end)
		return b
	end
	local function Mejora(estado)
		return function(w)
			ns.Marcar(elegidoBotin, estado, (w.e == "M" or w.e == "m") and w.p or PRIORIDAD)
		end
	end
	e.marcas = {
		B = Boton("BiS", 8, 60, function() ns.Marcar(elegidoBotin, "B") end),
		M = Boton("Mejora mayor", 72, 108, Mejora("M")),
		m = Boton("Mejora menor", 184, 108, Mejora("m")),
	}
	-- Un patrón no es BiS ni mejora: se necesita o no. En la web queda como Mejora mayor, P1.
	e.necesito = Boton("Lo necesito", 8, 120, function() ns.Marcar(elegidoBotin, "M", 1) end)
	e.prioTxt = Texto(e, "GameFontHighlightSmall")
	e.prioTxt:SetPoint("TOPLEFT", 304, -36)
	e.prios = {}
	for p = 1, 5 do
		e.prios[p] = Boton(tostring(p), 362 + (p - 1) * 27, 26, function(w) ns.Marcar(elegidoBotin, w.e, p) end)
	end
	e.quitar = Boton("Quitar", 506, 78, function() ns.Marcar(elegidoBotin, "X") end)
	return e
end

local function Crear()
	local ok, f = pcall(CreateFrame, "Frame", "DotFSyncVentana", UIParent, "BasicFrameTemplateWithInset")
	if not ok then f = CreateFrame("Frame", "DotFSyncVentana", UIParent) end
	f:SetSize(ANCHO, ALTO)
	f:SetScale(ns.Escala())
	f:SetPoint("CENTER")
	f:SetFrameStrata("HIGH")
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

	-- Cabecera con el logo
	local logo = f:CreateTexture(nil, "ARTWORK")
	logo:SetTexture("Interface\\AddOns\\DotFSync\\Media\\logo-128")
	logo:SetSize(40, 40)
	logo:SetPoint("TOPLEFT", 10, -22)
	f.titulo = Texto(f, "GameFontHighlight", ANCHO - 80, "CENTER")
	f.titulo:SetPoint("TOP", 0, -6)
	f.titulo:SetText(ns.ORO .. "Darkness of the Fallen|r · DotFSync")
	f.fecha = Texto(f, "GameFontDisableSmall", 280, "RIGHT")
	f.fecha:SetPoint("TOPRIGHT", -16, -56)

	f.pestanas = {
		Pestana(f, "Por jefe", "jefe", 58),
		Pestana(f, "Por objeto", "objeto", 174),
		Pestana(f, "Por jugador", "jugador", 290),
		Pestana(f, "Sincronización", "sync", 406),
		Pestana(f, "Ajustes", "ajustes", 534),
	}
	f.pestanas[4]:SetWidth(124)
	f.pestanas[5]:SetWidth(90)

	-- Raids (pestaña «Por jefe»)
	f.raids = {}
	for i, raid in ipairs(ns.BOTIN) do
		local b = CreateFrame("Button", nil, f, "UIPanelButtonTemplate")
		b:SetSize(92, 22)
		b:SetPoint("TOPLEFT", 12 + (i - 1) * 95, -110)
		b:SetNormalFontObject("GameFontNormalSmall")
		b:SetHighlightFontObject("GameFontHighlightSmall")
		b:SetDisabledFontObject("GameFontHighlightSmall")
		b:SetText(raid.corto)
		b.raid = raid
		b:SetScript("OnClick", function()
			elegidoRaid, elegidoJefe, elegidoBotin = raid, nil, nil
			Opciones().raid = raid.id
			ns.Pintar()
		end)
		f.raids[i] = b
	end

	-- Buscador
	local buscar = CreateFrame("EditBox", nil, f, "SearchBoxTemplate")
	buscar:SetSize(IZQ - 30, 22)
	buscar:SetPoint("TOPLEFT", 22, -84)
	buscar:SetAutoFocus(false)
	buscar:HookScript("OnTextChanged", function(self)
		filtro = (self:GetText() or ""):lower():gsub("^%s+", ""):gsub("%s+$", "")
		ns.Pintar()
	end)
	f.buscar = buscar

	-- Izquierda
	f.izq = Lista(f, FILA_IZQ, FilaIzq)
	f.izq.sf:SetPoint("TOPLEFT", 12, -112)
	f.izq.sf:SetPoint("BOTTOMLEFT", 12, 14)
	f.izq.sf:SetWidth(IZQ - 38)
	local sep = f:CreateTexture(nil, "ARTWORK")
	sep:SetColorTexture(0.79, 0.64, 0.35, 0.35)
	sep:SetPoint("TOPLEFT", IZQ, -84)
	sep:SetPoint("BOTTOMLEFT", IZQ, 12)
	sep:SetWidth(1)

	-- Derecha: cabecera del elegido
	local x0 = IZQ + 16
	f.icono = f:CreateTexture(nil, "ARTWORK")
	f.icono:SetSize(46, 46)
	f.icono:SetPoint("TOPLEFT", x0, -86)
	f.nombre = Texto(f, "GameFontNormalLarge", 440)
	f.nombre:SetPoint("TOPLEFT", f.icono, "TOPRIGHT", 10, -4)
	f.detalle = Texto(f, "GameFontHighlightSmall", 440)
	f.detalle:SetPoint("TOPLEFT", f.nombre, "BOTTOMLEFT", 0, -6)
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

	local chk = CreateFrame("CheckButton", nil, f, "UICheckButtonTemplate")
	chk:SetSize(24, 24)
	chk:SetPoint("TOPRIGHT", -150, -92)
	chk:SetScript("OnClick", function(self)
		ns.Poner("soloBanda", self:GetChecked())
		ns.Pintar()
	end)
	f.chkTxt = Texto(f, "GameFontHighlightSmall")
	f.chkTxt:SetPoint("LEFT", chk, "RIGHT", 2, 0)
	f.chkTxt:SetText("Solo los de la banda")
	f.chk = chk

	-- Derecha: tablas
	f.cabObjeto = Cabeceras(f, COL_OBJETO, x0, -146, false)
	f.cabJugador = Cabeceras(f, COL_JUGADOR, x0, -146, true)
	f.derObjeto = Lista(f, FILA_DER, FilaDer(COL_OBJETO, false))
	f.derJugador = Lista(f, FILA_DER, FilaDer(COL_JUGADOR, true))
	for _, l in ipairs({ f.derObjeto, f.derJugador }) do
		l.sf:SetPoint("TOPLEFT", x0 - 6, -162)
		l.sf:SetPoint("BOTTOMRIGHT", -34, 50)
	end
	f.derJefe = Lista(f, FILA_IZQ, FilaBotin)
	f.derJefe.sf:SetPoint("TOPLEFT", x0 - 6, -140)
	f.derJefe.sf:SetPoint("BOTTOMRIGHT", -34, 104)
	f.editor = CrearEditor(f, x0)
	f.vacio = Texto(f, "GameFontDisable", ANCHO - x0 - 40)
	f.vacio:SetWordWrap(true)
	f.vacio:SetPoint("TOPLEFT", x0, -176)

	-- Pie
	f.pie = Texto(f, "GameFontDisableSmall", 420)
	f.pie:SetPoint("BOTTOMLEFT", x0, 20)
	local anunciar = CreateFrame("Button", nil, f, "UIPanelButtonTemplate")
	anunciar:SetSize(150, 26)
	anunciar:SetPoint("BOTTOMRIGHT", -14, 12)
	anunciar:SetText("Anunciar en banda")
	anunciar:SetScript("OnClick", function() ns.Anunciar() end)
	f.anunciar = anunciar
	local todo = CreateFrame("Button", nil, f, "UIPanelButtonTemplate")
	todo:SetSize(130, 26)
	todo:SetPoint("RIGHT", anunciar, "LEFT", -8, 0)
	todo:SetText("Ver todo lo pedido")
	todo:SetScript("OnClick", function() ns.Abrir() end)
	f.todo = todo

	-- Sincronización: un bloque de texto
	f.sync = Texto(f, "GameFontHighlight", ANCHO - 60)
	f.sync:SetWordWrap(true)
	f.sync:SetJustifyV("TOP")
	f.sync:SetSpacing(4)
	f.sync:SetPoint("TOPLEFT", 30, -96)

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
	table.sort(l, function(a, b) return a.r.n < b.r.n end)
	return l
end

-- «Lo necesita» en los patrones; si no, el estado de la web con su prioridad
local function TextoMarca(w, patron)
	local est = ns.ESTADOS[w.e]
	if patron and w.e == "M" then return est.color .. "Lo necesito|r" end
	return est.color .. est.texto .. "|r" .. (w.e ~= "B" and (" P" .. w.p) or "")
end

local function QuienPide(id)
	local grupos, personas = { B = {}, M = {}, m = {} }, {}
	for _, c in ipairs(ns.Candidatos(id)) do
		if not c.tiene and (c.dentro or not soloBanda) then
			personas[c.clave] = true
			table.insert(grupos[c.e], (c.dentro and ns.ColorClase(c.clase) or "|cff8d8478") .. c.n .. "|r"
				.. (c.e ~= "B" and (" P" .. c.p) or ""))
		end
	end
	local partes = {}
	for _, e in ipairs({ "B", "M", "m" }) do
		if #grupos[e] > 0 then
			partes[#partes + 1] = ns.ESTADOS[e].color .. ns.ESTADOS[e].texto .. ":|r " .. table.concat(grupos[e], ", ")
		end
	end
	return table.concat(partes, "   "), personas
end

local function Pedido(d, id)
	if soloBanda then return next((select(2, QuienPide(id)))) ~= nil end
	for _, w in ipairs(d.deseos[id] or {}) do if not w.tiene then return true end end
	return false
end

local function PintarEditor()
	local e = v.editor
	local id = elegidoBotin
	local nombre = ns.Identidad()
	e:SetShown(id ~= nil)
	if not id then return end
	local w = ns.MiDeseo(id) or {}
	local oficio, tiene = ns.Patron(id)
	e.titulo:SetText(ns.Nombre(id) .. "  |cff9d927fpara " .. (nombre or "?") .. "|r")
	for est, b in pairs(e.marcas) do
		b:SetShown(not oficio)
		if w.e == est then b:LockHighlight() else b:UnlockHighlight() end
	end
	e.necesito:SetShown(oficio ~= nil)
	e.necesito:SetEnabled(tiene == true and w.e == nil)
	local mejora = not oficio and (w.e == "M" or w.e == "m")
	e.prioTxt:SetText(mejora and "Prioridad" or (not oficio and w.e == "B" and "Prioridad 1, siempre") or "")
	for p, b in ipairs(e.prios) do
		b:SetShown(mejora)
		if mejora and w.p == p then b:LockHighlight() else b:UnlockHighlight() end
	end
	e.quitar:SetEnabled(w.e ~= nil)

	local texto
	if w.estado == "pendiente" then
		texto = "|cffffd08aGuardado en el juego:|r " .. ns.ComoSubir()
	elseif w.estado == "peticion" then
		texto = "|cffffd08a" .. (w.texto ~= "" and w.texto or "Petición enviada a los oficiales de botín.") .. "|r"
	elseif w.estado == "error" then
		texto = "|cffff8a8aLa web no lo aceptó:|r " .. (w.texto or "")
	elseif w.tiene then
		texto = "Ya lo tienes, según la web."
	elseif w.e then
		texto = "Está así en tu wishlist de la web."
	elseif oficio and not tiene then
		texto = "Patrón de " .. oficio .. ": este personaje no tiene esa profesión."
	elseif oficio then
		texto = "Patrón de " .. oficio .. ": coincide con tu profesión."
	else
		texto = "No lo tienes marcado."
	end
	e.estado:SetText(texto)
end

local function ObjetoCoincide(o) return Coincide(o[2]) or Coincide((GetItemInfo(o[1]))) end

local function PintarJefe(d)
	local completo = d ~= nil and not d.mia
	if not elegidoRaid then
		elegidoRaid = ns.BOTIN[1]
		for _, raid in ipairs(ns.BOTIN) do if raid.id == Opciones().raid then elegidoRaid = raid end end
	end
	for _, b in ipairs(v.raids) do b:SetEnabled(b.raid ~= elegidoRaid) end

	-- Izquierda: los jefes; con búsqueda, los que coinciden o tienen algo que coincide
	local lista = {}
	for _, jefe in ipairs(elegidoRaid.jefes) do
		local vale = Coincide(jefe.nombre)
		for _, o in ipairs(jefe.objetos) do vale = vale or ObjetoCoincide(o) end
		if vale then lista[#lista + 1] = jefe end
	end
	if not tContains(lista, elegidoJefe) then elegidoJefe = lista[1] end
	for i, jefe in ipairs(lista) do
		local b = v.izq:Fila(i)
		b.id, b.clave = nil, nil
		b.icono:SetTexCoord(0, 1, 0, 1)
		b.icono:SetTexture("Interface\\TargetingFrame\\UI-TargetingFrame-Skull")
		b.nombre:SetText(jefe.nombre)
		local pedidos, mios = 0, 0
		for _, o in ipairs(jefe.objetos) do
			if completo and Pedido(d, o[1]) then pedidos = pedidos + 1 end
			local w = ns.MiDeseo(o[1])
			if w and w.e and not w.tiene then mios = mios + 1 end
		end
		b.sub:SetText(#jefe.objetos .. " objetos" .. (completo and (" · " .. pedidos .. " pedidos") or "")
			.. (mios > 0 and (" · |cffffb54a" .. mios .. " tuyos|r") or ""))
		b.sel:SetShown(jefe == elegidoJefe)
		b:SetScript("OnClick", function()
			elegidoJefe, elegidoBotin = jefe, nil
			v.derJefe.sf:SetVerticalScroll(0)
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
	end
	local esta = false
	for _, o in ipairs(objetos) do if o[1] == elegidoBotin then esta = true end end
	if not esta then elegidoBotin = objetos[1] and objetos[1][1] end
	for i, o in ipairs(objetos) do
		local b = v.derJefe:Fila(i)
		local id = o[1]
		b.id = id
		b.icono:SetTexture(ns.Icono(id))
		b.nombre:SetText(ns.Nombre(id) .. (o[4] ~= "" and ("  |cff8d8478" .. o[4] .. "|r") or ""))
		local oficio = ns.Patron(id)
		if completo then
			local texto, personas = QuienPide(id)
			for k in pairs(personas) do gente[k] = true end
			b.sub:SetText(texto ~= "" and texto or "|cff8d8478Nadie lo pide|r")
		else
			b.sub:SetText(oficio and ("|cff8d8478Patrón de " .. oficio .. "|r") or "")
		end
		local w = ns.MiDeseo(id)
		local marca = ""
		if w and w.e then
			marca = "Tú: " .. TextoMarca(w, oficio) .. (w.tiene and " |cff8d8478(lo tienes)|r" or "")
		end
		if w and w.estado == "pendiente" then marca = (w.e and marca or "|cff8d8478Quitado|r") .. " |cffffd08a*|r" end
		if w and w.estado == "peticion" then marca = "|cffffd08aPetición enviada|r" end
		if w and w.estado == "error" then marca = marca .. " |cffff8a8a!|r" end
		b.marca:SetText(marca)
		b.sel:SetShown(id == elegidoBotin)
		b:SetScript("OnEnter", TooltipObjeto)
		b:SetScript("OnClick", function(self)
			if IsModifiedClick("CHATLINK") then
				local _, enlace = GetItemInfo(self.id)
				if enlace then ChatEdit_InsertLink(enlace) end
				return
			end
			elegidoBotin = self.id
			ns.Pintar()
		end)
	end
	v.derJefe:Fin(#objetos)

	if elegidoJefe then
		v.icono:SetTexture("Interface\\TargetingFrame\\UI-TargetingFrame-Skull")
		v.nombre:SetText(elegidoJefe.nombre)
		local n = 0
		for _ in pairs(gente) do n = n + 1 end
		v.detalle:SetText(elegidoRaid.corto .. "  ·  " .. #objetos .. " objetos"
			.. (completo and ("  ·  " .. n .. (n == 1 and " persona pide algo" or " personas piden algo")) or ""))
	end
	v.vacio:SetText(#lista == 0 and "Nada coincide con la búsqueda." or "")
	v.pie:SetText("")
	v.anunciar:Hide()
	v.todo:Hide()
	PintarEditor()
end

local function PintarObjeto(d)
	local lista = ObjetosVisibles(d)
	if elegidoObjeto and not tContains(lista, elegidoObjeto) and not listaBotin then elegidoObjeto = nil end
	elegidoObjeto = elegidoObjeto or lista[1]
	for i, id in ipairs(lista) do
		local b = v.izq:Fila(i)
		b.id = id
		b.icono:SetTexCoord(0, 1, 0, 1)
		b.icono:SetTexture(ns.Icono(id))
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
		v.icono:SetTexture(ns.Icono(elegidoObjeto))
		v.nombre:SetText(ns.Nombre(elegidoObjeto))
		local _, _, _, _, _, tipo, subtipo, _, hueco = GetItemInfo(elegidoObjeto)
		local jefe = d and d.objetos[elegidoObjeto] and d.objetos[elegidoObjeto].jefe
		local partes = {}
		for _, x in ipairs({ hueco and _G[hueco] or "", subtipo or tipo or "", jefe or "" }) do
			if x ~= "" then partes[#partes + 1] = x end
		end
		v.detalle:SetText(table.concat(partes, "  ·  "))
	end
	for i, c in ipairs(filas) do
		local fila = v.derObjeto:Fila(i)
		local est = ns.ESTADOS[c.e]
		fila.icono:Hide()
		fila.fondo:SetShown(i % 2 == 0)
		fila.c[1]:SetText(ns.ColorClase(c.clase) .. c.n .. "|r" .. (c.nota and " |cff9d927f*|r" or ""))
		fila.c[2]:SetText(est.color .. est.texto .. "|r")
		fila.c[3]:SetText("P" .. c.p)
		fila.c[4]:SetText(c.asist and (((c.asist >= 85) and "|cff9ff3b3" or "|cffffb54a") .. c.asist .. " %|r") or "—")
		fila.c[5]:SetText(c.botin and tostring(c.botin) or "—")
		fila.c[6]:SetText(c.tiene and "|cff8d8478Ya lo tiene|r" or (c.dentro and "|cff9ff3b3● Dentro|r" or "|cff8d8478○ Fuera|r"))
		fila:SetAlpha((c.tiene or not c.dentro) and 0.45 or 1)
		fila.clave = c.clave
		fila.nota = c.nota
		fila:SetScript("OnEnter", function(self)
			GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
			GameTooltip:AddLine(c.n)
			if self.nota then GameTooltip:AddLine(self.nota, 1, 1, 1, true) end
			GameTooltip:AddLine("Clic: su wishlist entera", 0.62, 0.57, 0.5)
			GameTooltip:Show()
		end)
		fila:SetScript("OnClick", function(self)
			elegidoJugador = self.clave
			modo = "jugador"
			ns.Pintar()
		end)
	end
	v.derObjeto:Fin(#filas)

	if not d then
		v.vacio:SetText("")
	elseif #lista == 0 then
		v.vacio:SetText(listaBotin and "Nadie de la wishlist quiere lo que ha caído." or "Nada coincide con la búsqueda.")
	elseif #filas == 0 then
		v.vacio:SetText(soloBanda and "Nadie de la banda lo tiene en la wishlist." or "Nadie lo tiene en la wishlist.")
	else
		v.vacio:SetText("")
	end
	v.pie:SetText("Orden: lo que pide → prioridad → asistencia → menos botín. Igual que la web.")
	v.anunciar:SetEnabled(elegidoObjeto ~= nil and #filas > 0 and (IsInRaid() or IsInGroup()))
	v.todo:SetShown(listaBotin ~= nil)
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
		local coords = clase and CLASS_ICON_TCOORDS and CLASS_ICON_TCOORDS[clase]
		if coords then
			b.icono:SetTexture("Interface\\Glues\\CharacterCreate\\UI-CharacterCreate-Classes")
			b.icono:SetTexCoord(unpack(coords))
		else
			b.icono:SetTexture(134400)
			b.icono:SetTexCoord(0, 1, 0, 1)
		end
		b.nombre:SetText(ns.ColorClase(clase) .. j.r.n .. "|r")
		local n = { B = 0, M = 0, m = 0 }
		for _, w in ipairs(j.deseos) do if not w.tiene then n[w.e] = n[w.e] + 1 end end
		b.sub:SetText(TextoRecuento(n))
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
	if elegidoJugador then
		local clase = r and r.clase
		local coords = clase and CLASS_ICON_TCOORDS and CLASS_ICON_TCOORDS[clase]
		if coords then
			v.icono:SetTexture("Interface\\Glues\\CharacterCreate\\UI-CharacterCreate-Classes")
			v.icono:SetTexCoord(unpack(coords))
		else
			v.icono:SetTexture(nil)
		end
		v.nombre:SetText(ns.ColorClase(clase) .. ((r and r.n) or (deseos[1] and deseos[1].n) or "") .. "|r")
		local partes = { #deseos .. " objetos en la wishlist" }
		if r and r.asist then partes[#partes + 1] = "asistencia del mes " .. r.asist .. " %" end
		if r and r.botin then partes[#partes + 1] = r.botin .. " objetos recibidos este mes" end
		v.detalle:SetText(table.concat(partes, "  ·  "))
	end
	for i, w in ipairs(deseos) do
		local fila = v.derJugador:Fila(i)
		local est = ns.ESTADOS[w.e]
		fila.icono:Show()
		fila.icono:SetTexture(ns.Icono(w.id))
		fila.fondo:SetShown(i % 2 == 0)
		fila.c[1]:SetText(ns.Nombre(w.id) .. (w.nota and " |cff9d927f*|r" or ""))
		fila.c[2]:SetText(est.color .. est.texto .. "|r")
		fila.c[3]:SetText("P" .. w.p)
		local info = d and d.objetos[w.id]
		local botin = ns.DelBotin(w.id)
		fila.c[4]:SetText(info and info.jefe ~= "" and info.jefe or botin and botin.jefe.nombre or "—")
		fila.c[5]:SetText(w.tiene and "|cff8d8478Lo tiene|r" or "")
		fila:SetAlpha(w.tiene and 0.45 or 1)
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
				local _, enlace = GetItemInfo(self.id)
				if enlace then ChatEdit_InsertLink(enlace) end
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
	v.vacio:SetText(d and #lista == 0 and "Nada coincide con la búsqueda." or "")
	v.pie:SetText("Clic en un objeto: " .. (d and d.mia and "cambiarlo" or "quién más lo pide") .. ". Mayús + clic: enlazarlo en el chat.")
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
	l[#l + 1] = ns.ORO .. "TUS PERSONAJES EN LA WEB|r"
	if char and char.capturado then
		l[#l + 1] = ("%s: datos capturados %s."):format(char.nombre or "?", Hace(char.capturado))
		l[#l + 1] = not ns.Op("banco") and "Banco: apagado en Ajustes." or char.bancoFecha and ("Banco: copia de %s (se actualiza al abrir el banco)."):format(Hace(char.bancoFecha))
			or "Banco: sin leer todavía. Abre el banco una vez con este personaje."
	else
		l[#l + 1] = "Este personaje todavía no está capturado: espera unos segundos."
	end
	if not ns.SoyEmisor() then l[#l + 1] = "El juego solo guarda al hacer |cffffd08a/reload|r o al salir; entonces el programa DotFSync lo sube a darknessofthefallen.com › Mi perfil › Inventario." end
	l[#l + 1] = " "
	l[#l + 1] = ns.ORO .. "WISHLIST DE LA HERMANDAD|r"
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
		l[#l + 1] = ns.ORO .. "ENTRE ADDONS|r"
		for _, x in ipairs(compartir) do l[#l + 1] = x end
	end
	l[#l + 1] = " "
	l[#l + 1] = ns.ORO .. "ATAJOS|r"
	l[#l + 1] = "/dotf · abrir esta ventana   |   Alt + clic en un objeto · quién lo pide   |   /dotf ajustes · qué hace el addon y qué no"
	l[#l + 1] = "/dotfsync · resumen de la captura en el chat   |   /dotf minimapa · enseñar u ocultar el botón del minimapa"
	return table.concat(l, "\n")
end

function ns.Pintar()
	if not v or not v:IsShown() then return end
	soloBanda = ns.Op("soloBanda")
	v.chk:SetChecked(soloBanda)
	local d, motivo = ns.Datos()
	-- El botín y tus marcas se ven siempre; quién pide cada cosa, solo con la wishlist entera
	local completo = d ~= nil and not d.mia
	if (modo == "objeto" and not completo) or (modo == "jugador" and not d) then modo = "jefe" end
	for _, b in ipairs(v.pestanas) do
		b:SetEnabled(b.clave ~= modo and (b.clave == "sync" or b.clave == "ajustes" or b.clave == "jefe" or completo or (b.clave == "jugador" and d ~= nil)))
	end
	local enSync = modo == "sync"
	local enAjustes = modo == "ajustes"
	local enObjeto = modo == "objeto"
	local enJefe = modo == "jefe"
	v.titulo:SetText(ns.ORO .. "Darkness of the Fallen|r · " ..
		(enSync and "DotFSync" or enAjustes and "Ajustes" or (listaBotin and enObjeto and ("Reparto" .. (jefeBotin and (" · |cffffffff" .. jefeBotin .. "|r") or ""))) or (enJefe and "Botín por jefe" or "Wishlist")))
	v.fecha:SetText(d and ("Wishlist de la web del " .. (d.fecha or "?")) or "")
	for _, x in ipairs({ v.izq.sf, v.buscar, v.icono, v.nombre, v.detalle, v.pie, v.vacio }) do x:SetShown(not enSync and not enAjustes) end
	v.chk:SetShown(enObjeto or (enJefe and completo))
	v.chkTxt:SetShown(enObjeto or (enJefe and completo))
	v.izq.sf:SetPoint("TOPLEFT", 12, enJefe and -138 or -112)
	Mostrar(v.raids, enJefe)
	v.derJefe.sf:SetShown(enJefe)
	v.editor:SetShown(enJefe)
	v.derObjeto.sf:SetShown(enObjeto)
	v.derJugador.sf:SetShown(modo == "jugador")
	Mostrar(v.cabObjeto, enObjeto)
	Mostrar(v.cabJugador, modo == "jugador")
	v.sync:SetShown(enSync)
	v.ajustes:SetShown(enAjustes)
	v.icono:SetTexCoord(0, 1, 0, 1)
	v.icono:SetTexture(nil)
	v.nombre:SetText("")
	v.detalle:SetText("")
	if enSync then
		v.sync:SetText(TextoSync(d, motivo))
		v.anunciar:Hide()
		v.todo:Hide()
	elseif enAjustes then
		ns.PintarAjustes(v.ajustes)
		v.anunciar:Hide()
		v.todo:Hide()
	elseif enJefe then
		PintarJefe(d)
	elseif enObjeto then
		v.anunciar:Show()
		PintarObjeto(d)
	else
		PintarJugador(d)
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
	if ids and v.buscar:GetText() ~= "" then v.buscar:SetText("") end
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
	local partes = {}
	for _, e in ipairs({ "B", "M", "m" }) do
		local nombres = {}
		for _, c in ipairs(ns.Candidatos(elegidoObjeto)) do
			if c.e == e and c.dentro and not c.tiene then nombres[#nombres + 1] = c.n end
		end
		if #nombres > 0 then partes[#partes + 1] = ns.ESTADOS[e].texto .. ": " .. table.concat(nombres, ", ") end
	end
	if #partes == 0 then return end
	local _, enlace = GetItemInfo(elegidoObjeto)
	local d = ns.Datos()
	local nombre = enlace or (d and d.objetos[elegidoObjeto] and d.objetos[elegidoObjeto].nombre) or ("objeto " .. elegidoObjeto)
	SendChatMessage(nombre .. " · wishlist → " .. table.concat(partes, " · "), IsInRaid() and "RAID" or "PARTY")
end

-- ---------------------------------------------------------------------------------------
-- Al despojar: los objetos que alguien pide; y Alt + clic en un objeto
-- ---------------------------------------------------------------------------------------
local f = CreateFrame("Frame")
f:SetScript("OnEvent", function(_, evento, ...)
	if evento == "ENCOUNTER_END" then
		-- Jefe muerto: se abre con su botín (si está apagado en Ajustes, sale al abrirla a mano)
		local enc, _, _, _, matado = ...
		local sitio = (matado == 1 or matado == true) and ns.DelEncuentro(enc)
		if sitio then
			elegidoRaid, elegidoJefe, elegidoBotin = sitio.raid, sitio.jefe, nil
			if not ns.Op("abrirJefe") or ns.Op("raid_" .. sitio.raid.id) == false then return ns.Pintar() end
			modo = "jefe"
			if v and v.buscar:GetText() ~= "" then v.buscar:SetText("") end
			if v then v.derJefe.sf:SetVerticalScroll(0) end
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
