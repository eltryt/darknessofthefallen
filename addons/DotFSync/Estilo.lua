-- DotFSync · el aspecto de la ventana: letra y controles propios, con los colores del logo (carbón, plata y carmesí).
-- Las imágenes (Media/Arte) salen de scripts/build-dotfsync-arte.py. Las esquinas redondas son un círculo blanco partido en
-- cuatro y teñido: así no hace falta ninguna función que solo tengan algunas versiones del juego.
local _, ns = ...

local E = {}
ns.E = E

E.COLOR = {
	fondo = { 0.047, 0.039, 0.051, 1 },
	lado = { 0.063, 0.051, 0.067, 1 }, -- las columnas de la izquierda
	panel = { 0.082, 0.071, 0.086, 1 },
	alto = { 0.161, 0.141, 0.169, 1 },
	boton = { 0.200, 0.165, 0.204, 1 },
	elegido = { 0.200, 0.106, 0.137, 1 },
	marcado = { 0.482, 0.165, 0.212, 1 }, -- el marco de lo elegido
	hueco = { 0.031, 0.024, 0.035, 1 },
	linea = { 0.173, 0.149, 0.180, 1 },
	fina = { 0.125, 0.106, 0.133, 1 }, -- entre filas
	borde = { 0.545, 0.525, 0.557, 1 },
	ventana = { 0.290, 0.133, 0.161, 1 }, -- el marco de fuera
	rojo = { 0.769, 0.094, 0.173, 1 }, -- lo elegido y el botón principal, con letra blanca
	claro = { 1, 0.478, 0.502, 1 }, -- el mismo rojo en marcas y marcos finos
	plata = { 0.875, 0.882, 0.902, 1 },
	blanco = { 1, 1, 1, 1 },
	texto = { 0.925, 0.925, 0.933, 1 },
	suave = { 0.682, 0.671, 0.702, 1 },
	bien = { 0.561, 0.878, 0.643, 1 },
	aviso = { 1, 0.816, 0.541, 1 },
	mal = { 1, 0.541, 0.541, 1 },
	-- Lo que pide cada uno: la letra y su fondo
	B = { 1, 0.710, 0.290, 1 }, fondoB = { 0.290, 0.204, 0.090, 1 },
	M = { 0.718, 0.651, 1, 1 }, fondoM = { 0.196, 0.169, 0.322, 1 },
	m = { 0.498, 0.753, 1, 1 }, fondom = { 0.122, 0.212, 0.298, 1 },
	O = { 0.545, 0.525, 0.557, 1 }, fondoO = { 0.161, 0.141, 0.169, 1 },
	N = { 1, 1, 1, 1 }, fondoN = { 0.200, 0.165, 0.204, 1 }, -- sin marcar
	barrow = { 0.310, 0.839, 0.773, 1 }, fondobarrow = { 0.310, 0.839, 0.773, 0.10 }, -- lo que sale de Barrow Deeps
	tinta = { 0.090, 0.071, 0.047, 1 }, -- letra oscura sobre las barras de color
}
E.SUAVE = "|cffaeabb3"
E.EPICO = "|cffc77dff"
local C = E.COLOR

-- Fira Sans (licencia OFL, en Media/Fuentes); si no carga, la del juego.
local NORMAL = "Interface\\AddOns\\DotFSync\\Media\\Fuentes\\FiraSans-Regular.ttf"
local FUERTE = "Interface\\AddOns\\DotFSync\\Media\\Fuentes\\FiraSans-SemiBold.ttf"
function E.Letra(t, tam, fuerte)
	t:SetFont(fuerte and FUERTE or NORMAL, tam, "")
	if not t:GetFont() then t:SetFont(STANDARD_TEXT_FONT, tam, "") end
end
function E.Texto(padre, tam, color, fuerte, ancho, alinear)
	local t = padre:CreateFontString(nil, "OVERLAY")
	E.Letra(t, tam, fuerte)
	t:SetTextColor(unpack(C[color or "texto"]))
	if ancho then t:SetWidth(ancho) end
	t:SetJustifyH(alinear or "LEFT")
	t:SetWordWrap(false)
	return t
end

function E.Fondo(f, color, capa)
	local t = f:CreateTexture(nil, "BACKGROUND", nil, capa or 0)
	t:SetAllPoints()
	t:SetColorTexture(unpack(C[color]))
	return t
end
local ARTE = "Interface\\AddOns\\DotFSync\\Media\\Arte\\"
E.ARTE = ARTE
local function Color(c) return unpack(type(c) == "table" and c or C[c]) end

-- Una imagen blanca de Media/Arte teñida
function E.Imagen(f, nombre, color, capa, sub)
	local t = f:CreateTexture(nil, capa or "ARTWORK", nil, sub or 0)
	t:SetTexture(ARTE .. nombre)
	if color then t:SetVertexColor(Color(color)) end
	return t
end
function E.Punto(f, tam, color, capa, sub)
	local t = E.Imagen(f, "circulo", color, capa, sub)
	t:SetSize(tam, tam)
	return t
end

-- Un recuadro de esquinas redondas pegado a f, a «dentro» píxeles de su borde.
-- esquinas: cuáles se redondean («ID» = abajo a la derecha); sin decirlo, todas. Devuelve algo con Color(c) y SetShown(si).
local ESQUINAS = { { "TOPLEFT", 1, -1, 0, 0.5, 0, 0.5, "AI" }, { "TOPRIGHT", -1, -1, 0.5, 1, 0, 0.5, "AD" },
	{ "BOTTOMLEFT", 1, 1, 0, 0.5, 0.5, 1, "BI" }, { "BOTTOMRIGHT", -1, 1, 0.5, 1, 0.5, 1, "BD" } }
function E.Redondo(f, color, r, capa, sub, dentro, esquinas)
	capa, sub, dentro = capa or "BACKGROUND", sub or 0, dentro or 0
	local o = { lisas = {}, curvas = {} }
	for i, e in ipairs(ESQUINAS) do
		local curva = not esquinas or esquinas:find(e[8], 1, true) ~= nil
		local t = f:CreateTexture(nil, capa, nil, sub)
		if curva then
			t:SetTexture(ARTE .. "circulo")
			t:SetTexCoord(e[4], e[5], e[6], e[7])
			o.curvas[#o.curvas + 1] = t
		else
			o.lisas[#o.lisas + 1] = t
		end
		t:SetSize(r, r)
		t:SetPoint(e[1], e[2] * dentro, e[3] * dentro)
	end
	-- El centro y los dos lados
	local d, a = dentro + r, dentro
	for i, p in ipairs({ { d, -a, -d, a }, { a, -d, nil, d }, { nil, -d, -a, d } }) do
		local t = f:CreateTexture(nil, capa, nil, sub)
		if i == 1 then
			t:SetPoint("TOPLEFT", p[1], p[2])
			t:SetPoint("BOTTOMRIGHT", p[3], p[4])
		else
			local lado = i == 2 and "LEFT" or "RIGHT"
			t:SetPoint("TOP" .. lado, p[1] or p[3], p[2])
			t:SetPoint("BOTTOM" .. lado, p[1] or p[3], p[4])
			t:SetWidth(r)
		end
		o.lisas[#o.lisas + 1] = t
	end
	function o:Color(c)
		for _, t in ipairs(self.lisas) do t:SetColorTexture(Color(c)) end
		for _, t in ipairs(self.curvas) do t:SetVertexColor(Color(c)) end
	end
	function o:SetShown(si)
		for _, t in ipairs(self.lisas) do t:SetShown(si) end
		for _, t in ipairs(self.curvas) do t:SetShown(si) end
	end
	o:Color(color)
	return o
end
-- Lo mismo con un marco de 1 píxel: caja.fondo y caja.marco
function E.Caja(f, fondo, marco, r, sub)
	local o = { marco = E.Redondo(f, marco, r, "BACKGROUND", sub or 0), fondo = E.Redondo(f, fondo, r - 1, "BACKGROUND", (sub or 0) + 1, 1) }
	function o:SetShown(si)
		self.marco:SetShown(si)
		self.fondo:SetShown(si)
	end
	return o
end
-- El recuadro de la fila elegida
function E.Elegida(f)
	local o = E.Caja(f, "elegido", "marcado", 5, 1)
	o:SetShown(false)
	return o
end

-- Un icono con su marco de color; E.VerIcono lo enseña o lo esconde entero
function E.Icono(f, tam, grosor)
	local t = f:CreateTexture(nil, "ARTWORK")
	t:SetSize(tam, tam)
	t.marco = f:CreateTexture(nil, "BORDER")
	t.marco:SetPoint("TOPLEFT", t, "TOPLEFT", -(grosor or 1), grosor or 1)
	t.marco:SetPoint("BOTTOMRIGHT", t, "BOTTOMRIGHT", grosor or 1, -(grosor or 1))
	t.marco:SetColorTexture(Color("linea"))
	return t
end
function E.VerIcono(t, si)
	t:SetShown(si)
	t.marco:SetShown(si)
end

-- Barra fina de asistencia con su tanto por ciento
function E.Asistencia(f, ancho)
	local o = {}
	o.fondo = f:CreateTexture(nil, "ARTWORK", nil, 0)
	o.fondo:SetSize(ancho, 4)
	o.fondo:SetColorTexture(Color("linea"))
	o.lleno = f:CreateTexture(nil, "ARTWORK", nil, 1)
	o.lleno:SetPoint("LEFT", o.fondo, "LEFT", 0, 0)
	o.lleno:SetHeight(4)
	o.texto = E.Texto(f, 12, "texto", false, 38, "RIGHT")
	o.texto:SetPoint("LEFT", o.fondo, "RIGHT", 2, 0)
	function o:Poner(asist, apagada)
		local bien = asist and asist >= 85
		self.fondo:SetShown(asist ~= nil)
		self.lleno:SetShown(asist ~= nil and asist > 0)
		self.lleno:SetWidth(math.max(1, ancho * (asist or 0) / 100))
		self.lleno:SetColorTexture(Color(apagada and "borde" or bien and "bien" or "aviso"))
		self.texto:SetText(asist and asist .. " %" or "—")
		self.texto:SetTextColor(Color((apagada or not asist) and "suave" or bien and "texto" or "aviso"))
	end
	function o:Quitar()
		self.fondo:Hide()
		self.lleno:Hide()
		self.texto:SetText("")
	end
	return o
end

-- Marco cuadrado de 1 píxel por dentro; devuelve algo con Color(nombre) y SetShown(si).
function E.Marco(f, color)
	local m = { l = {} }
	for i, p in ipairs({ { "TOPLEFT", "TOPRIGHT" }, { "BOTTOMLEFT", "BOTTOMRIGHT" }, { "TOPLEFT", "BOTTOMLEFT" }, { "TOPRIGHT", "BOTTOMRIGHT" } }) do
		local t = f:CreateTexture(nil, "BORDER")
		t:SetPoint(p[1])
		t:SetPoint(p[2])
		if i < 3 then t:SetHeight(1) else t:SetWidth(1) end
		m.l[i] = t
	end
	function m:Color(c) for _, t in ipairs(self.l) do t:SetColorTexture(Color(c)) end end
	function m:SetShown(si) for _, t in ipairs(self.l) do t:SetShown(si) end end
	m:Color(color or "linea")
	return m
end
function E.Raya(padre, x, y, ancho)
	local t = padre:CreateTexture(nil, "ARTWORK")
	t:SetColorTexture(unpack(C.linea))
	t:SetPoint("TOPLEFT", x, y)
	t:SetSize(ancho, 1)
	return t
end
-- La luz al pasar el ratón
local function Luz(b, r) E.Redondo(b, { 1, 1, 1, 0.07 }, r or 5, "HIGHLIGHT") end
E.Luz = Luz

-- ---------------------------------------------------------------------------------------
-- Botones
-- ---------------------------------------------------------------------------------------
-- tipo: "principal" (rojo, uno por pantalla) o nada. b:Elegir(si) lo marca como elegido:
-- en rojo o, si tiene b.marca (B, M, m), con el color de esa marca.
function E.Boton(padre, texto, ancho, alto, tipo)
	local b = CreateFrame("Button", nil, padre)
	b:SetSize(ancho, alto or 30)
	local caja = E.Caja(b, tipo and "rojo" or "boton", tipo and "rojo" or { 0.318, 0.286, 0.329, 1 }, 5)
	Luz(b)
	-- Un solo punto de anclaje, como las pestañas: sujeto por los dos lados, el juego llegó a dejarlo en blanco
	b.letra = E.Texto(b, 12, tipo and "blanco" or "texto", tipo ~= nil, nil, "CENTER")
	b.letra:SetPoint("CENTER")
	b.letra:SetText(texto)
	function b:SetText(t) self.letra:SetText(t) end
	function b:Elegir(si)
		self.elegido = si
		local m = self.marca
		caja.fondo:Color(si and (m and "fondo" .. m or "rojo") or "panel")
		caja.marco:Color(si and (m or "claro") or "linea")
		self.letra:SetTextColor(Color(si and (m or "blanco") or "suave"))
	end
	b:SetScript("OnEnable", function(self) self:SetAlpha(1) end)
	b:SetScript("OnDisable", function(self) self:SetAlpha(0.4) end)
	return b
end

-- Pestaña de la cabecera: la elegida, con un resplandor carmesí y una raya debajo.
-- alto y tam: las pequeñas de dentro van sin resplandor.
function E.Pestana(padre, texto, alto, tam)
	local b = CreateFrame("Button", nil, padre)
	b.letra = E.Texto(b, tam or 13, "suave")
	b.letra:SetPoint("CENTER")
	b.letra:SetText(texto)
	b:SetSize(math.ceil(b.letra:GetStringWidth()) + (alto and 26 or 32), alto or 61)
	local brillo
	if not alto then
		brillo = E.Imagen(b, "degradado-v", { 0.769, 0.094, 0.173, 0.38 }, "BACKGROUND", 3)
		brillo:SetAllPoints()
	end
	local raya = b:CreateTexture(nil, "ARTWORK")
	raya:SetColorTexture(Color("rojo"))
	raya:SetPoint("BOTTOMLEFT")
	raya:SetPoint("BOTTOMRIGHT")
	raya:SetHeight(alto and 2 or 3)
	local luz = b:CreateTexture(nil, "HIGHLIGHT")
	luz:SetAllPoints()
	luz:SetColorTexture(1, 1, 1, 0.05)
	function b:Elegir(si)
		self.elegido = si
		raya:SetShown(si)
		if brillo then brillo:SetShown(si) end
		self.letra:SetTextColor(Color(si and "blanco" or "suave"))
	end
	-- Un texto nuevo puede ser más largo
	function b:SetText(t)
		self.letra:SetText(t)
		self:SetWidth(math.ceil(self.letra:GetStringWidth()) + (alto and 26 or 32))
	end
	b:SetScript("OnEnable", function(self) self:SetAlpha(1) end)
	b:SetScript("OnDisable", function(self) self:SetAlpha(0.4) end)
	return b
end

-- Interruptor con su texto (y una explicación debajo); toda la fila se puede pulsar.
-- Con ancho, el interruptor va a la derecha; sin él, delante del texto.
function E.Casilla(padre, texto, detalle, ancho)
	local b = CreateFrame("Button", nil, padre)
	local pista = CreateFrame("Frame", nil, b)
	pista:SetSize(30, 16)
	pista:SetPoint(ancho and "RIGHT" or "LEFT")
	local caja = E.Caja(pista, "alto", "borde", 8)
	local bola = E.Punto(pista, 10, "suave")
	local x = ancho and 0 or 40
	b.letra = E.Texto(b, 12, "texto")
	b.letra:SetText(texto)
	b.letra:SetPoint(detalle and "TOPLEFT" or "LEFT", x, detalle and -2 or 0)
	if detalle then
		b.detalle = E.Texto(b, 11, "suave")
		b.detalle:SetPoint("TOPLEFT", x, -17)
		b.detalle:SetText(detalle)
	end
	b:SetSize(ancho or math.ceil(b.letra:GetStringWidth()) + 44, detalle and 33 or 24)
	local function Pintar(encima)
		caja.fondo:Color(b.puesta and "rojo" or "alto")
		caja.marco:Color((b.puesta or encima) and "claro" or "borde")
		bola:SetVertexColor(Color(b.puesta and "blanco" or "suave"))
		bola:ClearAllPoints()
		bola:SetPoint("LEFT", b.puesta and 17 or 3, 0)
	end
	b:SetScript("OnEnter", function() Pintar(true) end)
	b:SetScript("OnLeave", function() Pintar(false) end)
	function b:SetChecked(si)
		self.puesta = si and true or false
		Pintar(false)
	end
	function b:GetChecked() return self.puesta end
	b:SetScript("OnEnable", function(self) self:SetAlpha(1) end)
	b:SetScript("OnDisable", function(self) self:SetAlpha(0.45) end)
	return b
end

-- Buscador: alCambiar(texto)
function E.Buscador(padre, ancho, pista, alCambiar)
	local e = CreateFrame("EditBox", nil, padre)
	e:SetSize(ancho, 28)
	e:SetAutoFocus(false)
	e:SetTextInsets(10, 28, 0, 0)
	E.Letra(e, 12)
	e:SetTextColor(unpack(C.texto))
	local marco = E.Caja(e, "hueco", "borde", 5).marco
	local p = E.Texto(e, 12, "suave")
	p:SetPoint("LEFT", 10, 0)
	p:SetText(pista)
	local x = CreateFrame("Button", nil, e)
	x:SetSize(26, 26)
	x:SetPoint("RIGHT")
	local xt = E.Texto(x, 16, "suave")
	xt:SetPoint("CENTER")
	xt:SetText("×")
	Luz(x)
	x:Hide()
	x:SetScript("OnClick", function() e:SetText("") e:ClearFocus() end)
	e:SetScript("OnEscapePressed", e.ClearFocus)
	e:SetScript("OnEnterPressed", e.ClearFocus)
	e:SetScript("OnEditFocusGained", function() marco:Color("claro") end)
	e:SetScript("OnEditFocusLost", function() marco:Color("borde") end)
	e:SetScript("OnTextChanged", function(self)
		local t = self:GetText() or ""
		p:SetShown(t == "")
		x:SetShown(t ~= "")
		alCambiar(t)
	end)
	e.pista, e.borrar = p, x
	return e
end

-- ---------------------------------------------------------------------------------------
-- Lista con una barra fina; las filas se crean al necesitarlas y se piden en orden, de la 1 en adelante
-- ---------------------------------------------------------------------------------------
function E.Lista(padre, alto, crearFila)
	local sf = CreateFrame("ScrollFrame", nil, padre)
	local cont = CreateFrame("Frame", nil, sf)
	cont:SetSize(10, 10)
	sf:SetScrollChild(cont)
	local barra = CreateFrame("Button", nil, sf)
	barra:SetWidth(10)
	barra:SetFrameLevel(sf:GetFrameLevel() + 20)
	local pinta = barra:CreateTexture(nil, "ARTWORK")
	pinta:SetPoint("TOPRIGHT")
	pinta:SetPoint("BOTTOMRIGHT")
	pinta:SetWidth(4)
	pinta:SetColorTexture(unpack(C.borde))
	local l = { sf = sf, cont = cont, filas = {}, margen = 12 } -- margen: el hueco de la barra
	local function Tope() return math.max(0, cont:GetHeight() - sf:GetHeight()) end
	local function Colocar()
		local h, tope = sf:GetHeight(), Tope()
		barra:SetShown(tope > 0)
		if tope <= 0 then return end
		local largo = math.max(30, h * h / cont:GetHeight())
		barra:SetHeight(largo)
		barra:ClearAllPoints()
		barra:SetPoint("TOPRIGHT", 0, -(h - largo) * sf:GetVerticalScroll() / tope)
	end
	function l:Ir(y)
		sf:SetVerticalScroll(math.min(Tope(), math.max(0, y)))
		Colocar()
	end
	sf:SetScript("OnSizeChanged", function(_, w)
		cont:SetWidth(w - l.margen)
		l:Ir(sf:GetVerticalScroll())
	end)
	sf:EnableMouseWheel(true)
	sf:SetScript("OnMouseWheel", function(_, d) l:Ir(sf:GetVerticalScroll() - d * alto * 2) end)
	barra:SetScript("OnMouseDown", function(self)
		local _, y0 = GetCursorPosition()
		local s0, escala = sf:GetVerticalScroll(), sf:GetEffectiveScale()
		self:SetScript("OnUpdate", function()
			local _, y = GetCursorPosition()
			local hueco = sf:GetHeight() - self:GetHeight()
			if hueco > 0 then l:Ir(s0 + (y0 - y) / escala * Tope() / hueco) end
		end)
	end)
	barra:SetScript("OnMouseUp", function(self) self:SetScript("OnUpdate", nil) end)
	barra:SetScript("OnHide", function(self) self:SetScript("OnUpdate", nil) end)
	-- h: el alto, si no es el de la lista
	function l:Fila(i, h)
		local f = self.filas[i]
		if not f then
			f = crearFila(cont)
			self.filas[i] = f
		end
		local antes = self.filas[i - 1]
		f.y = antes and antes.y + antes.alto or 0
		f:ClearAllPoints()
		f:SetPoint("TOPLEFT", 0, -f.y)
		f:SetPoint("TOPRIGHT", 0, -f.y)
		self:Alto(i, h or alto)
		f:Show()
		return f
	end
	-- Cambia el alto de la última fila pedida (una nota de varias líneas)
	function l:Alto(i, h)
		self.filas[i].alto = h
		self.filas[i]:SetHeight(h - 2)
	end
	function l:Fin(n)
		for i = n + 1, #self.filas do self.filas[i]:Hide() end
		local ultima = self.filas[n]
		cont:SetHeight(math.max(10, ultima and ultima.y + ultima.alto or 0))
		self:Ir(sf:GetVerticalScroll())
	end
	-- La lista baja lo justo para que se vea esa fila
	function l:Ver(i)
		local f = self.filas[i]
		if f.y + f.alto > sf:GetVerticalScroll() + sf:GetHeight() then self:Ir(f.y + f.alto - sf:GetHeight()) end
	end
	return l
end
