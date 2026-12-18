-- Darkness Wishlist · la ventana de reparto
--
-- Izquierda: lo que ha caído (o, sin botín delante, todo lo que alguien pide). Derecha: quién lo quiere, en el
-- orden de la web, con lo que pide, su prioridad, su asistencia del mes, lo que lleva este mes y si está en la
-- banda. Se abre sola al despojar a un jefe si algún objeto está en la wishlist (/dw auto para quitarlo).
-- Alt + clic en cualquier objeto (chat, botín, RCLootCouncil) abre su reparto.
local ADDON_NAME, ns = ...

local GetItemInfo = GetItemInfo or (C_Item and C_Item.GetItemInfo)
local GetItemIcon = GetItemIcon or (C_Item and C_Item.GetItemIconByID)

local ANCHO, ALTO = 900, 520
local IZQ = 280
local FILAS = 12
local COLOR_CALIDAD = { [2] = "|cff1eff00", [3] = "|cff0070dd", [4] = "|cffa335ee", [5] = "|cffff8000" }

local v -- la ventana
local lista = {} -- ids de los objetos de la izquierda
local elegido
local soloBanda = false

local function Nombre(id)
  local nombre, _, calidad = GetItemInfo(id)
  local d = ns.Datos()
  nombre = nombre or (d and d.objetos[id] and d.objetos[id].nombre) or ("#" .. id)
  return (COLOR_CALIDAD[calidad or 4] or "|cffffffff") .. nombre .. "|r"
end
local function Enlace(id) local _, enlace = GetItemInfo(id); return enlace end

local function Recuento(id)
  local n = { B = 0, M = 0, m = 0 }
  for _, c in ipairs(ns.Candidatos(id)) do if not c.tiene and c.dentro then n[c.e] = n[c.e] + 1 end end
  return n
end

-- ---------------------------------------------------------------------------
-- Construcción
-- ---------------------------------------------------------------------------
local function Texto(padre, plantilla, ancho, just)
  local t = padre:CreateFontString(nil, "OVERLAY", plantilla or "GameFontHighlight")
  if ancho then t:SetWidth(ancho) end
  t:SetJustifyH(just or "LEFT"); t:SetWordWrap(false)
  return t
end

local function Fondo(f, r, g, b, a)
  local t = f:CreateTexture(nil, "BACKGROUND"); t:SetAllPoints(); t:SetColorTexture(r, g, b, a)
  return t
end

local COLUMNAS = { { "Pide", 100 }, { "Raider", 190 }, { "Prioridad", 70 }, { "Asist. mes", 75 }, { "Botín mes", 75 }, { "Banda", 80 } }

local function Crear()
  local ok, f = pcall(CreateFrame, "Frame", "DarknessWishlistReparto", UIParent, "BasicFrameTemplateWithInset")
  if not ok then f = CreateFrame("Frame", "DarknessWishlistReparto", UIParent); Fondo(f, 0.05, 0.04, 0.06, 0.95) end
  f:SetSize(ANCHO, ALTO); f:SetPoint("CENTER"); f:SetFrameStrata("HIGH"); f:SetClampedToScreen(true)
  f:SetMovable(true); f:EnableMouse(true); f:RegisterForDrag("LeftButton")
  f:SetScript("OnDragStart", function(self) if IsShiftKeyDown() then self:StartMoving() end end)
  f:SetScript("OnDragStop", function(self)
    self:StopMovingOrSizing()
    local p, _, rp, x, y = self:GetPoint()
    DarknessWishlistDB.pos.reparto = { p = p, rp = rp, x = x, y = y }
  end)
  local pos = DarknessWishlistDB.pos.reparto
  if pos then f:ClearAllPoints(); f:SetPoint(pos.p, UIParent, pos.rp, pos.x, pos.y) end

  f.titulo = Texto(f, "GameFontHighlight", ANCHO - 60, "CENTER"); f.titulo:SetPoint("TOP", 0, -6)
  f.fecha = Texto(f, "GameFontDisableSmall", ANCHO - 40, "RIGHT"); f.fecha:SetPoint("TOPRIGHT", -14, -30)
  f.cabecera = Texto(f, "GameFontNormalSmall", IZQ - 20); f.cabecera:SetPoint("TOPLEFT", 16, -30)

  -- Izquierda: los objetos
  local sf = CreateFrame("ScrollFrame", nil, f, "UIPanelScrollFrameTemplate")
  sf:SetPoint("TOPLEFT", 10, -48); sf:SetPoint("BOTTOMLEFT", 10, 12); sf:SetWidth(IZQ - 30)
  local cont = CreateFrame("Frame", nil, sf); cont:SetSize(IZQ - 30, 10); sf:SetScrollChild(cont)
  f.objetos, f.contObjetos = {}, cont
  local sep = f:CreateTexture(nil, "ARTWORK"); sep:SetColorTexture(0.35, 0.27, 0.15, 0.8)
  sep:SetPoint("TOPLEFT", IZQ, -46); sep:SetPoint("BOTTOMLEFT", IZQ, 10); sep:SetWidth(1)

  -- Derecha: el objeto elegido
  local x0 = IZQ + 16
  f.icono = f:CreateTexture(nil, "ARTWORK"); f.icono:SetSize(44, 44); f.icono:SetPoint("TOPLEFT", x0, -52)
  f.nombre = Texto(f, "GameFontNormalLarge", 380); f.nombre:SetPoint("TOPLEFT", f.icono, "TOPRIGHT", 10, -4)
  f.detalle = Texto(f, "GameFontHighlightSmall", 380); f.detalle:SetPoint("TOPLEFT", f.nombre, "BOTTOMLEFT", 0, -4)
  -- La descripción del objeto al pasar por el icono
  local zona = CreateFrame("Frame", nil, f); zona:SetAllPoints(f.icono); zona:EnableMouse(true)
  zona:SetScript("OnEnter", function(self) if elegido then GameTooltip:SetOwner(self, "ANCHOR_RIGHT"); GameTooltip:SetHyperlink("item:" .. elegido); GameTooltip:Show() end end)
  zona:SetScript("OnLeave", function() GameTooltip:Hide() end)

  local chk = CreateFrame("CheckButton", nil, f, "UICheckButtonTemplate")
  chk:SetSize(24, 24); chk:SetPoint("TOPRIGHT", -170, -58)
  local chkTxt = Texto(f, "GameFontHighlightSmall"); chkTxt:SetPoint("LEFT", chk, "RIGHT", 2, 0); chkTxt:SetText("Solo los de la banda")
  chk:SetScript("OnClick", function(self) soloBanda = self:GetChecked() and true or false; ns.Pintar() end)

  -- Cabecera de columnas y filas
  local y = -108
  local x = x0
  for _, c in ipairs(COLUMNAS) do
    local t = Texto(f, "GameFontDisableSmall", c[2]); t:SetPoint("TOPLEFT", x, y); t:SetText(string.upper(c[1]))
    x = x + c[2] + 8
  end
  f.filas = {}
  for i = 1, FILAS do
    local fila = CreateFrame("Frame", nil, f); fila:SetSize(ANCHO - x0 - 16, 26)
    fila:SetPoint("TOPLEFT", x0 - 6, y - 14 - i * 27 + 8)
    if i % 2 == 0 then Fondo(fila, 1, 1, 1, 0.03) end
    fila.c = {}
    local cx = 6
    for k, c in ipairs(COLUMNAS) do
      local t = Texto(fila, k == 2 and "GameFontNormal" or "GameFontHighlight", c[2]); t:SetPoint("LEFT", cx, 0)
      fila.c[k] = t; cx = cx + c[2] + 8
    end
    fila:EnableMouse(true)
    fila:SetScript("OnEnter", function(self)
      if not self.nota then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT"); GameTooltip:AddLine(self.nota, 1, 1, 1, true); GameTooltip:Show()
    end)
    fila:SetScript("OnLeave", function() GameTooltip:Hide() end)
    f.filas[i] = fila
  end
  f.vacio = Texto(f, "GameFontDisable", ANCHO - x0 - 30); f.vacio:SetPoint("TOPLEFT", x0, -140)
  f.mas = Texto(f, "GameFontDisableSmall", 300); f.mas:SetPoint("BOTTOMLEFT", x0, 48)

  f.pie = Texto(f, "GameFontDisableSmall", 380); f.pie:SetPoint("BOTTOMLEFT", x0, 18)
  f.pie:SetText("Orden: lo que pide → prioridad → asistencia → menos botín. Igual que la web.")
  local anunciar = CreateFrame("Button", nil, f, "UIPanelButtonTemplate")
  anunciar:SetSize(150, 26); anunciar:SetPoint("BOTTOMRIGHT", -14, 12); anunciar:SetText("Anunciar en banda")
  anunciar:SetScript("OnClick", function() ns.Anunciar() end)
  f.anunciar = anunciar
  local imp = CreateFrame("Button", nil, f, "UIPanelButtonTemplate")
  imp:SetSize(110, 26); imp:SetPoint("RIGHT", anunciar, "LEFT", -8, 0); imp:SetText("Importar")
  imp:SetScript("OnClick", function() ns.AbrirImportar() end)

  tinsert(UISpecialFrames, "DarknessWishlistReparto")
  return f
end

-- ---------------------------------------------------------------------------
-- Pintar
-- ---------------------------------------------------------------------------
local function BotonObjeto(i)
  local b = v.objetos[i]
  if b then return b end
  b = CreateFrame("Button", nil, v.contObjetos); b:SetSize(IZQ - 34, 50)
  b:SetPoint("TOPLEFT", 0, -(i - 1) * 52)
  b.sel = Fondo(b, 0.9, 0.72, 0.31, 0.15)
  local luz = b:CreateTexture(nil, "HIGHLIGHT"); luz:SetAllPoints(); luz:SetColorTexture(1, 1, 1, 0.06)
  b.icono = b:CreateTexture(nil, "ARTWORK"); b.icono:SetSize(36, 36); b.icono:SetPoint("LEFT", 6, 0)
  b.nombre = Texto(b, "GameFontNormal", IZQ - 90); b.nombre:SetPoint("TOPLEFT", b.icono, "TOPRIGHT", 8, -1)
  b.cuenta = Texto(b, "GameFontHighlightSmall", IZQ - 90); b.cuenta:SetPoint("BOTTOMLEFT", b.icono, "BOTTOMRIGHT", 8, 1)
  b:SetScript("OnClick", function(self) elegido = self.id; ns.Pintar() end)
  b:SetScript("OnEnter", function(self) GameTooltip:SetOwner(self, "ANCHOR_LEFT"); GameTooltip:SetHyperlink("item:" .. self.id); GameTooltip:Show() end)
  b:SetScript("OnLeave", function() GameTooltip:Hide() end)
  v.objetos[i] = b
  return b
end

function ns.Pintar()
  if not v or not v:IsShown() then return end
  local d = ns.Datos()
  v.titulo:SetText(ns.ORO .. "Darkness Wishlist|r · Reparto" .. (v.jefe and (" · |cffffffff" .. v.jefe .. "|r") or ""))
  v.fecha:SetText(d and ("Wishlist del " .. (d.fecha or "?")) or "")
  v.cabecera:SetText(v.botin and string.format("HA CAÍDO (%d)", #lista) or string.format("PEDIDOS EN LA WISHLIST (%d)", #lista))

  for i, id in ipairs(lista) do
    local b = BotonObjeto(i)
    b.id = id; b:Show()
    b.icono:SetTexture(GetItemIcon(id) or 134400)
    b.nombre:SetText(Nombre(id))
    local n = Recuento(id)
    b.cuenta:SetText(string.format("|cffffb54a%d BiS|r  |cffb7a6ff%d mayor|r  |cff7fc0ff%d menor|r", n.B, n.M, n.m))
    if id == elegido then b.sel:Show() else b.sel:Hide() end
  end
  for i = #lista + 1, #v.objetos do v.objetos[i]:Hide() end
  v.contObjetos:SetHeight(math.max(10, #lista * 52))

  local filas = {}
  if elegido then
    for _, c in ipairs(ns.Candidatos(elegido)) do
      if not soloBanda or (c.dentro and not c.tiene) then filas[#filas + 1] = c end
    end
    v.icono:SetTexture(GetItemIcon(elegido) or 134400)
    v.nombre:SetText(Nombre(elegido))
    local _, _, _, _, _, tipo, subtipo, _, hueco = GetItemInfo(elegido)
    local jefe = d and d.objetos[elegido] and d.objetos[elegido].jefe
    local partes = {}
    for _, x in ipairs({ hueco and _G[hueco] or "", subtipo or tipo or "", jefe or "" }) do if x ~= "" then partes[#partes + 1] = x end end
    v.detalle:SetText(table.concat(partes, "  ·  "))
  else
    v.icono:SetTexture(nil); v.nombre:SetText(""); v.detalle:SetText("")
  end

  for i, fila in ipairs(v.filas) do
    local c = filas[i]
    if c then
      local est = ns.ESTADOS[c.e]
      fila.c[1]:SetText(est.color .. est.texto .. "|r")
      fila.c[2]:SetText(ns.ColorClase(c.clase) .. c.n .. "|r" .. (c.nota and " |cff9d927f*|r" or ""))
      fila.c[3]:SetText("P" .. c.p)
      fila.c[4]:SetText(c.asist and (((c.asist >= 85) and "|cff9ff3b3" or "|cffffb54a") .. c.asist .. " %|r") or "—")
      fila.c[5]:SetText(c.botin and tostring(c.botin) or "—")
      fila.c[6]:SetText(c.tiene and "|cff8d8478Ya lo tiene|r" or (c.dentro and "|cff9ff3b3● Dentro|r" or "|cff8d8478○ Fuera|r"))
      fila:SetAlpha((c.tiene or not c.dentro) and 0.45 or 1)
      fila.nota = c.nota
      fila:Show()
    else
      fila:Hide()
    end
  end
  v.mas:SetText(#filas > FILAS and ("y " .. (#filas - FILAS) .. " más…") or "")
  if not d then v.vacio:SetText("Todavía no hay wishlist. Pulsa «Importar» y pega el texto de la web.")
  elseif elegido and #filas == 0 then v.vacio:SetText(soloBanda and "Nadie de la banda lo tiene en la wishlist." or "Nadie lo tiene en la wishlist.")
  elseif not elegido then v.vacio:SetText("Nadie de la wishlist quiere lo que ha caído.")
  else v.vacio:SetText("") end
  v.anunciar:SetEnabled(elegido ~= nil and #filas > 0 and (IsInRaid() or IsInGroup()))
end

-- ---------------------------------------------------------------------------
-- Abrir
-- ---------------------------------------------------------------------------
-- ids: lo que ha caído (nil = todo lo pedido); jefe: nombre para el título
function ns.AbrirReparto(ids, jefe, id)
  v = v or Crear()
  local d = ns.Datos()
  v.botin = ids ~= nil
  v.jefe = jefe
  lista = {}
  if ids then
    for _, x in ipairs(ids) do lista[#lista + 1] = x end
  elseif d then
    for x in pairs(d.deseos) do lista[#lista + 1] = x end
  end
  local function Peso(x) local n = Recuento(x); return n.B * 100 + n.M * 10 + n.m end
  table.sort(lista, function(a, b) local pa, pb = Peso(a), Peso(b); if pa ~= pb then return pa > pb end return a < b end)
  elegido = id or lista[1]
  v:Show()
  ns.Pintar()
end

ns.AlImportar = function() if v and v:IsShown() then ns.AbrirReparto() end end

function ns.Anunciar()
  if not elegido then return end
  local partes = {}
  for _, e in ipairs({ "B", "M", "m" }) do
    local nombres = {}
    for _, c in ipairs(ns.Candidatos(elegido)) do
      if c.e == e and c.dentro and not c.tiene then nombres[#nombres + 1] = c.n end
    end
    if #nombres > 0 then partes[#partes + 1] = ns.ESTADOS[e].texto .. ": " .. table.concat(nombres, ", ") end
  end
  if #partes == 0 then return end
  local canal = IsInRaid() and "RAID" or "PARTY"
  SendChatMessage((Enlace(elegido) or Nombre(elegido)) .. " · wishlist → " .. table.concat(partes, " · "), canal)
end

-- ---------------------------------------------------------------------------
-- Al despojar: los objetos épicos o mejores que alguien pide
-- ---------------------------------------------------------------------------
local f = CreateFrame("Frame")
f:SetScript("OnEvent", function(_, evento)
  if evento == "GET_ITEM_INFO_RECEIVED" then
    if v and v:IsShown() then ns.Pintar() end
    return
  end
  if evento ~= "LOOT_OPENED" or DarknessWishlistDB.sinAuto or not ns.Datos() then return end
  if not (IsInRaid() or IsInGroup()) then return end
  local ids, vistos = {}, {}
  for i = 1, GetNumLootItems() do
    local enlace = GetLootSlotLink(i)
    local id = tonumber((enlace or ""):match("item:(%d+)") or "")
    if id and not vistos[id] and ns.Datos().deseos[id] then vistos[id] = true; ids[#ids + 1] = id end
  end
  if #ids == 0 then return end
  local objetivo = UnitExists("target") and UnitIsDead("target") and UnitName("target") or nil
  ns.AbrirReparto(ids, objetivo)
end)
f:RegisterEvent("LOOT_OPENED")
f:RegisterEvent("GET_ITEM_INFO_RECEIVED")

-- Alt + clic en un objeto: su reparto
if HandleModifiedItemClick then
  hooksecurefunc("HandleModifiedItemClick", function(enlace)
    if not IsAltKeyDown() or IsShiftKeyDown() or IsControlKeyDown() then return end
    local id = tonumber((enlace or ""):match("item:(%d+)") or "")
    if id and ns.Datos() and ns.Datos().deseos[id] then ns.AbrirReparto({ id }, nil, id) end
  end)
end
