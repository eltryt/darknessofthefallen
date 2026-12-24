-- DotFSync · el botón redondo con el logo de Darkness of the Fallen junto al minimapa (se
-- arrastra alrededor) y su entrada en la bolsa de addons del minimapa (el .toc la declara
-- con AddonCompartmentFunc). Los dos abren la ventana.
local _, ns = ...

local LOGO = "Interface\\AddOns\\DotFSync\\Media\\logo"

local function Ayuda(owner)
	GameTooltip:SetOwner(owner, "ANCHOR_LEFT")
	GameTooltip:AddLine(ns.ACENTO .. "Darkness of the Fallen|r · DotFSync")
	local d = ns.Datos()
	if d then
		GameTooltip:AddLine(("Wishlist: %d deseos · web del %s"):format(d.nDeseos, d.fecha or "?"), 1, 1, 1)
	end
	GameTooltip:AddLine("Clic: abrir o cerrar", 0.8, 0.8, 0.8)
	if owner.arrastrable then GameTooltip:AddLine("Arrastrar: moverlo por el minimapa", 0.8, 0.8, 0.8) end
	GameTooltip:Show()
end

-- La bolsa de addons del minimapa (funciones globales con el nombre que dice el .toc)
function DotFSync_OnCompartmentClick() ns.Alternar() end
function DotFSync_OnCompartmentEnter(_, boton) Ayuda(boton or GameTooltip:GetOwner() or UIParent) end
function DotFSync_OnCompartmentLeave() GameTooltip:Hide() end

-- ---------------------------------------------------------------------------------------
-- Botón del minimapa
-- ---------------------------------------------------------------------------------------
local boton
local function Colocar()
	local o = DotFSyncOpciones.minimapa
	local a = math.rad(o.angulo or 200)
	-- Un poco fuera del borde, como los botones de LibDBIcon
	local r = (Minimap:GetWidth() / 2) + 10
	boton:ClearAllPoints()
	boton:SetPoint("CENTER", Minimap, "CENTER", math.cos(a) * r, math.sin(a) * r)
end

local function Crear()
	local b = CreateFrame("Button", "DotFSyncBotonMinimapa", Minimap)
	b:SetSize(32, 32)
	b:SetFrameStrata("MEDIUM")
	b:SetFrameLevel(8)
	b:RegisterForClicks("AnyUp")
	b:RegisterForDrag("LeftButton")
	b.arrastrable = true

	local fondo = b:CreateTexture(nil, "BACKGROUND")
	fondo:SetSize(24, 24)
	fondo:SetPoint("CENTER")
	fondo:SetColorTexture(0, 0, 0, 1)
	local icono = b:CreateTexture(nil, "ARTWORK")
	icono:SetSize(24, 24)
	icono:SetPoint("CENTER")
	icono:SetTexture(LOGO)
	if icono.SetMask then
		pcall(icono.SetMask, icono, "Interface\\CharacterFrame\\TempPortraitAlphaMask")
		pcall(fondo.SetMask, fondo, "Interface\\CharacterFrame\\TempPortraitAlphaMask")
	end
	local borde = b:CreateTexture(nil, "OVERLAY")
	borde:SetSize(54, 54)
	borde:SetPoint("TOPLEFT")
	borde:SetTexture("Interface\\Minimap\\MiniMap-TrackingBorder")
	b:SetHighlightTexture("Interface\\Minimap\\UI-Minimap-ZoomButton-Highlight")

	b:SetScript("OnClick", function() ns.Alternar() end)
	b:SetScript("OnEnter", Ayuda)
	b:SetScript("OnLeave", function() GameTooltip:Hide() end)
	b:SetScript("OnDragStart", function(self)
		GameTooltip:Hide()
		self:SetScript("OnUpdate", function()
			local mx, my = Minimap:GetCenter()
			local cx, cy = GetCursorPosition()
			local s = Minimap:GetEffectiveScale()
			DotFSyncOpciones.minimapa.angulo = math.deg(math.atan2(cy / s - my, cx / s - mx))
			Colocar()
		end)
	end)
	b:SetScript("OnDragStop", function(self) self:SetScript("OnUpdate", nil) end)
	return b
end

function ns.BotonMinimapa()
	local o = DotFSyncOpciones.minimapa
	if o.oculto then
		if boton then boton:Hide() end
		return
	end
	boton = boton or Crear()
	Colocar()
	boton:Show()
end

function ns.AlternarMinimapa()
	local o = DotFSyncOpciones.minimapa
	o.oculto = not o.oculto
	ns.BotonMinimapa()
	ns.Pintar()
	ns.Avisar(o.oculto and "botón del minimapa oculto. Sigue en la bolsa de addons; se vuelve a enseñar en Ajustes o con /dotf minimapa."
		or "botón del minimapa visible.")
end
