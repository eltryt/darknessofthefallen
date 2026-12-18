-- Darkness Wishlist · los datos: importar la wishlist de la web, buscar quién quiere cada objeto
-- y añadirlo a la descripción emergente de los objetos.
--
-- La web (tablero de wishlists, solo oficiales de botín) da un texto para copiar. Formato, una línea por registro,
-- campos separados por «;» (la web quita los «;» y saltos de línea de las notas):
--   DWISH;1;<fecha legible>;<marca de tiempo>
--   R;<nombre>;<CLASE en inglés: WARLOCK…>;<asistencia del mes 0-100>;<objetos recibidos este mes>
-- Lo escribe public/addon-export.js (botón «Copiar para el addon» del tablero de wishlists).
--   W;<id del objeto>;<nombre>;<B|M|m: BiS, Mejora mayor, Mejora menor>;<prioridad 1-5>;<1 si ya lo tiene>;<nota>
--   I;<id del objeto>;<nombre del objeto>;<jefe>       (solo los objetos que alguien pide: para la lista por jefe)
-- Todo se guarda en DarknessWishlistDB (SavedVariables). Solo lee: no manda nada a nadie salvo «Anunciar en banda».
local ADDON_NAME, ns = ...

ns.ORO = "|cffe6b84f"
function ns.Avisar(msg) DEFAULT_CHAT_FRAME:AddMessage(ns.ORO .. "Darkness Wishlist|r: " .. msg) end

local function ahora() return (GetServerTime and GetServerTime()) or time() end
local function SinReino(n) return n and (n:gsub("%-.*$", "")) or "" end
local function Clave(n) return string.lower(SinReino(n)) end
ns.Clave = Clave

ns.ESTADOS = {
  B = { orden = 0, texto = "BiS", color = "|cffffb54a" },
  M = { orden = 1, texto = "Mejora mayor", color = "|cffb7a6ff" },
  m = { orden = 2, texto = "Mejora menor", color = "|cff7fc0ff" },
}

function ns.Datos() return DarknessWishlistDB and DarknessWishlistDB.datos end

-- ---------------------------------------------------------------------------
-- Importar
-- ---------------------------------------------------------------------------
local function Campos(linea)
  local l = {}
  for c in (linea .. ";"):gmatch("(.-);") do l[#l + 1] = c end
  return l
end

-- Devuelve la tabla de datos o nil y el motivo
function ns.Leer(texto)
  texto = (texto or ""):gsub("\r", "")
  local d = { raiders = {}, deseos = {}, objetos = {}, nDeseos = 0 }
  local cabecera = false
  for linea in texto:gmatch("[^\n]+") do
    linea = linea:gsub("^%s+", ""):gsub("%s+$", "")
    local c = Campos(linea)
    if c[1] == "DWISH" then
      if c[2] ~= "1" then return nil, "el texto es de una versión más nueva: actualiza el addon." end
      cabecera = true; d.fecha = c[3]; d.t = tonumber(c[4])
    elseif c[1] == "R" and c[2] and c[2] ~= "" then
      d.raiders[Clave(c[2])] = { n = c[2], clase = c[3], asist = tonumber(c[4]), botin = tonumber(c[5]) }
    elseif c[1] == "W" then
      local id = tonumber(c[2])
      if id and c[3] and ns.ESTADOS[c[4]] then
        d.deseos[id] = d.deseos[id] or {}
        table.insert(d.deseos[id], { n = c[3], e = c[4], p = tonumber(c[5]) or 5, tiene = c[6] == "1", nota = c[7] ~= "" and c[7] or nil })
        d.nDeseos = d.nDeseos + 1
      end
    elseif c[1] == "I" then
      local id = tonumber(c[2])
      if id then d.objetos[id] = { nombre = c[3], jefe = c[4] } end
    end
  end
  if not cabecera then return nil, "eso no es un texto de Darkness Wishlist (cópialo entero desde la web)." end
  if d.nDeseos == 0 then return nil, "el texto no trae ningún objeto pedido." end
  d.importado = ahora()
  return d
end

function ns.Importar(texto)
  local d, err = ns.Leer(texto)
  if not d then ns.Avisar("|cffff5050no se ha importado:|r " .. err); return false end
  DarknessWishlistDB.datos = d
  local n = 0; for _ in pairs(d.raiders) do n = n + 1 end
  ns.Avisar(string.format("|cff9ff3b3wishlist importada|r (%s): %d raiders, %d objetos pedidos.", d.fecha or "?", n, d.nDeseos))
  if ns.AlImportar then ns.AlImportar() end
  return true
end

-- ---------------------------------------------------------------------------
-- Quién quiere un objeto, en el orden de la web: lo que pide → prioridad → asistencia → menos botín
-- ---------------------------------------------------------------------------
function ns.EnBanda()
  local l = {}
  if IsInRaid() or IsInGroup() then
    for i = 1, GetNumGroupMembers() do
      local nombre = IsInRaid() and GetRaidRosterInfo(i) or (i == 1 and UnitName("player") or UnitName("party" .. (i - 1)))
      -- La banda puede dar «Mishuko» y la web «Mishuko Uchiha»: vale también la primera palabra
      local k = nombre and Clave(nombre) or ""
      if k ~= "" then l[k] = true; l[k:match("^(%S+)") or k] = true end
    end
  end
  return l
end
local function Dentro(banda, nombre)
  local k = Clave(nombre)
  return banda[k] or banda[k:match("^(%S+)") or k] or false
end

function ns.Candidatos(id)
  local d = ns.Datos()
  local lista = d and d.deseos[id]
  if not lista then return {} end
  local banda = ns.EnBanda()
  local enGrupo = next(banda) ~= nil
  local l = {}
  for _, w in ipairs(lista) do
    local r = d.raiders[Clave(w.n)] or {}
    l[#l + 1] = {
      n = w.n, e = w.e, p = w.p, tiene = w.tiene, nota = w.nota,
      clase = r.clase, asist = r.asist, botin = r.botin,
      dentro = not enGrupo or Dentro(banda, w.n),
    }
  end
  table.sort(l, function(a, b)
    if a.tiene ~= b.tiene then return not a.tiene end
    if a.dentro ~= b.dentro then return a.dentro end
    local ea, eb = ns.ESTADOS[a.e].orden, ns.ESTADOS[b.e].orden
    if ea ~= eb then return ea < eb end
    if a.p ~= b.p then return a.p < b.p end
    if (a.asist or 0) ~= (b.asist or 0) then return (a.asist or 0) > (b.asist or 0) end
    if (a.botin or 0) ~= (b.botin or 0) then return (a.botin or 0) < (b.botin or 0) end
    return a.n < b.n
  end)
  return l, enGrupo
end

function ns.ColorClase(clase)
  local c = clase and RAID_CLASS_COLORS and RAID_CLASS_COLORS[clase]
  return c and c.colorStr and ("|c" .. c.colorStr) or "|cffffffff"
end

-- ---------------------------------------------------------------------------
-- Descripción emergente de los objetos
-- ---------------------------------------------------------------------------
local function AlTooltipObjeto(tt, id)
  if not id or not ns.Datos() then return end
  local l, enGrupo = ns.Candidatos(id)
  if #l == 0 then return end
  tt:AddLine(" ")
  tt:AddLine(ns.ORO .. "Darkness · wishlist|r")
  local porEstado, tienen = { B = {}, M = {}, m = {} }, {}
  for _, c in ipairs(l) do
    local nombre = ns.ColorClase(c.clase) .. c.n .. "|r"
    if c.tiene then tienen[#tienen + 1] = c.n
    elseif enGrupo and not c.dentro then table.insert(porEstado[c.e], "|cff8d8478" .. c.n .. " (fuera)|r")
    else table.insert(porEstado[c.e], nombre) end
  end
  for _, e in ipairs({ "B", "M", "m" }) do
    if #porEstado[e] > 0 then
      tt:AddDoubleLine(ns.ESTADOS[e].color .. ns.ESTADOS[e].texto .. "|r", table.concat(porEstado[e], ", "))
    end
  end
  if #tienen > 0 then tt:AddLine("Ya lo tiene: " .. table.concat(tienen, ", "), 0.62, 0.57, 0.5, true) end
  tt:Show()
end

local function IdDe(enlace) return tonumber((enlace or ""):match("item:(%d+)") or "") end
if TooltipDataProcessor and TooltipDataProcessor.AddTooltipPostCall and Enum and Enum.TooltipDataType then
  TooltipDataProcessor.AddTooltipPostCall(Enum.TooltipDataType.Item, function(tt, datos)
    if tt ~= GameTooltip and tt ~= ItemRefTooltip then return end
    pcall(AlTooltipObjeto, tt, datos and datos.id)
  end)
else
  for _, tt in ipairs({ GameTooltip, ItemRefTooltip }) do
    if tt and tt.HookScript then
      pcall(tt.HookScript, tt, "OnTooltipSetItem", function(self)
        local _, enlace = self:GetItem()
        pcall(AlTooltipObjeto, self, IdDe(enlace))
      end)
    end
  end
end

-- ---------------------------------------------------------------------------
-- Ventana para pegar el texto de la web
-- ---------------------------------------------------------------------------
local importar
function ns.AbrirImportar()
  if not importar then
    local ok, f = pcall(CreateFrame, "Frame", "DarknessWishlistImportar", UIParent, "BasicFrameTemplateWithInset")
    if not ok then f = CreateFrame("Frame", "DarknessWishlistImportar", UIParent) end
    f:SetSize(520, 380); f:SetPoint("CENTER"); f:SetFrameStrata("DIALOG"); f:SetClampedToScreen(true)
    f:SetMovable(true); f:EnableMouse(true); f:RegisterForDrag("LeftButton")
    f:SetScript("OnDragStart", f.StartMoving); f:SetScript("OnDragStop", f.StopMovingOrSizing)
    local titulo = f:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
    titulo:SetPoint("TOP", 0, -6); titulo:SetText(ns.ORO .. "Darkness Wishlist|r · Importar")
    local ayuda = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    ayuda:SetPoint("TOPLEFT", 14, -32); ayuda:SetPoint("TOPRIGHT", -14, -32); ayuda:SetJustifyH("LEFT")
    ayuda:SetText("En la web: Wishlists › «Copiar para el addon». Pega aquí el texto con " .. ns.ORO .. "Ctrl+V|r y pulsa Importar.")
    local sf = CreateFrame("ScrollFrame", "DarknessWishlistImportarScroll", f, "UIPanelScrollFrameTemplate")
    sf:SetPoint("TOPLEFT", 14, -60); sf:SetPoint("BOTTOMRIGHT", -34, 48)
    local eb = CreateFrame("EditBox", nil, sf)
    eb:SetMultiLine(true); eb:SetMaxLetters(0); eb:SetAutoFocus(true); eb:SetFontObject(ChatFontSmall or GameFontHighlightSmall)
    eb:SetWidth(460)
    eb:SetScript("OnEscapePressed", function() f:Hide() end)
    sf:SetScrollChild(eb)
    local b = CreateFrame("Button", nil, f, "UIPanelButtonTemplate")
    b:SetSize(120, 26); b:SetPoint("BOTTOMRIGHT", -14, 12); b:SetText("Importar")
    b:SetScript("OnClick", function() if ns.Importar(eb:GetText()) then f:Hide() end end)
    f.eb = eb
    tinsert(UISpecialFrames, "DarknessWishlistImportar")
    importar = f
  end
  importar.eb:SetText("")
  importar:Show()
  importar.eb:SetFocus()
end

-- ---------------------------------------------------------------------------
-- Arranque y /dw
-- ---------------------------------------------------------------------------
local f = CreateFrame("Frame")
f:SetScript("OnEvent", function(_, evento, nombre)
  if evento == "ADDON_LOADED" and nombre == ADDON_NAME then
    DarknessWishlistDB = DarknessWishlistDB or {}
    DarknessWishlistDB.pos = DarknessWishlistDB.pos or {}
  elseif evento == "PLAYER_LOGIN" then
    local d = ns.Datos()
    if d and d.importado and ahora() - d.importado > 7 * 86400 then
      ns.Avisar("|cffff9f40la wishlist importada tiene más de una semana.|r Vuelve a copiarla de la web: /dw importar")
    end
  end
end)
f:RegisterEvent("ADDON_LOADED")
f:RegisterEvent("PLAYER_LOGIN")

SLASH_DARKNESSWISHLIST1 = "/dw"
SLASH_DARKNESSWISHLIST2 = "/wishlist"
SlashCmdList.DARKNESSWISHLIST = function(arg)
  arg = (arg or ""):gsub("^%s+", ""):gsub("%s+$", ""):lower()
  if arg == "importar" or arg == "i" then ns.AbrirImportar(); return end
  if arg == "ayuda" then
    ns.Avisar("/dw · abrir el reparto | /dw importar · pegar la wishlist de la web | /dw auto · abrir solo o no al despojar | Alt + clic en un objeto · su reparto")
    return
  end
  if arg == "auto" then
    DarknessWishlistDB.sinAuto = not DarknessWishlistDB.sinAuto
    ns.Avisar(DarknessWishlistDB.sinAuto and "ya no se abre solo al despojar." or "se abre solo al despojar a un jefe.")
    return
  end
  if not ns.Datos() then ns.Avisar("todavía no hay wishlist. Cópiala de la web y pégala con /dw importar."); ns.AbrirImportar(); return end
  if ns.AbrirReparto then ns.AbrirReparto() end
end
