-- DotFSync · la ventana. «Botín», en tres columnas: raids y jefes, sus objetos, y quién pide el elegido con tu marca.
-- Además, la wishlist de cada jugador, la tabla de reparto, la sincronización y los ajustes. Se abre con el botón del minimapa,
-- desde la bolsa de addons, con /dotf, al matar o despojar a un jefe o con Alt + clic en un objeto.
-- El aspecto (colores, letra, botones, listas) está en Estilo.lua.
local _, ns = ...
local E = ns.E
local SUAVE = E.SUAVE

local ANCHO, ALTO, IZQ = 1080, 650, 246
local ARRIBA = 64 -- lo que ocupa la cabecera
local X0 = 266 -- «Jugadores»: donde empieza la derecha
local X2, X3 = 194, 556 -- «Botín»: donde empiezan la segunda y la tercera columna
local FILA_IZQ, FILA_DER, FILA_REPARTO, FILA_NAV, FILA_RAID, FILA_BOTIN = 48, 38, 38, 31, 46, 50
local FOTOS = { barrow = "barrow", hyjal = "hyjal", onyxia = "onyxia" } -- las de cada raid, en Media/Arte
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
local TODO = {} -- listaBotin = TODO: todo lo caído en la raid (ns.Caido)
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
local TURQUESA = "|cff4fd6c5" -- lo de Barrow Deeps
local function TextoLlevado(n)
	local aparte = n.diez > 0 and TURQUESA .. " · " .. n.diez .. " de Barrow Deeps, aparte|r" or ""
	if n.total == 0 then return "Todavía no se ha llevado nada" .. aparte end
	local p = {}
	if n.B > 0 then p[#p + 1] = ns.ESTADOS.B.color .. n.B .. " BiS|r" end
	if n.M > 0 then p[#p + 1] = ns.ESTADOS.M.color .. n.M .. " mayor|r" end
	if n.m > 0 then p[#p + 1] = ns.ESTADOS.m.color .. n.m .. " menor|r" end
	if n.O > 0 then p[#p + 1] = n.O .. (n.O == 1 and " otro" or " otros") end
	return "Se ha llevado " .. n.total .. ": " .. table.concat(p, ", ") .. aparte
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

-- Los iconos del juego traen un borde gastado: se recorta. Los retratos van enteros. El marco, del color de su calidad.
local function IconoObjeto(t, id)
	t:SetTexture(id and ns.Icono(id) or 134400)
	t:SetTexCoord(0.07, 0.93, 0.07, 0.93)
	if t.marco then t.marco:SetColorTexture(ns.ColorCalidad(id)) end
end
local function Retrato(t, jefe)
	t:SetTexture(jefe.npc and ("Interface\\AddOns\\DotFSync\\Media\\Jefes\\" .. jefe.npc) or "Interface\\TargetingFrame\\UI-TargetingFrame-Skull")
	t:SetTexCoord(0, 1, 0, 1)
end

-- ---------------------------------------------------------------------------------------
-- Filas
-- ---------------------------------------------------------------------------------------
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

-- «Tryt Urador»: el nombre con el color de su clase y el resto en gris
local function TextoNombre(entero, clase, gris)
	local primero, resto = entero:match("^(%S+)(.*)$")
	return (gris and SUAVE or ns.ColorClase(clase)) .. (primero or entero) .. "|r" .. SUAVE .. (resto or "") .. "|r"
end
local function Entero(r) return r.entero or r.n end

-- Lo que sale de Barrow Deeps se señala en turquesa: una raya a la izquierda y el fondo de la fila
local function EsBarrow(id)
	local info = id and ns.Op("marcaBarrow") and ns.DelBotin(id)
	return info and info.raid.id == "barrow" or false
end
local function MarcaBarrow(f)
	local fondo, raya = f:CreateTexture(nil, "BACKGROUND"), f:CreateTexture(nil, "ARTWORK")
	fondo:SetAllPoints()
	fondo:SetColorTexture(unpack(E.COLOR.fondobarrow))
	raya:SetPoint("TOPLEFT")
	raya:SetPoint("BOTTOMLEFT")
	raya:SetWidth(3)
	raya:SetColorTexture(unpack(E.COLOR.barrow))
	function f:Barrow(si)
		fondo:SetShown(si)
		raya:SetShown(si)
	end
	f:Barrow(false)
end

-- Fila de «Jugadores»: su clase, su nombre y una barra con lo que pide
local ANCHO_BARRA = 156
local function FilaIzq(cont)
	local b = CreateFrame("Button", nil, cont)
	MarcaBarrow(b)
	b.sel = E.Elegida(b)
	E.Luz(b)
	b.icono = b:CreateTexture(nil, "ARTWORK")
	b.icono:SetSize(32, 32)
	b.icono:SetPoint("LEFT", 8, 0)
	b.nombre = Texto(b, 13, "texto", true, ANCHO_BARRA)
	b.nombre:SetPoint("TOPLEFT", 50, -7)
	b.sub = Texto(b, 11, "suave")
	b.lado = Texto(b, 12, "suave", false, 26, "RIGHT")
	b.lado:SetPoint("RIGHT", -8, 0)
	b.tramos = {}
	for _, e in ipairs({ "B", "M", "m" }) do
		local t = b:CreateTexture(nil, "ARTWORK")
		t:SetHeight(4)
		t:SetColorTexture(unpack(E.COLOR[e]))
		b.tramos[e] = t
	end
	-- n: { B, M, m }, lo que le falta por conseguir; barrow: cuánto de eso sale de Barrow Deeps, escrito bajo la barra
	function b:Poner(n, barrow)
		self.nombre:SetPoint("TOPLEFT", 50, barrow > 0 and -5 or -7)
		self.sub:SetPoint("TOPLEFT", 50, barrow > 0 and -31 or -26)
		self:Barrow(barrow > 0)
		local total, x = n.B + n.M + n.m, 50
		for _, e in ipairs({ "B", "M", "m" }) do
			local t = self.tramos[e]
			t:SetShown(n[e] > 0)
			if n[e] > 0 then
				local ancho = math.max(3, ANCHO_BARRA * n[e] / total)
				t:SetPoint("TOPLEFT", x, barrow > 0 and -24 or -31)
				t:SetWidth(ancho - 1)
				x = x + ancho
			end
		end
		self.lado:SetText(total > 0 and tostring(total) or "")
	end
	b:SetScript("OnLeave", function() GameTooltip:Hide() end)
	return b
end

-- Pestaña «Botín», columna 1: una raid con su foto (se despliega) o uno de sus jefes
local function FilaNav(cont)
	local b = CreateFrame("Button", nil, cont)
	-- La raid
	local r = CreateFrame("Frame", nil, b)
	r:SetPoint("TOPLEFT")
	r:SetPoint("BOTTOMRIGHT", 0, 2)
	local liso = E.Fondo(r, "alto")
	b.foto = r:CreateTexture(nil, "BACKGROUND", nil, 1)
	b.foto:SetAllPoints()
	local velo = r:CreateTexture(nil, "BACKGROUND", nil, 2)
	velo:SetAllPoints()
	velo:SetColorTexture(0.071, 0.047, 0.063, 0.45)
	local sombra = E.Imagen(r, "degradado-h", { 0.071, 0.047, 0.063, 0.8 }, "BACKGROUND", 3)
	sombra:SetAllPoints()
	local marco = E.Marco(r, "linea")
	local esquinas = {}
	for i, e in ipairs({ { "TOPLEFT", 0, 1, 0, 1 }, { "TOPRIGHT", 1, 0, 0, 1 }, { "BOTTOMLEFT", 0, 1, 1, 0 }, { "BOTTOMRIGHT", 1, 0, 1, 0 } }) do
		local t = r:CreateTexture(nil, "ARTWORK")
		t:SetSize(8, 8)
		t:SetPoint(e[1])
		t:SetTexCoord(e[2], e[3], e[4], e[5])
		esquinas[i] = t
	end
	b.titulo = Texto(r, 13, "plata", true)
	b.titulo:SetPoint("LEFT", 11, 0)
	b.signo = Texto(r, 14, "plata", false, 12, "RIGHT")
	b.signo:SetPoint("RIGHT", -9, 0)
	b.cuenta = Texto(r, 11, "plata", false, 50, "RIGHT")
	b.cuenta:SetPoint("RIGHT", -26, 0)
	for _, t in ipairs({ b.titulo, b.signo, b.cuenta }) do
		t:SetShadowColor(0, 0, 0, 1)
		t:SetShadowOffset(1, -1)
	end
	-- El jefe
	b.sel = E.Redondo(b, "elegido", 5, "BACKGROUND", 1)
	b.aro = b:CreateTexture(nil, "BORDER")
	b.aro:SetTexture(E.ARTE .. "circulo-64")
	b.aro:SetSize(28, 28)
	b.aro:SetPoint("LEFT", 5, 0)
	b.icono = b:CreateTexture(nil, "ARTWORK")
	b.icono:SetSize(26, 26)
	b.icono:SetPoint("LEFT", 6, 0)
	b.jefe = Texto(b, 12, "texto", false, 134)
	b.jefe:SetPoint("LEFT", 42, 0)
	E.Luz(b)
	function b:EsRaid(si)
		r:SetShown(si)
		self.titulo:SetShown(si)
		self.signo:SetShown(si)
		self.aro:SetShown(not si)
		self.icono:SetShown(not si)
		self.jefe:SetShown(not si)
	end
	-- arte: el archivo de su foto, o nil
	function b:Raid(arte, abierta)
		self.foto:SetShown(arte ~= nil)
		velo:SetShown(arte ~= nil)
		sombra:SetShown(arte ~= nil)
		liso:SetShown(arte == nil)
		if arte then
			self.foto:SetTexture(E.ARTE .. arte)
			self.foto:SetTexCoord(0, 1, 0, 1)
		end
		marco:Color(abierta and "marcado" or "linea")
		for _, t in ipairs(esquinas) do t:SetTexture(E.ARTE .. (abierta and "esquina-roja" or "esquina")) end
	end
	function b:Elegir(si)
		self.sel:SetShown(si)
		self.aro:SetVertexColor(unpack(E.COLOR[si and "claro" or "linea"]))
		self.jefe:SetTextColor(unpack(E.COLOR[si and "blanco" or "plata"]))
	end
	return b
end

-- Un número en su recuadro de color; vacío, no se ve
local function Ficha(b, e, x)
	local f = CreateFrame("Frame", nil, b)
	f:SetSize(26, 20)
	f:SetPoint("RIGHT", x, 0)
	E.Redondo(f, "fondo" .. e, 4)
	f.letra = Texto(f, 12, e, true, nil, "CENTER")
	f.letra:SetPoint("CENTER")
	function f:Poner(n)
		self:SetShown(n > 0)
		self.letra:SetText(n > 0 and tostring(n) or "")
	end
	return f
end

-- Columna 2: un objeto y cuántos lo piden; o un rótulo («Nadie los pide»)
local ANCHO_NOMBRE = 192
local function FilaBotin(cont)
	local b = CreateFrame("Button", nil, cont)
	b.sel = E.Elegida(b)
	E.Luz(b)
	b.icono = E.Icono(b, 34)
	b.icono:SetPoint("LEFT", 8, 0)
	b.nombre = Texto(b, 13, "texto", true, ANCHO_NOMBRE)
	b.nombre:SetPoint("TOPLEFT", 53, -8)
	b.tipo = Texto(b, 11, "suave", false, ANCHO_NOMBRE)
	b.tipo:SetPoint("BOTTOMLEFT", 53, 8)
	b.fichas = { B = Ficha(b, "B", -68), M = Ficha(b, "M", -38), m = Ficha(b, "m", -8) }
	b.arriba = Texto(b, 12, "suave", false, nil, "RIGHT")
	b.arriba:SetPoint("TOPRIGHT", -10, -9)
	b.abajo = Texto(b, 12, "suave", false, nil, "RIGHT")
	b.abajo:SetPoint("BOTTOMRIGHT", -10, 8)
	b.solo = Texto(b, 12, "suave", false, nil, "RIGHT") -- si solo hay una de las dos, centrada
	b.solo:SetPoint("RIGHT", -10, 0)
	b.rotulo = Texto(b, 11, "suave")
	b.rotulo:SetPoint("BOTTOMLEFT", 8, 5)
	-- Lo que dice a la derecha en tu wishlist: una línea o dos
	function b:Lado(uno, dos)
		self.arriba:SetText(uno and dos and uno or "")
		self.abajo:SetText(uno and dos or "")
		self.solo:SetText(not (uno and dos) and (uno or dos) or "")
	end
	-- Y a los oficiales: cuántos lo piden de cada manera
	function b:Cuantos(piden)
		local n = { B = 0, M = 0, m = 0 }
		for _, c in ipairs(piden) do n[c.e] = n[c.e] + 1 end
		for e, f in pairs(self.fichas) do f:Poner(n[e]) end
		-- El nombre llega hasta el primer número
		local ancho = ANCHO_NOMBRE + (n.B > 0 and 0 or n.M > 0 and 30 or n.m > 0 and 60 or 0)
		self.nombre:SetWidth(ancho)
		self.tipo:SetWidth(ancho)
	end
	-- Debajo del nombre; sin nada que decir, el nombre va centrado
	function b:Tipo(texto)
		self.tipo:SetText(texto)
		self.nombre:ClearAllPoints()
		if texto == "" then self.nombre:SetPoint("LEFT", 53, 0) else self.nombre:SetPoint("TOPLEFT", 53, -8) end
	end
	b:SetScript("OnLeave", function() GameTooltip:Hide() end)
	return b
end

-- Columna 3: quién lo pide. Una fila es una persona (con su nota debajo), un grupo («BiS · 3») o un texto.
-- Columnas de la persona: { título, x, ancho, alineación }
local COL_PIDE = { { "", 44, 166 }, { "Prioridad", 212, 56, "CENTER" }, { "Wowhead", 278, 86 }, { "Asistencia", 372, 82 }, { "Este mes", 456, 54, "CENTER" } }
local function FilaPide(cont)
	local f = CreateFrame("Button", nil, cont)
	f.fondo = E.Redondo(f, "alto", 5, "BACKGROUND", 0) -- mi personaje
	E.Luz(f)
	f.linea = f:CreateTexture(nil, "BORDER")
	f.linea:SetColorTexture(unpack(E.COLOR.fina))
	f.linea:SetPoint("TOPLEFT", 44, 1)
	f.linea:SetPoint("TOPRIGHT", -4, 1)
	f.linea:SetHeight(1)
	f.clase = f:CreateTexture(nil, "ARTWORK")
	f.clase:SetSize(22, 22)
	f.clase:SetPoint("TOPLEFT", 14, -5)
	f.caja = CreateFrame("Frame", nil, f) -- la prioridad
	f.caja:SetSize(22, 20)
	f.caja:SetPoint("TOPLEFT", COL_PIDE[2][2] + 17, -6)
	E.Redondo(f.caja, "alto", 4)
	f.c = {}
	for k, c in ipairs(COL_PIDE) do
		if k ~= 4 then
			local dentro = k == 2 and f.caja or f
			f.c[k] = Texto(dentro, k == 1 and 13 or 12, "texto", k == 1, k ~= 2 and c[3] or nil, c[4])
			if k == 2 then f.c[k]:SetPoint("CENTER") else f.c[k]:SetPoint("TOPLEFT", c[2], k == 1 and -8 or -9) end
		end
	end
	f.asist = E.Asistencia(f, 38)
	f.asist.fondo:SetPoint("TOPLEFT", COL_PIDE[4][2], -14)
	f.c[4] = f.asist.texto
	f.banda = E.Imagen(f, "degradado-h", "alto", "BACKGROUND", 0)
	f.banda:SetPoint("BOTTOMLEFT", 12, 2)
	f.banda:SetPoint("BOTTOMRIGHT", -4, 2)
	f.banda:SetHeight(24)
	f.grupo = Texto(f, 12, "suave", true)
	f.grupo:SetPoint("BOTTOMLEFT", 22, 7)
	f.nota = Texto(f, 12, "suave", false, 456)
	f.nota:SetWordWrap(true)
	f.nota:SetMaxLines(4)
	f.nota:SetPoint("TOPLEFT", 44, -27)
	f:SetScript("OnLeave", function() GameTooltip:Hide() end)
	return f
end

-- Fila de una tabla: icono pequeño (opcional) y columnas, con una línea fina debajo
local function FilaDer(columnas)
	return function(cont)
		local f = CreateFrame("Button", nil, cont)
		MarcaBarrow(f)
		E.Luz(f)
		local l = f:CreateTexture(nil, "BORDER")
		l:SetColorTexture(unpack(E.COLOR.fina))
		l:SetPoint("BOTTOMLEFT", 0, -1)
		l:SetPoint("BOTTOMRIGHT", 0, -1)
		l:SetHeight(1)
		f.icono = E.Icono(f, 26)
		f.icono:SetPoint("LEFT", 8, 0)
		f.c = {}
		local x = 44
		for k, c in ipairs(columnas) do
			local t = Texto(f, 12, "texto", k == 1, c[2])
			t:SetPoint("LEFT", x, 0)
			f.c[k] = t
			x = x + c[2] + 8
		end
		f:SetScript("OnLeave", function() GameTooltip:Hide() end)
		return f
	end
end

-- Columnas de la derecha: { título, ancho }
local COL_JUGADOR = { { "Objeto", 244 }, { "Pide", 100 }, { "Prioridad", 50 }, { "Wowhead", 68 }, { "Jefe", 158 }, { "", 50 } }
-- La vista «Wowhead» de un jugador: lo que recomienda su guía y si lo pide
local COL_BIS = { { "Objeto", 262 }, { "Wowhead", 68 }, { "Hueco", 88 }, { "Jefe", 158 }, { "Su wishlist", 100 } }
local COL_RECIBIDO = { { "Objeto", 236 }, { "Se lo llevó como", 130 }, { "Jefe", 152 }, { "Fecha", 66 } }

-- La pestaña «Reparto»: { título, x, ancho, campo por el que ordena }; las cuatro del medio son los tramos de la barra
local COL_REPARTO = { { "Jugador", 78, 190, "n" }, { "Total", 680, 60, "total" }, { "Este mes", 744, 74, "mes" }, { "Barrow", 822, 74, "diez" }, { "Asistencia", 906, 110, "asist" } }
local TRAMOS = { { "BiS", "B" }, { "Mejora mayor", "M" }, { "Mejora menor", "m" }, { "Otros", "O" } }
local X_BARRA, ANCHO_TRAMO, LARGO_BARRA = 284, 34, 380
local function FilaReparto(cont)
	local f = CreateFrame("Button", nil, cont)
	f.fondo = E.Redondo(f, "panel", 5)
	E.Luz(f)
	f.puesto = Texto(f, 12, "suave", false, 26)
	f.puesto:SetPoint("LEFT", 10, 0)
	f.icono = f:CreateTexture(nil, "ARTWORK")
	f.icono:SetSize(26, 26)
	f.icono:SetPoint("LEFT", 40, 0)
	f.c, f.tramos = {}, {}
	f.c[1] = Texto(f, 13, "texto", true, 196)
	f.c[1]:SetPoint("LEFT", 78, 0)
	for k, t in ipairs(TRAMOS) do
		local b = CreateFrame("Frame", nil, f)
		b:SetHeight(18)
		E.Redondo(b, t[2], 3)
		f.c[k + 1] = Texto(b, 11, "tinta", true, nil, "CENTER")
		f.c[k + 1]:SetPoint("CENTER")
		f.tramos[k] = b
	end
	f.nada = Texto(f, 11, "suave")
	f.nada:SetPoint("LEFT", X_BARRA, 0)
	f.c[6] = Texto(f, 13, "blanco", true, 60, "CENTER")
	f.c[6]:SetPoint("LEFT", 680, 0)
	f.c[7] = Texto(f, 12, "texto", false, 74, "CENTER")
	f.c[7]:SetPoint("LEFT", 744, 0)
	f.diez = Texto(f, 12, "barrow", false, 74, "CENTER")
	f.diez:SetPoint("LEFT", 822, 0)
	f.asist = E.Asistencia(f, 70)
	f.asist.fondo:SetPoint("LEFT", 910, 0)
	f.c[8] = f.asist.texto
	-- unidad: el ancho de un objeto en la barra
	function f:Barra(j, unidad)
		local x = X_BARRA
		for k, t in ipairs(TRAMOS) do
			local n = j[t[2]]
			local b = self.tramos[k]
			b:SetShown(n > 0)
			self.c[k + 1]:SetText(n > 0 and tostring(n) or "")
			if n > 0 then
				b:SetPoint("LEFT", x, 0)
				b:SetWidth(n * unidad)
				x = x + n * unidad + 2
			end
		end
		self.nada:SetText(j.total == 0 and "Nada todavía" or "")
	end
	f:SetScript("OnLeave", function() GameTooltip:Hide() end)
	return f
end

-- Cabeceras que se pulsan para ordenar; otra vez, al revés
local function CabecerasReparto(padre)
	local l = {}
	local function Nueva(titulo, campo, color, alinear)
		local b = CreateFrame("Button", nil, padre)
		b:SetHeight(24)
		E.Luz(b, 4)
		b.titulo, b.campo, b.color = titulo, campo, color
		b.letra = Texto(b, 11, color, false, nil, alinear)
		b.letra:SetPoint(alinear or "LEFT", (alinear or color ~= "suave") and 0 or 4, 0)
		b:SetScript("OnClick", function(self)
			ordenAlReves = ordenReparto == self.campo and not ordenAlReves
			ordenReparto = self.campo
			v.tabla:Ir(0)
			ns.Pintar()
		end)
		l[#l + 1] = b
		return b
	end
	for i, c in ipairs(COL_REPARTO) do
		local centro = i > 1 and i < 5
		local b = Nueva(c[1], c[4], c[4] == "diez" and "barrow" or "suave", centro and "CENTER" or nil)
		b:SetWidth(c[3])
		b:SetPoint("TOPLEFT", 16 + c[2] - (centro and 0 or 4), -112)
	end
	-- Los cuatro colores, arriba a la derecha: también son la leyenda
	local x = -16
	for i = #TRAMOS, 1, -1 do
		local t = TRAMOS[i]
		local b = Nueva(t[1], t[2], t[2] == "O" and "suave" or t[2])
		local p = E.Punto(b, 8, t[2])
		p:SetPoint("LEFT", 4, 0)
		b.letra:ClearAllPoints()
		b.letra:SetPoint("LEFT", 17, 0)
		b.letra:SetText(t[1] .. " ↓")
		local ancho = math.ceil(b.letra:GetStringWidth()) + 23
		b:SetWidth(ancho)
		b:SetPoint("TOPRIGHT", x, -77)
		x = x - ancho - 4
	end
	local t = Texto(padre, 11, "suave")
	t:SetPoint("TOPRIGHT", x - 4, -83)
	t:SetText("Ordenar por")
	local que = Texto(padre, 11, "suave")
	que:SetPoint("TOPLEFT", 16 + X_BARRA, -118)
	que:SetText("Qué se ha llevado")
	padre.rotulosReparto = { t, que }
	return l
end

local function Cabeceras(padre, columnas)
	local l = {}
	local x = X0 + 18 + 44
	for _, c in ipairs(columnas) do
		local t = Texto(padre, 11, "suave", false, c[2])
		t:SetPoint("TOPLEFT", x, -186)
		t:SetText(c[1])
		l[#l + 1] = t
		x = x + c[2] + 8
	end
	return l
end

-- ---------------------------------------------------------------------------------------
-- Crear la ventana
-- ---------------------------------------------------------------------------------------
-- Un fondo liso en parte de la ventana; la esquina que toca la de fuera va redonda
local function Zona(padre, color, x1, y1, x2, y2, esquinas)
	local z = CreateFrame("Frame", nil, padre)
	z:SetPoint("TOPLEFT", x1, y1)
	z:SetPoint("BOTTOMRIGHT", padre, "BOTTOMLEFT", x2, y2)
	E.Redondo(z, color, 7, "BACKGROUND", 0, 0, esquinas or "ninguna")
	z:SetFrameLevel(padre:GetFrameLevel())
	return z
end
local function Vertical(padre, x, y)
	local t = padre:CreateTexture(nil, "ARTWORK")
	t:SetColorTexture(unpack(E.COLOR.linea))
	t:SetPoint("TOPLEFT", x, y)
	t:SetPoint("BOTTOMLEFT", x, 1)
	t:SetWidth(1)
	return t
end

-- Tu marca en el objeto elegido, con las reglas de la web. En una línea hasta que se pulsa «Cambiar».
local ALTO_CORTO, ALTO_EDITOR, ALTO_MANOS = 52, 130, 32
local PRIORIDAD = 3 -- la de una mejora recién marcada, como en la web
local function CrearEditor(f)
	local e = CreateFrame("Frame", nil, f)
	e:SetPoint("BOTTOMLEFT", X3, 1)
	e:SetPoint("BOTTOMRIGHT", -1, 1)
	e:SetHeight(ALTO_CORTO)
	E.Redondo(e, "panel", 7, "BACKGROUND", 0, 0, "BD")
	local raya = e:CreateTexture(nil, "ARTWORK")
	raya:SetColorTexture(unpack(E.COLOR.linea))
	raya:SetPoint("TOPLEFT")
	raya:SetPoint("TOPRIGHT")
	raya:SetHeight(1)
	-- Una línea: qué has marcado y, debajo, si está en la web y qué dice Wowhead
	local r = CreateFrame("Frame", nil, e)
	r:SetAllPoints()
	r.clase = r:CreateTexture(nil, "ARTWORK")
	r.clase:SetSize(28, 28)
	r.clase:SetPoint("LEFT", 14, 0)
	r.marca = Texto(r, 13, "texto", false, 360)
	r.marca:SetPoint("TOPLEFT", 54, -10)
	r.estado = Texto(r, 11, "suave", false, 360)
	r.estado:SetPoint("BOTTOMLEFT", 54, 9)
	e.cambiar = E.Boton(r, "Cambiar", 84, 30)
	e.cambiar:SetPoint("RIGHT", -14, 0)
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
	e.listo:SetPoint("TOPRIGHT", -14, -6)
	e.listo:SetScript("OnClick", function()
		e.GuardarNota()
		editando = false
		ns.Pintar()
	end)
	e.estado = Texto(c, 11, "texto", false, 494)
	e.estado:SetWordWrap(true)
	e.estado:SetMaxLines(2)
	e.estado:SetPoint("TOPLEFT", 16, -97)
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
		B = Boton("BiS", 16, 46, function() ns.Marcar(elegidoBotin, elegidaMano, "B") end),
		M = Boton("Mejora mayor", 65, 94, Mejora("M")),
		m = Boton("Mejora menor", 162, 94, Mejora("m")),
	}
	-- La elegida, con el color de su marca en toda la ventana
	for est, b in pairs(e.marcas) do b.marca = est end
	-- Un patrón no es BiS ni mejora: se necesita o no. En la web queda como Mejora mayor, P1.
	e.necesito = Boton("Lo necesito", 16, 110, function() ns.Marcar(elegidoBotin, elegidaMano, "M", 1) end)
	e.necesito.marca = "M"
	e.prioTxt = Texto(c, 12, "suave")
	e.prioTxt:SetPoint("TOPLEFT", 268, -40)
	e.prios = {}
	for p = 1, 5 do
		e.prios[p] = Boton(tostring(p), 326 + (p - 1) * 25, 23, function(w) ns.Marcar(elegidoBotin, elegidaMano, w.e, p) end)
	end
	e.quitar = Boton("Quitar", 456, 54, function() ns.Marcar(elegidoBotin, elegidaMano, "X") end)

	-- Las armas de una mano se marcan mano por mano
	e.manos = {}
	for i, mano in ipairs({ "P", "S" }) do
		local b = E.Boton(e, "", 245, 26)
		b:SetPoint("TOPLEFT", 16 + (i - 1) * 249, -35)
		b:SetScript("OnClick", function()
			e.GuardarNota()
			elegidaMano = mano
			ns.Pintar()
		end)
		e.manos[mano] = b
	end

	-- La nota para los oficiales: se guarda sola con Intro, Esc, al elegir otro objeto o al cerrar
	local n = E.Buscador(c, 494, "", function() end)
	n:SetHeight(26)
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
local ALTO_FOTO = 96
-- «Recibido»: con el botón de decir que ese objeto se lo pasaste a otro
local function FilaRecibido(cont)
	local f = FilaDer(COL_RECIBIDO)(cont)
	f.pase = E.Boton(f, "Lo pasé", 74, 24)
	f.pase:SetPoint("RIGHT", -6, 0)
	return f
end

-- El recuadro «¿A quién se lo pasaste?», encima de la ventana
local MAX_GENTE = 60
local function CrearPase(f)
	local tapa = CreateFrame("Button", nil, f) -- apaga lo de detrás; un clic fuera lo cierra
	tapa:SetPoint("TOPLEFT", 0, -ARRIBA)
	tapa:SetPoint("BOTTOMRIGHT")
	tapa:SetFrameLevel(f:GetFrameLevel() + 60)
	local negro = tapa:CreateTexture(nil, "BACKGROUND")
	negro:SetAllPoints()
	negro:SetColorTexture(0, 0, 0, 0.6)
	tapa:Hide()
	local p = CreateFrame("Frame", nil, tapa)
	p:SetSize(400, 430)
	p:SetPoint("CENTER")
	p:EnableMouse(true)
	E.Caja(p, "panel", "claro", 6)
	local t = Texto(p, 15, "blanco", true)
	t:SetPoint("TOPLEFT", 18, -16)
	t:SetText("¿A quién se lo pasaste?")
	p.icono = E.Icono(p, 26)
	p.icono:SetPoint("TOPLEFT", 18, -44)
	p.nombre = Texto(p, 13, "texto", true, 320)
	p.nombre:SetPoint("TOPLEFT", 54, -50)
	p.buscar = E.Buscador(p, 364, "Escribe su nombre", function(texto)
		p.filtro = ns.Plano(texto):gsub("^%s+", ""):gsub("%s+$", "")
		if p.o then p:Pintar() end
	end)
	p.buscar:SetPoint("TOPLEFT", 18, -82)
	p.lista = E.Lista(p, 30, function(cont)
		local b = CreateFrame("Button", nil, cont)
		E.Luz(b)
		b.clase = b:CreateTexture(nil, "ARTWORK")
		b.clase:SetSize(20, 20)
		b.clase:SetPoint("LEFT", 6, 0)
		b.letra = Texto(b, 13, "texto", true, 300)
		b.letra:SetPoint("LEFT", 34, 0)
		return b
	end)
	p.lista.sf:SetPoint("TOPLEFT", 16, -118)
	p.lista.sf:SetPoint("BOTTOMRIGHT", -14, 92)
	p.nadie = Texto(p, 12, "suave", false, 350)
	p.nadie:SetPoint("TOPLEFT", 24, -128)
	local pie = Texto(p, 11, "suave", false, 364)
	pie:SetWordWrap(true)
	pie:SetPoint("BOTTOMLEFT", 18, 52)
	pie:SetText("Un oficial de botín lo confirma en la web: deja de constar como tuyo y pasa a quien lo tiene.")
	local function Cerrar()
		p.o = nil
		tapa:Hide()
	end
	local function Decir(quien)
		if ns.DecirPase(p.o, quien) then
			ns.Avisar(quien and "apuntado: " .. (quien == "?" and "se lo pasaste a otro" or "se lo pasaste a " .. quien) .. ". " .. ns.ComoSubir():gsub("^%l", string.upper)
				or "borrado. Si ya había llegado a la web, un oficial lo descarta en Panel › Botín.")
		end
		Cerrar()
		ns.Pintar()
	end
	p.olvido = E.Boton(p, "No me acuerdo", 112, 28)
	p.olvido:SetPoint("BOTTOMLEFT", 18, 14)
	p.olvido:SetScript("OnClick", function() Decir("?") end)
	p.quitar = E.Boton(p, "No lo pasé", 100, 28)
	p.quitar:SetPoint("BOTTOMLEFT", 138, 14)
	p.quitar:SetScript("OnClick", function() Decir(nil) end)
	p.cancelar = E.Boton(p, "Cancelar", 90, 28)
	p.cancelar:SetPoint("BOTTOMRIGHT", -18, 14)
	p.cancelar:SetScript("OnClick", Cerrar)
	tapa:SetScript("OnClick", Cerrar)
	tapa:SetScript("OnHide", function() p.o = nil end)
	function p:Pintar()
		local n = 0
		for _, g in ipairs(self.gente) do
			if n < MAX_GENTE and ((self.filtro or "") == "" or ns.Plano(g.n):find(self.filtro, 1, true)) then
				n = n + 1
				local b = self.lista:Fila(n)
				IconoClase(b.clase, g.clase)
				b.letra:SetText(TextoNombre(g.n, g.clase))
				b:SetScript("OnClick", function() Decir(g.n) end)
			end
		end
		self.lista:Fin(n)
		self.nadie:SetText(n == 0 and "Nadie se llama así en la hermandad ni en la banda." or "")
	end
	function p:Abrir(o)
		self.o, self.gente = o, ns.Gente()
		IconoObjeto(self.icono, o.id)
		self.nombre:SetText(o.id and ns.Nombre(o.id) or o.nombre)
		self.quitar:SetShown(ns.PaseDe(o) ~= nil)
		self.filtro = ""
		self.buscar:SetText("")
		tapa:Show()
		self.lista:Ir(0)
		self:Pintar()
	end
	p.tapa = tapa
	return p
end

local function CrearBotin(f)
	local b = CreateFrame("Frame", nil, f)
	b:SetPoint("TOPLEFT", 0, -ARRIBA)
	b:SetPoint("BOTTOMRIGHT")
	Zona(b, "lado", 1, 0, X2 - 1, 1, "BI")
	Vertical(b, X2 - 1, 0)
	Vertical(b, X3 - 1, 0)
	b.nav = E.Lista(b, FILA_NAV, FilaNav)
	b.nav.margen = 6 -- la barra, si hace falta, va en el hueco de la derecha
	b.nav.sf:SetPoint("TOPLEFT", 8, -8)
	b.nav.sf:SetPoint("BOTTOMRIGHT", b, "BOTTOMLEFT", X2 - 2, 4)

	-- Encima de los objetos, si ha caído botín: de quién, y la vuelta a la lista entera
	b.caido = Texto(b, 12, "plata", true, 236)
	b.caido:SetPoint("TOPLEFT", X2 + 14, -52)
	b.todo = E.Boton(b, "Ver todo", 82, 24)
	b.todo:SetPoint("TOPLEFT", X3 - 94, -46)
	b.todo:SetScript("OnClick", function()
		listaBotin, jefeBotin = nil, nil
		IrA(elegidoRaid, elegidoJefe, elegidoBotin)
		ns.Pintar()
	end)
	-- Qué es cada número de los objetos
	local l = CreateFrame("Frame", nil, b)
	l:SetSize(X3 - X2, 16)
	local cuantos = Texto(l, 11, "suave")
	cuantos:SetPoint("LEFT", 17, 0)
	cuantos:SetText("Cuántos lo piden")
	local x = -23
	for _, k in ipairs({ "m", "M", "B" }) do
		local t = Texto(l, 11, k)
		t:SetText(CORTO[k])
		t:SetPoint("RIGHT", x, 0)
		local p = E.Punto(l, 8, k)
		p:SetPoint("RIGHT", t, "LEFT", -5, 0)
		x = x - math.ceil(t:GetStringWidth()) - 24
	end
	b.leyenda = l
	b.objetos = E.Lista(b, FILA_BOTIN, FilaBotin)

	-- El objeto elegido, sobre la foto de su raid
	b.foto = b:CreateTexture(nil, "BACKGROUND", nil, 1)
	b.foto:SetPoint("TOPLEFT", X3, 0)
	b.foto:SetPoint("TOPRIGHT", -1, 0)
	b.foto:SetHeight(ALTO_FOTO)
	b.foto:SetTexCoord(0, 1, 0.13, 0.87)
	local tapa = b:CreateTexture(nil, "BACKGROUND", nil, 2)
	tapa:SetColorTexture(0.071, 0.047, 0.063, 1)
	tapa:SetPoint("TOPLEFT", X3, 0)
	tapa:SetSize(120, ALTO_FOTO)
	local sombra = E.Imagen(b, "degradado-h", { 0.071, 0.047, 0.063, 1 }, "BACKGROUND", 2)
	sombra:SetPoint("TOPLEFT", X3 + 120, 0)
	sombra:SetPoint("TOPRIGHT", -1, 0)
	sombra:SetHeight(ALTO_FOTO)
	local velo = b:CreateTexture(nil, "BACKGROUND", nil, 3)
	velo:SetColorTexture(0.071, 0.047, 0.063, 0.25)
	velo:SetPoint("TOPLEFT", X3, 0)
	velo:SetPoint("TOPRIGHT", -1, 0)
	velo:SetHeight(ALTO_FOTO)
	b.icono = E.Icono(b, 54, 2)
	b.icono:SetPoint("TOPLEFT", X3 + 18, -21)
	b.nombre = Texto(b, 18, "texto", true)
	b.nombre:SetPoint("TOPLEFT", X3 + 88, -26)
	b.detalle = Texto(b, 12, "plata")
	b.detalle:SetPoint("TOPLEFT", X3 + 88, -53)
	for _, t in ipairs({ b.nombre, b.detalle }) do
		t:SetShadowColor(0, 0, 0, 1)
		t:SetShadowOffset(1, -1)
	end
	local zona = CreateFrame("Button", nil, b)
	zona:SetPoint("TOPLEFT", b.icono)
	zona:SetPoint("BOTTOMRIGHT", b.icono)
	zona:SetScript("OnEnter", function(self)
		self.id = elegidoBotin
		TooltipObjeto(self)
	end)
	zona:SetScript("OnLeave", function() GameTooltip:Hide() end)
	zona:SetScript("OnClick", function() if elegidoBotin and IsModifiedClick("CHATLINK") then ns.Enlazar(elegidoBotin) end end)
	b.anunciar = E.Boton(b, "Anunciar en la banda", 148, 30, "principal")
	b.anunciar:SetPoint("TOPRIGHT", -15, -33)
	b.anunciar:SetScript("OnClick", function() ns.Anunciar() end)
	-- Lo que saldrá en el chat se lee antes de mandarlo
	b.anunciar:SetScript("OnEnter", function(self)
		GameTooltip:SetOwner(self, "ANCHOR_BOTTOMRIGHT")
		GameTooltip:AddLine("Se enviará al chat:")
		GameTooltip:AddLine((TextoAnuncio(elegidoBotin)), 1, 1, 1, true)
		GameTooltip:Show()
	end)
	b.anunciar:SetScript("OnLeave", function() GameTooltip:Hide() end)
	E.Raya(b, X3, -ALTO_FOTO, ANCHO - X3 - 1)
	b.cab = {}
	for k, c in ipairs(COL_PIDE) do
		local t = Texto(b, 11, "suave", false, c[3], c[4])
		t:SetPoint("TOPLEFT", X3 + (k == 1 and 14 or c[2]), -ALTO_FOTO - 9)
		t:SetText(c[1])
		b.cab[k] = t
	end
	b.piden = E.Lista(b, 26, FilaPide)
	b.aviso = Texto(b, 13, "suave", false, 470)
	b.aviso:SetWordWrap(true)
	b.aviso:SetSpacing(4)

	-- La primera vez: con qué especialización se mira el BiS de Wowhead
	local p = CreateFrame("Frame", nil, b)
	p:SetPoint("TOPLEFT", X3 + 12, -ALTO_FOTO - 8)
	p:SetPoint("TOPRIGHT", -13, -ALTO_FOTO - 8)
	p:SetHeight(66)
	E.Caja(p, "panel", "borde", 6)
	local pt = Texto(p, 12, "texto")
	pt:SetPoint("TOPLEFT", 12, -10)
	-- Con el nombre y la clase: quien tiene varios personajes ve con cuál está mirando
	local suClase, miClase = UnitClass("player")
	local miNombre = (ns.Identidad() or ""):match("^%S+")
	pt:SetText((miNombre and suClase and "Estás con " .. TextoNombre(miNombre, miClase) .. " (" .. suClase .. "). " or "")
		.. "Tu especialización, para el BiS de Wowhead:")
	local function Elegir(id)
		return function()
			ns.ElegirSpec(id)
			ns.Pintar()
		end
	end
	for i, s in ipairs(ns.Specs(miClase)) do
		local t = E.Boton(p, s.nombre, 94, 24)
		t:SetPoint("BOTTOMLEFT", 12 + (i - 1) * 98, 9)
		t:SetScript("OnClick", Elegir(s.id))
	end
	local no = E.Boton(p, "Ahora no", 74, 24)
	no:SetPoint("BOTTOMRIGHT", -9, 9)
	no:SetScript("OnClick", Elegir("no"))
	b.pregunta = p
	return b
end

-- La pestaña «Jugadores»: la lista a la izquierda y la ficha del elegido
local FICHA = { { "asist", "asistencia" }, { "mes", "este mes" }, { "total", "recibido" }, { "pide", "pide" } }
local function CrearFicha(f)
	local j = CreateFrame("Frame", nil, f)
	j:SetPoint("TOPLEFT", 0, -ARRIBA)
	j:SetPoint("BOTTOMRIGHT")
	Zona(j, "lado", 1, 0, X0 - 1, 1, "BI")
	Vertical(j, X0 - 1, 0)
	local brillo = E.Imagen(j, "degradado-v", { 0.227, 0.106, 0.145, 0.75 }, "BACKGROUND", 1)
	brillo:SetPoint("TOPLEFT", X0, 0)
	brillo:SetPoint("TOPRIGHT", -1, 0)
	brillo:SetHeight(110)
	brillo:SetTexCoord(0, 1, 1, 0) -- de arriba abajo
	E.Raya(j, X0 + 18, -112, ANCHO - X0 - 36)
	j.datos = {}
	for i, d in ipairs(FICHA) do
		local x = -18 - (i - 1) * 72
		local n = Texto(j, 17, "blanco", true, 66, "RIGHT")
		n:SetPoint("TOPRIGHT", x, -16)
		local t = Texto(j, 11, "suave", false, 66, "RIGHT")
		t:SetPoint("TOPRIGHT", x, -38)
		t:SetText(d[2])
		j.datos[d[1]] = n
	end
	return j
end

-- La pestaña «Sincronización»: una tarjeta por asunto
local TARJETAS = { { "Wishlist de la hermandad", 1, 1 }, { "Tu personaje en la web", 2, 1 }, { "Tus marcas", 1, 2 }, { "Entre addons", 2, 2 } }
local ATAJOS = { { "/dotf", "Abrir esta ventana" }, { "Alt + clic en un objeto", "Quién lo pide" }, { "Mayús + clic en un objeto", "Enlazarlo en el chat" },
	{ "/dotf ajustes", "Qué hace el addon y qué no" }, { "/dotf minimapa", "Enseñar u ocultar el botón del minimapa" }, { "/dotfsync", "Resumen de la captura en el chat" } }
local function CrearSync(f)
	local s = CreateFrame("Frame", nil, f)
	s:SetPoint("TOPLEFT", 0, -ARRIBA)
	s:SetPoint("BOTTOMRIGHT")
	s.tarjetas = {}
	local ancho, alto = (ANCHO - 32 - 12) / 2, 150
	local function Tarjeta(titulo, x, y, w, h)
		local t = CreateFrame("Frame", nil, s)
		t:SetSize(w, h)
		t:SetPoint("TOPLEFT", x, y)
		E.Caja(t, "panel", "linea", 6)
		t.titulo = Texto(t, 14, "blanco", true)
		t.titulo:SetPoint("TOPLEFT", 16, -14)
		t.titulo:SetText(titulo)
		return t
	end
	for i, d in ipairs(TARJETAS) do
		local t = Tarjeta(d[1], 16 + (d[2] - 1) * (ancho + 12), -16 - (d[3] - 1) * (alto + 12), ancho, alto)
		t.titulo:SetPoint("TOPLEFT", 32, -14)
		t.punto = E.Punto(t, 8, "bien")
		t.punto:SetPoint("TOPLEFT", 16, -18)
		t.lado = Texto(t, 11, "suave", false, 200, "RIGHT")
		t.lado:SetPoint("TOPRIGHT", -16, -16)
		t.grande = Texto(t, 20, "blanco", true, ancho - 32)
		t.grande:SetPoint("TOPLEFT", 16, -40)
		t.texto = Texto(t, 12, "plata", false, ancho - 32)
		t.texto:SetWordWrap(true)
		t.texto:SetJustifyV("TOP")
		t.texto:SetSpacing(3)
		t.texto:SetMaxLines(5)
		t.texto:SetPoint("TOPLEFT", 16, -70)
		s.tarjetas[i] = t
	end
	s.recargar = E.Boton(s.tarjetas[3], "Recargar ahora", 124, 28, "principal")
	s.recargar:SetPoint("BOTTOMRIGHT", -14, 14)
	s.recargar:SetScript("OnClick", function() (C_UI and C_UI.Reload or ReloadUI)() end)
	local a = Tarjeta("Atajos", 16, -16 - 2 * (alto + 12), ANCHO - 32, 112)
	for i, d in ipairs(ATAJOS) do
		local col, fila = math.floor((i - 1) / 3), (i - 1) % 3
		local k = Texto(a, 12, "aviso")
		k:SetPoint("TOPLEFT", 16 + col * (ancho + 12), -40 - fila * 21)
		k:SetText(d[1])
		local t = Texto(a, 12, "plata")
		t:SetPoint("TOPLEFT", 180 + col * (ancho + 12), -40 - fila * 21)
		t:SetText(d[2])
	end
	return s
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
	E.Caja(f, "fondo", "ventana", 8)

	-- Cabecera: logo, nombre, dónde estás, las pestañas, fecha de la wishlist y cerrar
	local cab = E.Imagen(f, "cabecera", nil, "BACKGROUND", 2)
	cab:SetPoint("TOPLEFT", 1, -1)
	cab:SetPoint("TOPRIGHT", -1, -1)
	cab:SetHeight(ARRIBA - 2)
	local raya = E.Raya(f, 1, 1 - ARRIBA, ANCHO - 2)
	raya:SetColorTexture(unpack(E.COLOR.ventana))
	local logo = f:CreateTexture(nil, "ARTWORK")
	logo:SetTexture("Interface\\AddOns\\DotFSync\\Media\\logo-128")
	logo:SetSize(46, 46)
	logo:SetPoint("TOPLEFT", 14, -9)
	local titulo = Texto(f, 15, "blanco", true)
	titulo:SetPoint("TOPLEFT", 70, -16)
	titulo:SetText("Darkness of the Fallen")
	f.titulo = Texto(f, 11, "suave")
	f.titulo:SetPoint("TOPLEFT", 70, -36)
	f.fecha = Texto(f, 11, "suave") -- sin ancho fijo ni pastilla: así llegó a no verse
	f.fecha:SetPoint("TOPRIGHT", -52, -25)
	f.punto = E.Punto(f, 8, "bien")
	f.punto:SetPoint("RIGHT", f.fecha, "LEFT", -7, 0)
	local cerrar = CreateFrame("Button", nil, f)
	cerrar:SetSize(32, 32)
	cerrar:SetPoint("TOPRIGHT", -9, -16)
	E.Luz(cerrar)
	local equis = Texto(cerrar, 22, "suave")
	equis:SetPoint("CENTER")
	equis:SetText("×")
	cerrar:SetScript("OnClick", function() f:Hide() end)

	f.pestanas = {}
	local x = 254
	for i, p in ipairs({ { "Botín", "botin" }, { "Jugadores", "jugador" }, { "Reparto", "reparto" }, { "Sincronización", "sync" }, { "Ajustes", "ajustes" } }) do
		local b = E.Pestana(f, p[1])
		b:SetPoint("TOPLEFT", x, -1)
		b.clave = p[2]
		b:SetScript("OnClick", function(self)
			if modo ~= self.clave then LimpiarBusqueda() end
			modo = self.clave
			ns.Pintar()
		end)
		x = x + b:GetWidth()
		f.pestanas[i] = b
	end

	f.jug = CrearFicha(f)
	-- Izquierda
	f.buscar = E.Buscador(f, IZQ, "Buscar", function(texto)
		filtro = ns.Plano(texto):gsub("^%s+", ""):gsub("%s+$", "")
		ns.Pintar()
	end)
	f.izq = E.Lista(f, FILA_IZQ, FilaIzq)
	-- Por encima del fondo de la columna
	f.buscar:SetFrameLevel(f:GetFrameLevel() + 5)
	f.izq.sf:SetFrameLevel(f:GetFrameLevel() + 5)
	f.izq.sf:SetPoint("TOPLEFT", 8, -ARRIBA - 46)
	f.izq.sf:SetPoint("BOTTOMRIGHT", f, "BOTTOMLEFT", X0 - 5, 6)

	-- Derecha: cabecera del elegido
	f.icono = f.jug:CreateTexture(nil, "ARTWORK")
	f.icono:SetSize(50, 50)
	f.icono:SetPoint("TOPLEFT", X0 + 18, -14)
	f.nombre = Texto(f.jug, 18, "texto", true, 380)
	f.nombre:SetPoint("TOPLEFT", X0 + 82, -18)
	f.detalle = Texto(f.jug, 12, "suave", false, 396)
	f.detalle:SetPoint("TOPLEFT", X0 + 82, -44)
	f.chk = E.Casilla(f, "Solo los de la banda")
	f.chk:SetScript("OnClick", function(self)
		ns.Poner("soloBanda", not self:GetChecked())
		ns.Pintar()
	end)

	-- Derecha: tablas
	f.cabJugador = Cabeceras(f, COL_JUGADOR)
	f.derJugador = E.Lista(f, FILA_DER, FilaDer(COL_JUGADOR))
	f.cabRecibido = Cabeceras(f, COL_RECIBIDO)
	f.derRecibido = E.Lista(f, FILA_DER, FilaRecibido)
	f.cabBis = Cabeceras(f, COL_BIS)
	f.derBis = E.Lista(f, FILA_DER, FilaDer(COL_BIS))
	for _, l in ipairs({ f.derJugador, f.derRecibido, f.derBis }) do
		l.sf:SetPoint("TOPLEFT", X0 + 18, -206)
		l.sf:SetPoint("BOTTOMRIGHT", -10, 34)
	end
	f.vistas = {}
	for i, k in ipairs({ "wishlist", "recibido", "wowhead" }) do
		local b = E.Pestana(f.jug, "", 32, 12)
		if i == 1 then b:SetPoint("TOPLEFT", X0 + 18, -80) else b:SetPoint("LEFT", f.vistas[i - 1], "RIGHT", 2, 0) end
		b.vista = k
		b:SetScript("OnClick", function(self) vista = self.vista ns.Pintar() end)
		f.vistas[i] = b
	end
	f.cabReparto = CabecerasReparto(f)
	f.tabla = E.Lista(f, FILA_REPARTO, FilaReparto)
	f.tabla.sf:SetPoint("TOPLEFT", 16, -140)
	f.tabla.sf:SetPoint("BOTTOMRIGHT", -8, 6)
	f.bot = CrearBotin(f)
	f.editor = CrearEditor(f.bot)
	f.vacio = Texto(f, 13, "suave", false, ANCHO - X0 - 60)
	f.vacio:SetWordWrap(true)
	f.vacio:SetPoint("TOPLEFT", X0 + 24, -226)
	f.pie = Texto(f, 11, "suave", false, ANCHO - X0 - 36)
	f.pie:SetPoint("BOTTOMLEFT", X0 + 18, 12)

	f.pase = CrearPase(f)
	f.sync = CrearSync(f)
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
			b.marca = suya and ns.ESTADOS[suya.e] and suya.e or "N"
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
		texto = w.puesto and "Ya lo tienes: lo llevas puesto." or "Ya lo tienes, según la web."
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
	local _, miClase = UnitClass("player")
	IconoClase(e.resumen.clase, miClase)
	e.resumen.marca:SetText(SUAVE .. "Tu marca:|r " .. (g.e and TextoMarca(g, oficio) .. (g.dos and " ×2" or "") or "sin marcar"))
	local resto = texto:gsub("^No lo tienes marcado%.%s*", "")
	e.resumen.estado:SetText(resto)
	e.resumen.marca:ClearAllPoints()
	if resto == "" then e.resumen.marca:SetPoint("LEFT", 54, 0) else e.resumen.marca:SetPoint("TOPLEFT", 54, -10) end
	e.cambiar:SetText(g.e and "Cambiar" or "Marcar")
end

-- Columna 1
local function PintarNav(raids)
	local i = 0
	-- Lo primero, si ha caído algo esta noche: todo junto, para repartirlo al final
	local caido = ns.Caido()
	if #caido > 0 then
		i = 1
		local b = v.bot.nav:Fila(i, 40)
		b.raid, b.jefeId = nil, nil
		b:EsRaid(false)
		b.aro:SetShown(false)
		b.icono:SetTexture("Interface\\Icons\\INV_Misc_Bag_10")
		b.icono:SetTexCoord(0.07, 0.93, 0.07, 0.93)
		local n = 0
		for _, x in ipairs(caido) do n = n + x.n end
		b.jefe:SetText("Todo lo caído · " .. n)
		b:Elegir(listaBotin == TODO and filtro == "")
		b:SetScript("OnClick", function() ns.AbrirCaido() end)
	end
	for _, raid in ipairs(raids) do
		i = i + 1
		local abierta = raid == raidAbierta
		local b = v.bot.nav:Fila(i, FILA_RAID)
		b.raid, b.jefeId = raid, nil
		b:EsRaid(true)
		b.sel:SetShown(false)
		b:Raid(FOTOS[raid.id], abierta)
		b.cuenta:SetText(raid.id ~= "otros" and #raid.jefes .. (#raid.jefes == 1 and " jefe" or " jefes") or "")
		b.titulo:SetText(raid.corto)
		b.titulo:SetTextColor(unpack(E.COLOR[abierta and "blanco" or "plata"]))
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
			j:Elegir(jefe == elegidoJefe and filtro == "" and listaBotin ~= TODO)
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
	elseif listaBotin == TODO then
		for _, x in ipairs(ns.Caido()) do
			local info = ns.DelBotin(x.id)
			local o = { x.id, "", 4, "" }
			for _, y in ipairs(info and info.jefe.objetos or {}) do if y[1] == x.id then o = y end end
			l[#l + 1] = { o, info and info.jefe or { nombre = x.jefe }, caido = x }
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
		local b = v.bot.objetos:Fila(i, x.rotulo and 30)
		local o = x[1]
		local id = o and o[1]
		b.id = id
		E.VerIcono(b.icono, o ~= nil)
		b:Cuantos(completo and x.piden or {})
		b:Lado()
		b.rotulo:SetText(x.rotulo or "")
		b:EnableMouse(o ~= nil)
		b:SetAlpha(completo and o and #x.piden == 0 and x ~= elegido and 0.6 or 1)
		b.sel:SetShown(x == elegido)
		if not o then
			b.nombre:SetText("")
			b.tipo:SetText("")
		else
			IconoObjeto(b.icono, id)
			b.nombre:SetText((x.caido and x.caido.n > 1 and x.caido.n .. "× " or "") .. ns.Nombre(id))
			local w = ns.MiDeseo(id)
			local rango = ns.MiBis(id)
			local partes = {}
			if completo and w and w.e and not w.tiene then partes[1] = ns.ESTADOS[w.e].color .. "Tuyo|r" end
			if x.caido and #x.caido.para > 0 then partes[#partes + 1] = PLATA .. "Para " .. table.concat(x.caido.para, ", ") .. "|r" end
			if (filtro ~= "" or x.caido) and x[2].nombre ~= "" then partes[#partes + 1] = x[2].nombre end
			if rango then partes[#partes + 1] = (rango == 1 and PLATA or SUAVE) .. "Wowhead: " .. ns.RANGOS[rango] .. "|r" end
			if o[4] ~= "" and not x.caido then partes[#partes + 1] = o[4] end
			b:Tipo(table.concat(partes, " · "))
			if not completo then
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
	local n, seguida = 0, false -- seguida: la de encima también es una persona
	local function Fila(alto)
		n = n + 1
		local f = lista:Fila(n, alto)
		f.clave = nil
		for _, x in ipairs({ f.fondo, f.linea, f.clase, f.caja, f.banda }) do x:SetShown(false) end
		f.asist:Quitar()
		f.grupo:SetText("")
		f.nota:SetText("")
		for _, t in ipairs(f.c) do t:SetText("") end
		f:EnableMouse(false)
		return f
	end
	-- e: su color (B, M, m); sin él, gris
	local function Grupo(texto, e)
		local f = Fila(34)
		f.grupo:SetText(texto)
		f.banda:Show()
		f.banda:SetVertexColor(unpack(E.COLOR[e and "fondo" .. e or "alto"]))
		seguida = false
	end
	local function Persona(c)
		local f = Fila(35)
		local fuera = not c.dentro
		local gris, fin = fuera and SUAVE or "", fuera and "|r" or ""
		f.linea:SetShown(seguida)
		seguida = true
		f.fondo:SetShown(c.clave == yo)
		f.clase:Show()
		IconoClase(f.clase, c.clase)
		f.clase:SetAlpha(fuera and 0.5 or 1)
		-- El que no está en la banda sale en gris y lo dice
		local r = d.raiders[c.clave]
		f.c[1]:SetText(TextoNombre(r and r.entero or c.n, c.clase, fuera) .. (fuera and SUAVE .. " · fuera|r" or ""))
		local prioridad = c.e and c.e ~= "B" and not c.tiene
		f.caja:SetShown(prioridad)
		f.c[2]:SetText(prioridad and gris .. c.p .. fin or "")
		if otros then
			local rango, spec = ns.BisDe(c.clave, id)
			f.c[3]:SetText(rango and TextoRango(rango) or SUAVE .. (not spec and "Sin especializ." or next(spec.bis) and "No está" or "Sin datos") .. "|r")
		end
		f.asist:Poner(c.asist, fuera)
		f.c[5]:SetText(gris .. (c.botin or "—") .. fin)
		if c.nota then
			f.nota:SetText(c.nota)
			lista:Alto(n, 36 + math.ceil(f.nota:GetStringHeight() or 14))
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
			Grupo(ns.ESTADOS[e].color .. ns.ESTADOS[e].texto .. " · " .. #grupo .. "|r", e)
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
	b.leyenda:SetShown(completo)
	b.leyenda:SetPoint("TOPLEFT", X2, caido and -76 or -46)
	b.caido:SetShown(caido)
	b.todo:SetShown(caido)
	b.caido:SetText(listaBotin == TODO and "Todo lo caído en la raid" or jefeBotin and "Ha caído de " .. jefeBotin or "Lo que ha caído")
	b.objetos.sf:SetPoint("TOPLEFT", X2 + 8, (caido and -76 or -46) - (completo and 19 or 0))
	local banda = IsInRaid() or IsInGroup()
	v.chk:SetShown(completo and banda)
	b.objetos.sf:SetPoint("BOTTOMRIGHT", b, "BOTTOMLEFT", X3 - 1, completo and banda and 40 or 4)

	local elegido = PintarObjetos(ObjetosDe(raids, completo), completo)
	llevar = false
	PintarEditor(completo)
	local pregunta = ns.PreguntarSpec() and elegido ~= nil
	b.pregunta:SetShown(pregunta)
	E.VerIcono(b.icono, elegido ~= nil)
	b.foto:Hide()
	local anuncio = elegido and completo and banda and TextoAnuncio(elegidoBotin) or ""
	b.anunciar:SetShown(anuncio ~= "")
	local hecho = anunciado ~= nil and anunciado == elegidoBotin
	b.anunciar:SetText(hecho and "Anunciado" or "Anunciar en la banda")
	b.anunciar:SetEnabled(not hecho)
	b.nombre:SetWidth(ANCHO - X3 - 88 - (anuncio ~= "" and 170 or 14))
	b.detalle:SetWidth(ANCHO - X3 - 88 - (anuncio ~= "" and 170 or 14))
	local conLista = elegido ~= nil and completo
	Mostrar(b.cab, conLista and not pregunta)
	b.piden.sf:SetShown(conLista)
	b.nombre:SetText("")
	b.detalle:SetText("")
	b.aviso:SetText("")
	b.aviso:SetPoint("TOPLEFT", X3 + 16, elegido and (pregunta and -184 or -114) or -24)
	if not elegido then
		b.aviso:SetText(filtro ~= "" and "Nada coincide con «" .. v.buscar:GetText() .. "»." or "Aquí no hay nada.")
		return
	end
	local o, jefe = elegido[1], elegido[2]
	IconoObjeto(b.icono, o[1])
	b.nombre:SetText(ns.Nombre(o[1]))
	local info = ns.DelBotin(o[1]) -- buscando, el objeto puede ser de otra raid
	local foto = FOTOS[(info and info.raid or elegidoRaid).id]
	b.foto:SetShown(foto ~= nil)
	if foto then b.foto:SetTexture(E.ARTE .. foto) end
	b.detalle:SetText(o[4] .. (o[4] ~= "" and jefe.nombre ~= "" and " · " or "") .. jefe.nombre)
	if conLista then
		b.piden.sf:SetPoint("TOPLEFT", X3, pregunta and -174 or -122)
		b.piden.sf:SetPoint("BOTTOMRIGHT", v.editor, "TOPRIGHT", 0, 0)
		local n = PintarPiden(d, o[1])
		b.cab[1]:SetText(n == 1 and "1 lo pide" or n .. " lo piden")
		b.cab[3]:SetShown(ns.Op("wowheadOtros") and not pregunta)
	else
		b.aviso:SetText(d and "Lo que piden los demás solo lo ven los oficiales de botín. Aquí abajo marcas lo tuyo."
			or "Todavía no hay wishlist en el addon: mira la pestaña Sincronización. Lo que marques aquí abajo se sube igual.")
	end
end

-- Lo que se ha llevado el jugador elegido, lo último primero
local function PintarRecibido(lista)
	-- Solo lo de este personaje: el addon guarda lo del que está conectado
	local mio = ns.Op("pases") and elegidoJugador ~= nil and elegidoJugador == ns.MiClave()
	for i, o in ipairs(lista) do
		local fila = v.derRecibido:Fila(i)
		IconoObjeto(fila.icono, o.id)
		fila.c[1]:SetText(o.id and ns.Nombre(o.id) or o.nombre)
		fila:Barrow(ns.Op("marcaBarrow") and o.diez or false)
		local pase = mio and ns.PaseDe(o)
		fila.c[2]:SetText(pase and "|cffffd08a" .. (pase.otro == "?" and "Lo pasaste" or "Pasado a " .. (pase.otro:match("^%S+") or pase.otro)) .. "|r"
			or LLEVO[o.e] or SUAVE .. "No consta|r")
		fila.pase:SetShown(mio and o.t > 0)
		fila.pase:SetText(pase and "Cambiar" or "Lo pasé")
		fila.pase:SetScript("OnClick", function() v.pase:Abrir(o) end)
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
		IconoObjeto(fila.icono, o.id)
		fila.c[1]:SetText(ns.Nombre(o.id))
		fila:Barrow(EsBarrow(o.id))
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
		b.letra:SetTextColor(unpack(E.COLOR[si and (b.color == "suave" and "claro" or b.color) or b.color]))
	end
	local d, mayor = ns.Datos(), 1
	for _, j in ipairs(lista) do mayor = math.max(mayor, j.total) end
	local unidad = math.min(ANCHO_TRAMO, LARGO_BARRA / mayor)
	for i, j in ipairs(lista) do
		local fila = v.tabla:Fila(i)
		fila.clave = j.clave
		IconoClase(fila.icono, j.clase)
		fila.fondo:SetShown(i % 2 == 0)
		fila.puesto:SetText(tostring(i))
		fila.c[1]:SetText(TextoNombre(Entero(d and d.raiders[j.clave] or j), j.clase))
		fila:Barra(j, unidad)
		fila.c[6]:SetText(tostring(j.total))
		fila.c[7]:SetText(tostring(j.mes))
		fila.diez:SetText(j.diez > 0 and tostring(j.diez) or SUAVE .. "—|r")
		fila.asist:Poner(j.asist)
		fila:SetScript("OnEnter", function(self)
			local l = ns.Recibidos(self.clave)
			if #l == 0 then return end
			GameTooltip:SetOwner(self, "ANCHOR_CURSOR")
			GameTooltip:AddLine(j.n)
			for k = 1, math.min(#l, 12) do
				local o = l[k]
				GameTooltip:AddLine((LLEVO[o.e] or SUAVE .. "No consta|r") .. "  " .. (o.id and ns.Nombre(o.id) or o.nombre) .. (o.diez and TURQUESA .. "  Barrow Deeps, no cuenta|r" or ""), 1, 1, 1)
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
		b.nombre:SetText(TextoNombre(Entero(j.r), clase))
		local n, barrow = { B = 0, M = 0, m = 0 }, {}
		for _, w in ipairs(j.deseos) do
			if not w.tiene then
				n[w.e] = n[w.e] + 1
				if EsBarrow(w.id) then barrow[#barrow + 1] = w end
			end
		end
		b:Poner(n, #barrow)
		b.sub:SetText(#j.deseos == 0 and "Sin wishlist" or n.B + n.M + n.m == 0 and "Ya lo tiene todo" or #barrow > 0 and TURQUESA .. #barrow .. " de Barrow Deeps|r" or "")
		b.sel:SetShown(j.clave == elegidoJugador)
		b:SetScript("OnClick", function(self)
			elegidoJugador = self.clave
			ns.Pintar()
		end)
		b:SetScript("OnEnter", function(self)
			GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
			GameTooltip:AddLine(Entero(j.r))
			GameTooltip:AddLine("Pide: " .. TextoRecuento(n), 1, 1, 1)
			if #barrow > 0 then GameTooltip:AddLine(TURQUESA .. "De Barrow Deeps:|r") end
			for _, w in ipairs(barrow) do GameTooltip:AddLine(PASTILLA[w.e] .. ns.Nombre(w.id), 1, 1, 1) end
			GameTooltip:Show()
		end)
	end
	v.izq:Fin(#lista)

	local r = d and elegidoJugador and d.raiders[elegidoJugador]
	local deseos = elegidoJugador and ns.DeseosDe(elegidoJugador) or {}
	local recibido, llevado = ns.Recibidos(elegidoJugador)
	local _, spec = ns.BisDe(elegidoJugador)
	local bis = ns.ListaBis(spec)
	for i, t in ipairs({ "Wishlist " .. #deseos, "Recibido " .. #recibido, "Wowhead " .. #bis }) do
		v.vistas[i]:SetText(t)
		v.vistas[i]:Elegir(v.vistas[i].vista == vista)
	end
	PintarRecibido(recibido)
	PintarBis(d, bis, recibido)
	if elegidoJugador then
		local clase = r and r.clase
		IconoClase(v.icono, clase)
		v.nombre:SetText(ns.ColorClase(clase) .. (r and Entero(r) or deseos[1] and deseos[1].n or "") .. "|r")
		v.detalle:SetText((spec and spec.nombre .. " · " or "") .. TextoLlevado(llevado))
	end
	local pide = 0
	for _, w in ipairs(deseos) do if not w.tiene then pide = pide + 1 end end
	v.jug.datos.pide:SetText(tostring(pide))
	v.jug.datos.total:SetText(tostring(llevado.total))
	v.jug.datos.mes:SetText(tostring(llevado.mes))
	v.jug.datos.asist:SetText(r and r.asist and r.asist .. " %" or "—")
	v.jug.datos.asist:SetTextColor(unpack(E.COLOR[r and r.asist and r.asist < 85 and "aviso" or "blanco"]))
	for i, w in ipairs(deseos) do
		local fila = v.derJugador:Fila(i)
		local est = ns.ESTADOS[w.e]
		IconoObjeto(fila.icono, w.id)
		fila.c[1]:SetText(ns.Nombre(w.id) .. (w.nota and SUAVE .. " (nota)|r" or ""))
		fila:Barrow(EsBarrow(w.id))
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
	v.pie:SetText(vista == "wowhead" and "Guía de Wowhead del " .. ns.BIS_FECHA .. ", no lo que marca el jugador (2.ª opción: «Great»; 3.ª: «Good»). Clic en un objeto: verlo en su jefe."
		or vista == "recibido" and (elegidoJugador == ns.MiClave() and ns.Op("pases") and "Según el historial de la web. ¿Se lo diste luego a otro? Pulsa «Lo pasé»: un oficial lo confirma."
			or "Según el historial de botín de la web. " .. (llevado.diez > 0 and TURQUESA .. "Lo de Barrow Deeps no cuenta para el council.|r " or "") .. "Mayús + clic: enlazarlo en el chat.")
		or (ns.Op("marcaBarrow") and TURQUESA .. "En turquesa, lo de Barrow Deeps.|r " or "") .. "Clic en un objeto: " .. (d and d.mia and "cambiarlo" or "quién más lo pide") .. ". Mayús + clic: enlazarlo en el chat.")
end

local function Hace(stamp)
	if not stamp then return "nunca" end
	local s = time() - stamp
	if s < 90 then return "hace un momento" end
	if s < 3600 then return ("hace %d min"):format(math.floor(s / 60)) end
	if s < 86400 then return ("hace %d h"):format(math.floor(s / 3600)) end
	return date("el %d/%m a las %H:%M", stamp)
end

-- estado: el color del punto (bien, aviso, mal o suave)
local function PintarSync(s, d, motivo)
	local function Poner(i, estado, lado, grande, texto)
		local t = s.tarjetas[i]
		t.punto:SetVertexColor(unpack(E.COLOR[estado]))
		t.lado:SetText(lado)
		t.lado:SetTextColor(unpack(E.COLOR[estado == "bien" and "suave" or estado]))
		t.grande:SetText(grande)
		t.texto:SetText(texto)
	end
	-- La wishlist
	if d then
		local n = 0
		for _ in pairs(d.porJugador) do n = n + 1 end
		Poner(1, "bien", (DotFSyncWishlist and not d.de and "bajada " or "recibida ") .. Hace(d.bajada), d.nDeseos .. (d.nDeseos == 1 and " deseo" or " deseos"),
			("De %d %s. Datos de la web del %s."):format(n, n == 1 and "jugador" or "jugadores", d.fecha or "?") .. "\n"
				.. (d.de and "Te la pasó el addon de " .. d.de .. " porque eres oficial; se renueva sola."
					or d.mia and ns.QuieroEntera() and "Es solo la tuya. La de todos te llegará del addon de otro oficial que tenga el programa, cuando coincidáis."
					or DotFSyncWishlist and "El programa la vuelve a bajar cada 15 minutos; el juego la lee al hacer /reload." or "Te la pasó el addon de un oficial."))
	elseif motivo == "sin archivo" and ns.QuieroEntera() then
		Poner(1, "aviso", "esperando", "Sin wishlist", "Eres oficial: la de todos te llegará del addon de otro oficial que tenga el programa, cuando coincidáis. Tarda unos minutos.\n"
			.. "Con el programa DotFSync y tu clave la tendrías siempre al día.")
	elseif motivo == "sin archivo" then
		Poner(1, "aviso", "falta", "Sin wishlist", "Genera tu clave en la web (Mi perfil › Inventario), pégala en el programa DotFSync con «Clave…» y haz /reload.\n"
			.. "Verás la tuya; la de todos, solo los rangos que la ven en la web (oficiales de botín, líderes de raid y más).")
	else
		Poner(1, "mal", "error", "No se pudo leer", motivo or "La wishlist no se pudo leer.")
	end
	-- El personaje
	local char = ns.Personaje and ns.Personaje()
	local emisor = ns.SoyEmisor()
	if char and char.capturado then
		Poner(2, "bien", "leído " .. Hace(char.capturado), char.nombre or "?",
			(not ns.Op("banco") and "Banco: apagado en Ajustes." or char.bancoFecha and ("Banco: copia de %s."):format(Hace(char.bancoFecha))
				or "Banco: sin leer todavía. Ábrelo una vez con este personaje.")
			.. (emisor and "" or "\nEl juego solo guarda al hacer /reload o al salir; entonces el programa lo sube a Mi perfil › Inventario."))
	else
		Poner(2, "aviso", "esperando", "Sin leer todavía", "Espera unos segundos.")
	end
	-- Lo que he marcado
	local n = ns.MarcasPendientes()
	if n > 0 then
		local como = ns.ComoSubir()
		Poner(3, "aviso", "sin subir", n .. (n == 1 and " marca" or " marcas"), como:sub(1, 1):upper() .. como:sub(2))
	else
		Poner(3, "bien", "al día", "Nada por subir", "Lo que marques en «Botín» aparece aquí hasta que llega a la web.")
	end
	s.recargar:SetShown(n > 0 and DotFSyncPrograma ~= nil)
	-- Entre addons
	local l = ns.TextoCompartir(Hace)
	local recibidos = 0
	for _ in pairs(DotFSyncDB and DotFSyncDB.recibidos or {}) do recibidos = recibidos + 1 end
	if #l == 0 then
		Poner(4, "suave", "", "Sin usar", "Aquí no hace falta, o está apagado en Ajustes.")
	elseif emisor then
		Poner(4, "bien", "enviando", "Pasas tus datos", table.concat(l, "\n"))
	else
		if not ns.SoyReceptor() then return Poner(4, "bien", "guardando", "Copias de los demás", table.concat(l, "\n")) end
		Poner(4, "bien", "recibiendo", recibidos .. (recibidos == 1 and " personaje" or " personajes"), table.concat(l, "\n"))
	end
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
		if b.clave == "jugador" then b:SetText(completo and "Jugadores" or "Mi wishlist") end
		b:SetEnabled(b.clave == "sync" or b.clave == "ajustes" or b.clave == "botin" or completo or (b.clave == "jugador" and d ~= nil))
	end
	local enSync = modo == "sync"
	local enAjustes = modo == "ajustes"
	local enBotin = modo == "botin"
	local enReparto = modo == "reparto"
	local enJugador = modo == "jugador"
	if not enJugador or vista ~= "recibido" then v.pase.tapa:Hide() end
	v.titulo:SetText(enSync and "Qué se sube y qué se baja" or enAjustes and "Qué hace el addon y qué no"
		or enBotin and "Botín de raid" or enReparto and "Qué se ha llevado cada uno" or completo and "Qué pide cada uno" or "Lo que has pedido")
	v.fecha:SetText(d and ("Wishlist del " .. (d.fecha or "?")) or "|cffffd08aSin wishlist: mira Sincronización|r")
	v.punto:SetVertexColor(unpack(E.COLOR[d and "bien" or "aviso"]))
	v.buscar:SetShown(not enSync and not enAjustes)
	v.vacio:SetShown(enJugador or enReparto)
	v.izq.sf:SetShown(enJugador)
	v.jug:SetShown(enJugador)
	local otros = ns.Op("wowheadOtros")
	if not otros and vista == "wowhead" then vista = "wishlist" end
	v.bot:SetShown(enBotin)
	v.chk:SetShown(enReparto) -- en «Botín» la enseña PintarBotin, solo en grupo
	v.chk:ClearAllPoints()
	if enReparto then v.chk:SetPoint("TOPLEFT", 284, -78) else v.chk:SetPoint("BOTTOMLEFT", X2 + 14, 9) end
	v.buscar:SetPoint("TOPLEFT", enBotin and X2 + 10 or enReparto and 16 or 10, -ARRIBA - 10)
	v.buscar:SetWidth(enBotin and X3 - X2 - 20 or IZQ)
	v.buscar.pista:SetText(enBotin and (completo and "Buscar objeto, jefe o jugador" or "Buscar objeto o jefe") or "Buscar jugador")
	v.pie:SetShown(enJugador)
	v.derJugador.sf:SetShown(enJugador and vista == "wishlist")
	v.derRecibido.sf:SetShown(enJugador and vista == "recibido")
	v.derBis.sf:SetShown(enJugador and vista == "wowhead")
	Mostrar(v.vistas, enJugador)
	v.vistas[3]:SetShown(enJugador and otros)
	v.tabla.sf:SetShown(enReparto)
	Mostrar(v.rotulosReparto, enReparto)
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
			PintarSync(v.sync, d, motivo)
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

-- Todo lo que ha caído en la raid. sola: la abre la votación, no quien juega
function ns.AbrirCaido(sola)
	if #ns.Caido() == 0 then
		if not sola then ns.Avisar("todavía no hay nada apuntado de esta raid.") end
		return
	end
	if sola and v and v:IsShown() and listaBotin == TODO then return end
	v = v or Crear()
	v.editor.GuardarNota()
	LimpiarBusqueda()
	listaBotin, jefeBotin, modo = TODO, nil, "botin"
	editando, llevar = false, true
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
function ns.CaidoNuevo() Repintar() end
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
