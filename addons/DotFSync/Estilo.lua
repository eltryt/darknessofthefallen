-- DotFSync · el aspecto de la ventana: colores, letra y controles propios, los mismos que la web.
-- La maqueta está en design/dotfsync/maqueta.html. Todo son rectángulos, líneas y texto.
local _, ns = ...

local E = {}
ns.E = E

E.COLOR = {
	fondo = { 0.047, 0.055, 0.082, 1 },
	panel = { 0.078, 0.090, 0.133, 1 },
	alto = { 0.118, 0.133, 0.188, 1 },
	hueco = { 0.031, 0.039, 0.063, 1 },
	linea = { 0.188, 0.212, 0.267, 1 },
	borde = { 0.482, 0.514, 0.596, 1 },
	oro = { 0.847, 0.725, 0.510, 1 },
	tinta = { 0.078, 0.067, 0.039, 1 },
	texto = { 0.914, 0.902, 0.875, 1 },
	suave = { 0.663, 0.686, 0.741, 1 },
	bien = { 0.561, 0.878, 0.643, 1 },
	aviso = { 1, 0.816, 0.541, 1 },
}
E.SUAVE = "|cffa9afbd"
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
-- Marco de 1 píxel por dentro; devuelve algo con Color(nombre) y SetShown(si).
function E.Marco(f, color)
	local m = { l = {} }
	for i, p in ipairs({ { "TOPLEFT", "TOPRIGHT" }, { "BOTTOMLEFT", "BOTTOMRIGHT" }, { "TOPLEFT", "BOTTOMLEFT" }, { "TOPRIGHT", "BOTTOMRIGHT" } }) do
		local t = f:CreateTexture(nil, "BORDER")
		t:SetPoint(p[1])
		t:SetPoint(p[2])
		if i < 3 then t:SetHeight(1) else t:SetWidth(1) end
		m.l[i] = t
	end
	function m:Color(c) for _, t in ipairs(self.l) do t:SetColorTexture(unpack(type(c) == "table" and c or C[c])) end end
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
local function Luz(b)
	local t = b:CreateTexture(nil, "HIGHLIGHT")
	t:SetAllPoints()
	t:SetColorTexture(1, 1, 1, 0.07)
end
E.Luz = Luz

-- ---------------------------------------------------------------------------------------
-- Botones
-- ---------------------------------------------------------------------------------------
-- tipo: "principal" (dorado, uno por pantalla) o nada. b:Elegir(si) lo marca como elegido.
function E.Boton(padre, texto, ancho, alto, tipo)
	local b = CreateFrame("Button", nil, padre)
	b:SetSize(ancho, alto or 30)
	local fondo = E.Fondo(b, tipo and "oro" or "alto")
	local marco = E.Marco(b, tipo and "oro" or "linea")
	Luz(b)
	b.letra = E.Texto(b, 13, tipo and "tinta" or "texto", tipo ~= nil, ancho - 8, "CENTER")
	b.letra:SetPoint("CENTER")
	b.letra:SetText(texto)
	function b:SetText(t) self.letra:SetText(t) end
	function b:Elegir(si)
		self.elegido = si
		fondo:SetColorTexture(unpack(C[si and "alto" or "panel"]))
		marco:Color(si and "oro" or "linea")
		E.Letra(self.letra, 13, si)
		self.letra:SetTextColor(unpack(C[si and "oro" or "texto"]))
		self:SetFrameLevel(padre:GetFrameLevel() + (si and 3 or 2)) -- su marco, sobre el del vecino
	end
	b:SetScript("OnEnable", function(self) self:SetAlpha(1) end)
	b:SetScript("OnDisable", function(self) self:SetAlpha(0.4) end)
	return b
end

-- Pestaña: texto con una raya dorada debajo de la elegida
function E.Pestana(padre, texto)
	local b = CreateFrame("Button", nil, padre)
	b.letra = E.Texto(b, 14, "suave")
	b.letra:SetPoint("CENTER")
	b.letra:SetText(texto)
	b:SetSize(math.ceil(b.letra:GetStringWidth()) + 30, 38)
	local raya = b:CreateTexture(nil, "ARTWORK")
	raya:SetColorTexture(unpack(C.oro))
	raya:SetPoint("BOTTOMLEFT")
	raya:SetPoint("BOTTOMRIGHT")
	raya:SetHeight(2)
	Luz(b)
	function b:Elegir(si)
		raya:SetShown(si)
		E.Letra(self.letra, 14, si)
		self.letra:SetTextColor(unpack(C[si and "texto" or "suave"]))
	end
	b:SetScript("OnEnable", function(self) self:SetAlpha(1) end)
	b:SetScript("OnDisable", function(self) self:SetAlpha(0.4) end)
	return b
end

-- Casilla con su texto (y una explicación debajo); toda ella se puede pulsar.
function E.Casilla(padre, texto, detalle)
	local b = CreateFrame("Button", nil, padre)
	local caja = CreateFrame("Frame", nil, b)
	caja:SetSize(16, 16)
	caja:SetPoint("TOPLEFT", 0, -1)
	E.Fondo(caja, "hueco")
	local marco = E.Marco(caja, "borde")
	local marca = caja:CreateTexture(nil, "ARTWORK")
	marca:SetColorTexture(unpack(C.oro))
	marca:SetPoint("TOPLEFT", 4, -4)
	marca:SetPoint("BOTTOMRIGHT", -4, 4)
	b.letra = E.Texto(b, 13, "texto")
	b.letra:SetPoint("TOPLEFT", 26, -2)
	b.letra:SetText(texto)
	local ancho = b.letra:GetStringWidth()
	if detalle then
		b.detalle = E.Texto(b, 12, "suave")
		b.detalle:SetPoint("TOPLEFT", 26, -19)
		b.detalle:SetText(detalle)
		ancho = math.max(ancho, b.detalle:GetStringWidth())
	end
	b:SetSize(math.ceil(ancho) + 32, detalle and 36 or 20)
	b:SetScript("OnEnter", function() marco:Color("oro") end)
	b:SetScript("OnLeave", function() marco:Color(b.puesta and "oro" or "borde") end)
	function b:SetChecked(si)
		self.puesta = si and true or false
		marca:SetShown(self.puesta)
		marco:Color(self.puesta and "oro" or "borde")
	end
	function b:GetChecked() return self.puesta end
	b:SetScript("OnEnable", function(self) self:SetAlpha(1) end)
	b:SetScript("OnDisable", function(self) self:SetAlpha(0.45) end)
	return b
end

-- Buscador: alCambiar(texto)
function E.Buscador(padre, ancho, pista, alCambiar)
	local e = CreateFrame("EditBox", nil, padre)
	e:SetSize(ancho, 30)
	e:SetAutoFocus(false)
	e:SetTextInsets(10, 28, 0, 0)
	E.Letra(e, 13)
	e:SetTextColor(unpack(C.texto))
	E.Fondo(e, "hueco")
	local marco = E.Marco(e)
	local p = E.Texto(e, 13, "suave")
	p:SetPoint("LEFT", 10, 0)
	p:SetText(pista)
	local x = CreateFrame("Button", nil, e)
	x:SetSize(26, 30)
	x:SetPoint("RIGHT")
	local xt = E.Texto(x, 16, "suave")
	xt:SetPoint("CENTER")
	xt:SetText("×")
	Luz(x)
	x:Hide()
	x:SetScript("OnClick", function() e:SetText("") e:ClearFocus() end)
	e:SetScript("OnEscapePressed", e.ClearFocus)
	e:SetScript("OnEnterPressed", e.ClearFocus)
	e:SetScript("OnEditFocusGained", function() marco:Color("oro") end)
	e:SetScript("OnEditFocusLost", function() marco:Color("linea") end)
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
-- Lista con una barra fina; las filas se crean al necesitarlas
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
	pinta:SetWidth(6)
	pinta:SetColorTexture(unpack(C.borde))
	local l = { sf = sf, cont = cont, filas = {} }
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
		cont:SetWidth(w - 12)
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
	function l:Fila(i)
		local f = self.filas[i]
		if not f then
			f = crearFila(cont)
			f:SetPoint("TOPLEFT", 0, -(i - 1) * alto)
			f:SetPoint("TOPRIGHT", 0, -(i - 1) * alto)
			f:SetHeight(alto - 2)
			self.filas[i] = f
		end
		f:Show()
		return f
	end
	function l:Fin(n)
		for i = n + 1, #self.filas do self.filas[i]:Hide() end
		cont:SetHeight(math.max(10, n * alto))
		self:Ir(sf:GetVerticalScroll())
	end
	return l
end
