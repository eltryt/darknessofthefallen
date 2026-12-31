-- DotFSync · los addons se pasan los datos, para quien no tiene el programa de escritorio.
--
-- Quien no tiene el programa (emisor) manda su personaje y sus marcas a un oficial de botín
-- que sí lo tiene (receptor) cuando coinciden conectados. El receptor los guarda, su programa
-- los sube tras un /reload, y le devuelve al emisor su wishlist y lo que contestó la web.
--
-- Mensajes (prefijo DotFSync):
--   HERMANDAD  Q                   «¿quién recibe?»
--   HERMANDAD  H;<t>               «yo recibo; mi wishlist de la web es de t»
--   HERMANDAD  S                   «te voy a mandar datos» (prueba que es de la hermandad)
--   HERMANDAD  V;<versión>         la versión de mi addon: al entrar, y a quien dice una más vieja
--   SUSURRO    D;<tx>;<i>;<n>;…    los datos del emisor, en trozos (y el botín que ha dado o recibido al comerciar)
--   SUSURRO    R;<tx>;<i>;<n>;…    la respuesta del receptor, en trozos
--   SUSURRO    F;<t>               «soy oficial y mi wishlist entera es de t (0: no tengo)»
--   SUSURRO    W;<tx>;<i>;<n>;…    la wishlist entera, comprimida: solo a quien tiene rango de oficial
--   BANDA      B;<cadáver>;<id>,…  «al despojar esto he visto estos objetos»: lo que ha caído en la raid
-- Quién manda cada mensaje lo dice el juego, no el mensaje: nadie puede hacerse pasar por otro.
-- El emisor solo se fía de un receptor con rango de oficial en la hermandad, y solo acepta la
-- respuesta de uno al que le ha mandado sus datos.
local _, ns = ...

local PREFIJO = "DotFSync"
local TROZO = 220 -- un mensaje admite 255 bytes
local PAUSA = 1.2 -- segundos entre mensajes: el juego limita a uno por segundo
local MAX_TROZOS = 150
local SALUDO = 600 -- el receptor se anuncia cada 10 minutos
local FRESCO = 60 -- solo se escribe a un receptor recién oído: a uno desconectado, el juego se queja en el chat
local PREGUNTA = 300 -- y si no se oye a ninguno, se pregunta cada 5 minutos
local ESPERA = 240 -- sin respuesta en este tiempo, se vuelve a intentar
local CADUCA = 14 * 86400
local MAX_RECIBIDOS = 50 -- la web no admite más por envío
local RANGO = 2 -- GM, Oficial Banco y Oficial: los rangos del juego se cuentan desde 0
local MAX_ENTERA = 500 -- trozos de la wishlist entera (unos 120 con 1.400 deseos)
local RENOVAR = 1800 -- la entera ocupa minutos: solo se vuelve a pedir si es media hora más nueva
local ESPERA_ENTERA = 600
local MAX_PASES = 40
local FUTURO = 2 * 86400 -- una wishlist con fecha de más adelante es falsa

local Clave = ns.Clave
local function Limpio(v) return (tostring(v or ""):gsub("[;~|%c]", " ")) end
local function Fila(...)
	local l = {}
	for i = 1, select("#", ...) do l[i] = Limpio((select(i, ...))) end
	return table.concat(l, ";")
end
local function Campos(linea)
	local l = {}
	for c in (linea .. ";"):gmatch("(.-);") do l[#l + 1] = c end
	return l
end

-- ---------------------------------------------------------------------------------------
-- Quién soy
-- ---------------------------------------------------------------------------------------
local function VersionPrograma()
	local a, b = tostring(DotFSyncPrograma or ""):match("^(%d+)%.(%d+)")
	return a and tonumber(a) * 100 + tonumber(b) or 0
end
-- Recibe quien tiene el programa y una clave que puede cambiar la wishlist de otros («pasa»).
local function SoyReceptor()
	local d = ns.Op("recibir") and VersionPrograma() >= 104 and ns.Datos()
	return d and d.pasa and IsInGuild() and d or nil
end
local function SoyEmisor() return ns.Op("compartir") and not DotFSyncPrograma and IsInGuild() end
ns.SoyReceptor, ns.SoyEmisor = SoyReceptor, SoyEmisor

local function MiClave()
	local nombre, reino = ns.Identidad()
	if nombre and nombre ~= "" and reino and reino ~= "" then return reino .. "-" .. nombre, nombre, reino end
end

-- ---------------------------------------------------------------------------------------
-- Cola de envío
-- ---------------------------------------------------------------------------------------
local cola, bombeando = {}, false
local fondo = {} -- la wishlist entera: sale cuando no hay nada más que mandar
local function Bloqueado()
	local en = C_ChatInfo.InChatMessagingLockdown
	return (en and en()) or (IsEncounterInProgress and IsEncounterInProgress())
end
local RESULTADO = Enum and Enum.SendAddonMessageResult or {}
local REINTENTAR = {
	[RESULTADO.AddonMessageThrottle or 3] = true,
	[RESULTADO.ChannelThrottle or 8] = true,
	[RESULTADO.AddOnMessageLockdown or 11] = true,
}
local function Bombear()
	local lista = cola[1] and cola or fondo
	local m = lista[1]
	if not m then
		bombeando = false
		return
	end
	local pausa = PAUSA
	if Bloqueado() then
		pausa = 15 -- en mitad de un jefe no se manda nada
	else
		local ok, r = pcall(C_ChatInfo.SendAddonMessage, PREFIJO, m.texto, m.canal, m.destino)
		if ok and REINTENTAR[r] then
			pausa = 5
		else
			table.remove(lista, 1)
			-- Si el otro se ha desconectado, el resto de sus trozos sobra
			if m.tx and (not ok or r == false or (type(r) == "number" and r ~= 0)) then
				for i = #lista, 1, -1 do if lista[i].tx == m.tx then table.remove(lista, i) end end
			end
		end
	end
	C_Timer.After(pausa, Bombear)
end
local function Encolar(texto, canal, destino, tx, lista)
	lista = lista or cola
	lista[#lista + 1] = { texto = texto, canal = canal, destino = destino, tx = tx }
	if not bombeando then
		bombeando = true
		C_Timer.After(0.1, Bombear)
	end
end

-- Corta sin partir una letra con tilde (UTF-8)
local function Trocear(texto)
	local l, i = {}, 1
	while i <= #texto do
		local fin = math.min(#texto, i + TROZO - 1)
		while fin < #texto and fin > i do
			local b = texto:byte(fin + 1)
			if b < 128 or b >= 192 then break end
			fin = fin - 1
		end
		l[#l + 1] = texto:sub(i, fin)
		i = fin + 1
	end
	return l
end
local function Mandar(tipo, texto, destino, lista)
	local l = Trocear(texto)
	if #l == 0 or #l > (lista == fondo and MAX_ENTERA or MAX_TROZOS) then return false end
	local tx = tipo .. math.random(1, 99999)
	for i, trozo in ipairs(l) do
		Encolar(table.concat({ tipo, tx, i, #l, trozo }, ";"), "WHISPER", destino, tx, lista)
	end
	return true
end

local partes = {}
-- El texto entero cuando llega el último trozo.
local function Juntar(quien, tipo, tx, i, n, trozo)
	i, n = tonumber(i), tonumber(n)
	if not i or not n or i < 1 or i > n or n > (tipo == "W" and MAX_ENTERA or MAX_TROZOS) then return nil end
	local k = tipo .. quien
	local p = partes[k]
	if not p or p.tx ~= tx or p.n ~= n then
		p = { tx = tx, n = n, van = 0 }
		partes[k] = p
	end
	if not p[i] then
		p[i] = trozo
		p.van = p.van + 1
	end
	if p.van < n then return nil end
	partes[k] = nil
	return table.concat(p, "", 1, n)
end

-- ---------------------------------------------------------------------------------------
-- Emisor
-- ---------------------------------------------------------------------------------------
local receptores = {} -- [clave del nombre] = { quien, t, web }
local mandados = {} -- a quién se le han mandado datos en esta sesión
local enviando -- { k, t, firma, inicio }
local ultimaPregunta = -PREGUNTA

local function Objetos(l, letra, lista)
	for _, o in ipairs(lista or {}) do
		l[#l + 1] = Fila(letra, o.id, o.cantidad or 1, o.calidad, o.ilvl, o.hueco, o.nombre)
	end
end
-- El texto que se manda, y su firma (sin la hora, para no repetir lo mismo).
-- copia: la que se quedan todos (Copias.lua), nunca con bolsas, banco ni oro.
local function Empaquetar(copia)
	local clave, nombre, reino = MiClave()
	local c = clave and ns.Registro()
	if not c or not c.capturado then return nil end
	local l = {}
	for _, p in ipairs(c.profesiones or {}) do l[#l + 1] = Fila("F", p.id, p.nombre, p.nivel, p.max) end
	Objetos(l, "E", c.equipo)
	if ns.Op("compartirTodo") and not copia then
		if c.oro then l[#l + 1] = Fila("O", c.oro) end
		if c.bolsasFecha then
			l[#l + 1] = Fila("b", "")
			Objetos(l, "B", c.bolsas)
		end
		if c.bancoFecha then
			l[#l + 1] = Fila("k", c.bancoFecha)
			Objetos(l, "K", c.banco)
		end
	end
	for _, m in ipairs(ns.MarcasSinRespuesta(clave)) do
		l[#l + 1] = Fila("M", m.id, m.e, m.p, m.jefe, m.t, m.nota and "n" .. m.nota, m.mano) -- la «n»: también una nota borrada cuenta
	end
	if not copia and ns.Op("pases") then
		for _, x in ipairs(c.pases or {}) do l[#l + 1] = Fila("X", x.id, x.t, x.dio and 1 or 0, x.otro, x.nombre, x.botin) end
	end
	local cuerpo = table.concat(l, "~")
	local suma = 5381
	for i = 1, #cuerpo do suma = (suma * 33 + cuerpo:byte(i)) % 4294967296 end
	local cabecera = Fila("P", nombre, reino, c.clase, c.claseNombre, c.raza, c.faccion, c.nivel, c.capturado, c.sinPuesto and "0" or "")
	return cabecera .. "~" .. cuerpo, #cuerpo .. ":" .. suma, clave
end

local function UltimoPase()
	local c = ns.Op("pases") and ns.Registro()
	local l = c and c.pases or {}
	return l[#l] and l[#l].t or 0
end

-- ¿Tiene rango de oficial? Sin la lista de la hermandad todavía, no: se pide y se mira la próxima vez.
local function EsOficial(k)
	local n = GetNumGuildMembers and GetNumGuildMembers() or 0
	if n == 0 and C_GuildInfo and C_GuildInfo.GuildRoster then C_GuildInfo.GuildRoster() end
	for i = 1, n do
		local nombre, _, rango = GetGuildRosterInfo(i)
		if nombre and Clave(nombre) == k then return rango ~= nil and rango <= RANGO end
	end
	return false
end

-- Manda a un receptor conectado si hay algo nuevo que contar o que saber.
local function Considerar()
	if not SoyEmisor() or Bloqueado() then return end
	if enviando and GetTime() - enviando.t < ESPERA then return end
	enviando = nil
	local mejor, web = nil, 0
	for k, r in pairs(receptores) do
		if EsOficial(k) then
			web = math.max(web, r.web)
			if GetTime() - r.t < FRESCO and (not mejor or r.web > receptores[mejor].web) then mejor = k end
		end
	end
	local texto, firma, clave = Empaquetar()
	if not texto then return end
	DotFSyncDB.envios = DotFSyncDB.envios or {}
	DotFSyncDB.prestadas = DotFSyncDB.prestadas or {}
	local antes, prestada = DotFSyncDB.envios[clave], DotFSyncDB.prestadas[clave]
	if mejor then web = receptores[mejor].web end
	local sabida = antes and prestada and prestada.t >= web
	local alDia = sabida and antes.firma == firma
	-- Las bolsas cambian a cada rato: como mucho, un envío cada 10 minutos (las marcas y los pases no esperan)
	local pronto = sabida and time() - antes.t < SALUDO and math.max(ns.UltimaMarca(clave), UltimoPase()) <= antes.inicio
	if alDia or pronto then return end
	if not mejor then
		if GetTime() - ultimaPregunta > PREGUNTA then
			ultimaPregunta = GetTime()
			Encolar("Q", "GUILD")
		end
		return
	end
	Encolar("S", "GUILD")
	if Mandar("D", texto, receptores[mejor].quien) then
		mandados[mejor] = true
		-- La espera cuenta desde que salga el último trozo
		enviando = { k = mejor, t = GetTime() + #cola * PAUSA, firma = firma, inicio = time() }
	elseif ns.Op("compartirTodo") and not ns.avisadoGrande then
		ns.avisadoGrande = true
		ns.Avisar("tus bolsas y tu banco son demasiado grandes para pasarlos. Apaga «También bolsas, banco y oro» en Ajustes.")
	end
end

-- La respuesta: tu wishlist de la web y lo que contestó a tus marcas.
local function RecibirRespuesta(k, quien, texto)
	if not mandados[k] or not SoyEmisor() then return end
	local clave = MiClave()
	texto = texto:gsub("~", "\n")
	local t = tonumber(texto:match("^DWISH;1;[^;\n]*;(%d+);mia"))
	if not clave or not t or t > time() + FUTURO then return end
	DotFSyncDB.prestadas = DotFSyncDB.prestadas or {}
	local antes = DotFSyncDB.prestadas[clave]
	local respuestas = antes and antes.respuestas or {}
	for id, tm, r, motivo in texto:gmatch("\nS;(%d+);(%d+);(%a+);([^\n]*)") do
		respuestas[id .. "|" .. tm] = { r = r, texto = motivo }
	end
	if antes and antes.t > t then texto, t = antes.texto, antes.t end
	DotFSyncDB.prestadas[clave] = { t = t, texto = texto, respuestas = respuestas, bajada = time(), de = quien }
	if enviando and enviando.k == k then
		DotFSyncDB.envios[clave] = { firma = enviando.firma, inicio = enviando.inicio, t = time(), a = quien }
		enviando = nil
	end
	ns.Refrescar()
	ns.LimpiarMarcas()
	ns.Pintar()
end

local programado
function ns.AlMarcar()
	ns.CopiarMarca()
	if programado or not SoyEmisor() then return end
	programado = true
	C_Timer.After(20, function()
		programado = false
		Considerar()
	end)
end

-- ---------------------------------------------------------------------------------------
-- Receptor
-- ---------------------------------------------------------------------------------------
local deHermandad = {} -- quién ha hablado por el canal de hermandad en esta sesión
local ultimoSaludo, saludoPendiente = -SALUDO, false

local function Saludar()
	saludoPendiente = false
	local d = SoyReceptor()
	if not d or Bloqueado() then return end
	ultimoSaludo = GetTime()
	Encolar("H;" .. (d.t or 0), "GUILD")
end

local function Desempaquetar(texto, quien)
	local ahora = time()
	local c, marcas
	for linea in (texto .. "~"):gmatch("(.-)~") do
		local f = Campos(linea)
		local tipo = f[1]
		if tipo == "P" and not c then
			c = {
				nombre = f[2], reino = f[3], clase = f[4], claseNombre = f[5], raza = f[6], faccion = f[7],
				nivel = tonumber(f[8]), capturado = math.min(tonumber(f[9]) or 0, ahora),
				profesiones = {}, equipo = {}, de = quien, recibido = ahora,
				sinPuesto = f[10] == "0" or nil,
			}
			marcas = {}
		elseif not c then
			return nil
		elseif tipo == "F" then
			table.insert(c.profesiones, { id = tonumber(f[2]), nombre = f[3], nivel = tonumber(f[4]), max = tonumber(f[5]) })
		elseif tipo == "O" then
			c.oro = tonumber(f[2])
		elseif tipo == "b" then
			c.bolsas, c.bolsasFecha = {}, c.capturado
		elseif tipo == "k" then
			c.banco, c.bancoFecha = {}, tonumber(f[2])
		elseif tipo == "E" or tipo == "B" or tipo == "K" then
			local lista = tipo == "E" and c.equipo or tipo == "B" and c.bolsas or c.banco
			local id = tonumber(f[2])
			if type(lista) == "table" and id then
				local icono = ns.Icono(id)
				local hueco = tonumber(f[6])
				table.insert(lista, {
					id = id, cantidad = tonumber(f[3]) or 1, calidad = tonumber(f[4]), ilvl = tonumber(f[5]),
					hueco = hueco, huecoNombre = hueco and ns.HUECOS[hueco], nombre = f[7],
					icono = type(icono) == "number" and icono ~= 134400 and icono or nil,
				})
			end
		elseif tipo == "X" then
			local id, t = tonumber(f[2]), tonumber(f[3])
			c.pases = c.pases or {}
			if id and t and (f[5] or "") ~= "" and #c.pases < MAX_PASES then
				table.insert(c.pases, { id = id, t = math.min(t, ahora), dio = f[4] == "1", otro = f[5], nombre = f[6], botin = tonumber(f[7]) })
			end
		elseif tipo == "M" then
			local id, t = tonumber(f[2]), tonumber(f[6])
			if id and t and (ns.ESTADOS[f[3]] or f[3] == "X") then
				marcas[#marcas + 1] = {
					id = id, e = f[3], p = tonumber(f[4]), jefe = f[5] ~= "" and f[5] or nil, t = math.min(t, ahora),
					nota = f[7] and f[7]:match("^n(.*)$") or nil,
					mano = (f[8] == "P" or f[8] == "S") and f[8] or nil,
				}
			end
		end
	end
	return c, marcas
end

-- Solo se acepta el personaje que habla (el nombre lo pone el juego).
local function EsSuyo(nombre, quien)
	local a, b = Clave(nombre), Clave(quien)
	return a ~= "" and (a == b or (not b:find(" ") and a:match("^(%S+)") == b))
end

-- t: de cuándo es. Se guarda para el programa, y sus marcas de ahora sustituyen a las de antes.
local function GuardarRecibido(clave, c, marcas, t)
	local db = DotFSyncDB
	db.recibidos = db.recibidos or {}
	-- Las copias que pasan otros no traen los pases: se quedan los que contó el jugador
	if not c.pases and db.recibidos[clave] then c.pases = db.recibidos[clave].pases end
	c.t, c.conMarcas = t, #marcas > 0 or nil
	db.recibidos[clave] = c
	-- Si no caben, sobra la más vieja de las que no traen marcas
	local n, vieja, menor = 0, nil, nil
	for k, r in pairs(db.recibidos) do
		n = n + 1
		local peso = (r.t or r.recibido or 0) + (r.conMarcas and CADUCA * 10 or 0)
		if not menor or peso < menor then vieja, menor = k, peso end
	end
	if n > MAX_RECIBIDOS then db.recibidos[vieja] = nil else vieja = nil end
	if vieja == clave then return end
	local quedan = {}
	for _, m in ipairs(db.marcasRecibidas or {}) do if m.clave ~= clave and m.clave ~= vieja then quedan[#quedan + 1] = m end end
	for _, m in ipairs(marcas) do
		m.clave, m.personaje = clave, c.nombre
		quedan[#quedan + 1] = m
	end
	db.marcasRecibidas = quedan
	ns.Pintar()
end

local function RecibirDatos(k, quien, texto)
	local d = SoyReceptor()
	if not d or not deHermandad[k] then return end
	local c, marcas = Desempaquetar(texto, quien)
	if not c or c.reino == "" or not EsSuyo(c.nombre, quien) then return end
	local clave = c.reino .. "-" .. c.nombre
	GuardarRecibido(clave, c, marcas, GetServerTime())

	-- La respuesta: su parte de la wishlist y lo que la web dijo de sus marcas
	local yo = Clave(c.nombre)
	local corta = yo:match("^(%S+)") or yo
	if not d.raiders[yo] and d.raiders[corta] then yo = corta end
	local r = d.raiders[yo]
	local l = { Fila("DWISH", 1, d.fecha, d.t, "mia") }
	if r then l[#l + 1] = Fila("R", r.n, r.clase, "", "", r.entero, r.spec or "") end
	for _, w in ipairs(d.porJugador[yo] or {}) do
		l[#l + 1] = Fila("W", w.id, r and r.n or c.nombre, w.e, w.p, w.tiene and 1 or 0, w.nota, r and r.entero or c.nombre)
	end
	for id, manos in pairs(d.manos[yo] or {}) do
		for mano, w in pairs(manos) do
			l[#l + 1] = Fila("H", id, r and r.entero or c.nombre, mano, w.e, w.p, w.tiene and 1 or 0, w.nota)
		end
	end
	for _, o in ipairs(d.recibidos[yo] or {}) do
		l[#l + 1] = Fila("L", r and r.entero or c.nombre, o.id or 0, o.e, o.t, o.nombre, o.jefe)
	end
	for _, m in ipairs(marcas) do
		local s = type(DotFSyncRespuestas) == "table" and DotFSyncRespuestas[clave .. "|" .. m.id .. "|" .. m.t]
		if s then l[#l + 1] = Fila("S", m.id, m.t, s.r, s.texto) end
	end
	Mandar("R", table.concat(l, "~"), quien)
end

-- ---------------------------------------------------------------------------------------
-- La wishlist entera, para los oficiales que no la bajan con el programa
-- ---------------------------------------------------------------------------------------
local pedida -- { k, t }: a quién se la he pedido
local fallidos = {} -- a quién se la pedí y no contestó (su addon es más viejo): el último de la lista
local ultimaPreguntaEntera = -PREGUNTA

local function Codigo() return C_EncodingUtil and C_EncodingUtil.CompressString and C_EncodingUtil.EncodeBase64 and C_EncodingUtil end
-- La que me pasaron con este personaje, o nil.
local function MiEntera()
	local e = DotFSyncDB and DotFSyncDB.entera
	return e and e.para == MiClave() and e or nil
end
-- La necesita un oficial cuyo programa no la baja entera (no lo tiene, o su clave solo ve lo suyo).
local function QuieroEntera()
	if not ns.Op("entera") or not IsInGuild() or not Codigo() or ns.EnteraPropia() then return false end
	return EsOficial(Clave((ns.Identidad())))
end
ns.QuieroEntera, ns.MiEntera = QuieroEntera, MiEntera

local function PedirEntera()
	if Bloqueado() then return end
	local e = MiEntera()
	if not QuieroEntera() then
		-- Quien deja de ser oficial (y no es que falte la lista de la hermandad) deja de tenerla
		if e and not ns.EnteraPropia() and (not IsInGuild() or (GetNumGuildMembers() or 0) > 0) then
			DotFSyncDB.entera = nil
			ns.Refrescar()
			ns.Pintar()
		end
		return
	end
	if pedida then
		if GetTime() - pedida.t < ESPERA_ENTERA then return end
		fallidos[pedida.k] = true
		pedida = nil
	end
	local tengo, mejor = e and e.t or 0, nil
	local oida = false
	for k, r in pairs(receptores) do
		if GetTime() - r.t < FRESCO and EsOficial(k) then
			oida = true
			local otro = mejor and receptores[mejor]
			if r.web > tengo + (e and RENOVAR or 0)
				and (not otro or (fallidos[mejor] and not fallidos[k]) or (fallidos[mejor] == fallidos[k] and r.web > otro.web)) then
				mejor = k
			end
		end
	end
	if mejor then
		pedida = { k = mejor, t = GetTime() }
		Encolar("F;" .. tengo, "WHISPER", receptores[mejor].quien)
	elseif not e and not oida and GetTime() - math.max(ultimaPreguntaEntera, ultimaPregunta) > PREGUNTA then
		ultimaPreguntaEntera = GetTime()
		Encolar("Q", "GUILD")
	end
end

-- Un oficial me la pide. El rango lo dice la lista de la hermandad, no el mensaje.
local function DarEntera(k, quien, tiene)
	local d, U = SoyReceptor(), Codigo()
	if not d or not U or not ns.Op("entera") or not EsOficial(k) or (d.t or 0) <= tiene then return end
	for _, m in ipairs(fondo) do if m.destino == quien then return end end
	local texto = DotFSyncWishlist.texto:gsub("\r", ""):gsub("^(%s*DWISH;1;[^\n]-);pasa", "%1", 1)
	Mandar("W", U.EncodeBase64(U.CompressString(texto, 0)), quien, fondo) -- 0: Deflate
end

local function RecibirEntera(k, quien, codigo)
	if not pedida or pedida.k ~= k then return end
	pedida = nil
	local U = Codigo()
	local bien, texto = pcall(function() return U.DecompressString(U.DecodeBase64(codigo), 0) end)
	if not bien or type(texto) ~= "string" or not QuieroEntera() then return end
	local t = tonumber(texto:match("^%s*DWISH;1;[^;\n]*;(%d+)%s*\n"))
	local antes = MiEntera()
	if not t or t > time() + FUTURO or (antes and antes.t >= t) then return end
	DotFSyncDB = DotFSyncDB or {}
	DotFSyncDB.entera = { para = MiClave(), t = t, texto = texto, bajada = time(), de = quien }
	fallidos[k] = nil
	ns.Refrescar()
	ns.Pintar()
	if not antes then ns.Avisar("ya tienes la wishlist de toda la hermandad: te la ha pasado " .. quien .. ". Ábrela con /dotf") end
end

-- Copias.lua las cambia por las suyas. Con el juego abierto al actualizar, un /reload todavía no la carga.
function ns.CopiarMarca() end
function ns.OirCopias() end
function ns.OlvidarCopias() end
function ns.CuantasCopias() return 0 end

-- Lo que usa Copias.lua
ns.Entre = {
	Empaquetar = Empaquetar, Desempaquetar = Desempaquetar, GuardarRecibido = GuardarRecibido,
	Trocear = Trocear, Juntar = Juntar, Encolar = Encolar, Ocupada = function() return cola[1] ~= nil or Bloqueado() end,
}

-- Lo recibido hace tiempo ya se subió: no se guarda para siempre.
function ns.LimpiarRecibidos()
	local db = DotFSyncDB
	if not db then return end
	for clave, c in pairs(db.recibidos or {}) do
		if time() - (c.recibido or 0) > CADUCA then db.recibidos[clave] = nil end
	end
	-- Una wishlist prestada con fecha del futuro es falsa, y taparía las buenas
	for clave, p in pairs(db.prestadas or {}) do
		if (p.t or 0) > time() + FUTURO then db.prestadas[clave] = nil end
	end
	if db.entera and ((db.entera.t or 0) > time() + FUTURO or time() - (db.entera.bajada or 0) > CADUCA) then db.entera = nil end
	local quedan = {}
	for _, m in ipairs(db.marcasRecibidas or {}) do
		if db.recibidos and db.recibidos[m.clave] then quedan[#quedan + 1] = m end
	end
	db.marcasRecibidas = quedan
end

-- ---------------------------------------------------------------------------------------
-- La versión del addon: quien lleva una vieja se entera por los demás, tenga o no el programa
-- ---------------------------------------------------------------------------------------
local dicha, contestar = -60, false
local function DecirVersion()
	contestar = false
	if not IsInGuild() or GetTime() - dicha < 60 then return end
	dicha = GetTime()
	Encolar("V;" .. ns.VersionAddon(), "GUILD")
end
local function OirVersion(v)
	local mia = ns.VersionAddon()
	if ns.MasNueva(v, mia) then
		contestar = false
		if ns.MasNueva(v, DotFSyncOpciones.nueva or mia) then
			DotFSyncOpciones.nueva = v
			ns.AvisarNovedades()
		end
	elseif v == mia then
		contestar = false -- ya se lo ha dicho otro
	elseif not contestar then
		contestar = true
		C_Timer.After(math.random(2, 12), function() if contestar then DecirVersion() end end)
	end
end

-- ---------------------------------------------------------------------------------------
-- Eventos
-- ---------------------------------------------------------------------------------------
local function AlOir(texto, canal, quien)
	local k = Clave(quien)
	local yo = ns.Identidad()
	if k == "" or k == Clave(yo) then return end
	if canal == "GUILD" then
		deHermandad[k] = true
		local version = texto:match("^V;(%d%d?%.%d%d?%d?%.%d%d?%d?)$")
		if version then return OirVersion(version) end
		local web = texto:match("^H;(%d+)$")
		if web and tonumber(web) <= time() + FUTURO then
			receptores[k] = { quien = quien, t = GetTime(), web = tonumber(web) }
			-- Cada uno espera un poco distinto, para no escribir todos a la vez al receptor
			if SoyEmisor() then C_Timer.After(math.random(2, 25), Considerar) end
			C_Timer.After(math.random(3, 25), PedirEntera)
		elseif texto == "Q" and SoyReceptor() and not saludoPendiente and GetTime() - ultimoSaludo > 45 then
			saludoPendiente = true
			C_Timer.After(math.random(1, 5), Saludar)
		else
			ns.OirCopias(k, quien, texto)
		end
	elseif canal == "RAID" then
		ns.OirCaido(texto)
	elseif canal == "WHISPER" then
		local tiene = texto:match("^F;(%d+)$")
		if tiene then return DarEntera(k, quien, tonumber(tiene)) end
		local tipo, tx, i, n, trozo = texto:match("^([DRW]);(%w+);(%d+);(%d+);(.*)$")
		if not tipo then return end
		if tipo == "D" and not (deHermandad[k] and SoyReceptor()) then return end
		if tipo == "R" and not mandados[k] then return end
		if tipo == "W" then
			if not pedida or pedida.k ~= k then return end
			pedida.t = GetTime() -- está llegando
		end
		local entero = Juntar(k, tipo, tx, i, n, trozo)
		if not entero then return end
		if tipo == "D" then RecibirDatos(k, quien, entero)
		elseif tipo == "W" then RecibirEntera(k, quien, entero)
		else RecibirRespuesta(k, quien, entero) end
	end
end

local f = CreateFrame("Frame")
f:SetScript("OnEvent", function(_, evento, prefijo, texto, canal, quien)
	if evento == "PLAYER_LOGIN" then
		C_ChatInfo.RegisterAddonMessagePrefix(PREFIJO)
		-- La hermandad tarda un poco en estar lista al entrar
		if C_GuildInfo and C_GuildInfo.GuildRoster then C_GuildInfo.GuildRoster() end
		C_Timer.After(15, function()
			if SoyReceptor() then Saludar() else Considerar() end
			DecirVersion()
		end)
		C_Timer.NewTicker(60, function()
			if SoyReceptor() then
				if GetTime() - ultimoSaludo >= SALUDO then Saludar() end
			else
				Considerar()
				PedirEntera()
			end
		end)
		return
	end
	-- Durante un jefe el juego puede ocultar estos textos a los addons: un fallo aquí no molesta
	pcall(function()
		if prefijo == PREFIJO then AlOir(texto, canal, quien) end
	end)
end)
if C_ChatInfo and C_ChatInfo.RegisterAddonMessagePrefix and C_ChatInfo.SendAddonMessage then
	f:RegisterEvent("PLAYER_LOGIN")
	f:RegisterEvent("CHAT_MSG_ADDON")
end

-- ---------------------------------------------------------------------------------------
-- Lo que se reparte con Gargul: lo anuncia en el chat de la banda y aquí se apunta, aunque tú no
-- lo tengas. El programa lo sube con lo del RCLootCouncil. Gargul no dice con qué se pidió.
-- ---------------------------------------------------------------------------------------
local ANUNCIO = "^{rt%d} Gargul : .-|Hitem:(%d+).-|h%[(.-)%]|h|r "
local GANADOR = { "was awarded to (.-)%. Congrats!", "se adjudicó a (.-)%. ¡Enhorabuena!" }
local MAX_ENTREGAS = 300
local REPETIDO = 10 -- el mismo aviso dos veces seguidas es el mismo objeto
local ultimoJefe -- { nombre, zona }

-- Solo vale lo que anuncia un oficial, el líder de la banda o un ayudante.
local function PuedeRepartir(k)
	if k == Clave((ns.Identidad())) or EsOficial(k) then return true end
	for i = 1, IsInRaid() and GetNumGroupMembers() or 0 do
		local nombre, rango = GetRaidRosterInfo(i)
		if nombre and Clave(nombre) == k then return (rango or 0) > 0 end
	end
	return false
end

local function ApuntarEntrega(texto, quien)
	local id, objeto = texto:match(ANUNCIO)
	if not id or not ns.Op("gargul") then return end
	local jugador
	for _, frase in ipairs(GANADOR) do jugador = jugador or texto:match(frase) end
	if not jugador or not PuedeRepartir(Clave(quien)) then return end
	local ahora = GetServerTime()
	local db = DotFSyncDB
	db.entregas = db.entregas or {}
	for i = #db.entregas, 1, -1 do
		local e = db.entregas[i]
		if ahora - e.t > REPETIDO then break end
		if e.idObjeto == tonumber(id) and e.jugador == jugador then return end
	end
	local zona = GetInstanceInfo()
	table.insert(db.entregas, {
		id = ahora .. "-" .. id, t = ahora, jugador = jugador, objeto = objeto, idObjeto = tonumber(id),
		banda = zona, jefe = ultimoJefe and ultimoJefe.zona == zona and ultimoJefe.nombre or nil, reparte = quien,
	})
	while #db.entregas > MAX_ENTREGAS do table.remove(db.entregas, 1) end
end

local g = CreateFrame("Frame")
g:SetScript("OnEvent", function(_, evento, a, b, _, _, exito)
	-- El juego puede ocultar estos textos a los addons: un fallo aquí no molesta
	pcall(function()
		if evento == "ENCOUNTER_END" then
			if exito == 1 then ultimoJefe = { nombre = b, zona = (GetInstanceInfo()) } end
		else
			ApuntarEntrega(a, b)
		end
	end)
end)
for _, evento in ipairs({ "ENCOUNTER_END", "CHAT_MSG_RAID", "CHAT_MSG_RAID_LEADER", "CHAT_MSG_RAID_WARNING", "CHAT_MSG_PARTY", "CHAT_MSG_PARTY_LEADER" }) do
	pcall(g.RegisterEvent, g, evento)
end

-- ---------------------------------------------------------------------------------------
-- El botín que cambia de manos: Gargul y el RCLootCouncil dicen a quién se le asigna, pero no si luego
-- se lo da a otro. El juego solo se lo cuenta a los dos que comercian: con que uno lleve el addon, basta.
-- Se apunta en el personaje (pases) y la web lo compara con su historial; un oficial lo confirma.
-- ---------------------------------------------------------------------------------------
local trato -- { otro, da = {enlaces}, toma = {enlaces} }
local function Visible(v) return v ~= nil and v ~= "" and not (issecretvalue and issecretvalue(v)) end

local function ConQuien()
	local nombre = ns.Identidad("NPC") -- en la ventana de comercio, el otro es la unidad «NPC»
	if not Visible(nombre) then
		nombre = TradeFrameRecipientNameText and TradeFrameRecipientNameText:GetText()
	end
	return Visible(nombre) and (nombre:gsub("%s*%(%*%)$", "")) or nil
end
local function Ofrecido(leer)
	local l = {}
	for i = 1, MAX_TRADABLE_ITEMS or 6 do -- el último hueco de la ventana no se entrega
		local enlace = leer and leer(i)
		if Visible(enlace) then l[#l + 1] = enlace end
	end
	return l
end
-- Solo botín: el de las raids o cualquier objeto épico. Pociones, materiales y oro no se apuntan.
local function EsBotin(id) return ns.DelBotin(id) ~= nil or (select(3, ns.InfoObjeto(id)) or 0) >= 4 end

local function ApuntarPases()
	local c = trato and trato.otro and ns.Op("pases") and ns.Registro()
	if not c then return end
	c.pases = c.pases or {}
	for _, lado in ipairs({ { trato.da or {}, true }, { trato.toma or {}, false } }) do
		for _, enlace in ipairs(lado[1]) do
			local id = tonumber(enlace:match("item:(%d+)"))
			if id and EsBotin(id) then
				table.insert(c.pases, { id = id, nombre = enlace:match("|h%[(.-)%]|h"), otro = trato.otro, dio = lado[2], t = GetServerTime() })
			end
		end
	end
	while #c.pases > MAX_PASES do table.remove(c.pases, 1) end
end

function ns.LimpiarPases()
	for _, c in pairs(DotFSyncDB and DotFSyncDB.personajes or {}) do
		for i = #(c.pases or {}), 1, -1 do
			if time() - (c.pases[i].t or 0) > CADUCA then table.remove(c.pases, i) end
		end
	end
end

-- Lo que se dio antes, o sin que el addon lo viera, lo dice quien lo ganó en «Recibido». Lleva la hora en
-- que se lo asignaron (botin), para que la web sepa de qué entrega habla.
-- o: una fila de ns.Recibidos.
local function EsDe(x, o) return x.botin == o.t and (o.id and x.id == o.id or not o.id and x.nombre == o.nombre) end
function ns.PaseDe(o)
	local c = ns.Op("pases") and ns.Registro()
	for _, x in ipairs(c and c.pases or {}) do if EsDe(x, o) then return x end end
end
-- quien: el nombre entero; «?», no se acuerda; nil, al final no lo pasó
function ns.DecirPase(o, quien)
	local c = ns.Op("pases") and ns.Registro()
	if not c or not o.t or o.t <= 0 then return false end
	c.pases = c.pases or {}
	for i = #c.pases, 1, -1 do if EsDe(c.pases[i], o) then table.remove(c.pases, i) end end
	if quien then
		table.insert(c.pases, { id = o.id or 0, nombre = o.nombre, otro = quien, dio = true, t = GetServerTime(), botin = o.t })
		while #c.pases > MAX_PASES do table.remove(c.pases, 1) end
	end
	ns.AlMarcar()
	return true
end

-- A quién se lo pudo pasar: la hermandad, la banda y los de la wishlist. { n, clase }, por nombre
function ns.Gente()
	local l, vistos, yo = {}, {}, Clave((ns.Identidad()) or "")
	local function Poner(nombre, clase)
		if not Visible(nombre) then return end
		nombre = nombre:gsub("%-.*$", "")
		local k = Clave(nombre)
		if k == "" or k == yo or vistos[k] then return end
		vistos[k] = true
		l[#l + 1] = { n = nombre, clase = clase }
	end
	local d = ns.Datos()
	for _, r in pairs(d and d.raiders or {}) do Poner(r.entero or r.n, r.clase) end
	for i = 1, GetNumGuildMembers() or 0 do
		local nombre, _, _, _, _, _, _, _, _, _, clase = GetGuildRosterInfo(i)
		Poner(nombre, clase)
	end
	for i = 1, IsInRaid() and GetNumGroupMembers() or 0 do
		local nombre, _, _, _, _, clase = GetRaidRosterInfo(i)
		Poner(nombre, clase)
	end
	table.sort(l, function(a, b) return a.n < b.n end)
	return l
end

local comercio = CreateFrame("Frame")
comercio:SetScript("OnEvent", function(_, evento, a, b)
	-- El juego puede ocultar nombres a los addons: un fallo aquí no molesta
	pcall(function()
		if evento == "TRADE_SHOW" then
			trato = { otro = ConQuien() }
		elseif evento == "TRADE_ACCEPT_UPDATE" then
			-- Si alguien cambia algo, el juego retira el «aceptar» de los dos: lo último aceptado es lo que se entrega
			if trato and (a == 1 or b == 1) then
				trato.otro = ConQuien() or trato.otro
				trato.da, trato.toma = Ofrecido(GetTradePlayerItemLink), Ofrecido(GetTradeTargetItemLink)
			end
		elseif trato and ((ERR_TRADE_COMPLETE and b == ERR_TRADE_COMPLETE) or (LE_GAME_ERR_TRADE_COMPLETE and a == LE_GAME_ERR_TRADE_COMPLETE)) then
			ApuntarPases()
			trato = nil
		end
	end)
end)
for _, evento in ipairs({ "TRADE_SHOW", "TRADE_ACCEPT_UPDATE", "UI_INFO_MESSAGE" }) do
	pcall(comercio.RegisterEvent, comercio, evento)
end

-- ---------------------------------------------------------------------------------------
-- Todo lo que ha caído en la raid, para la votación del final. Se junta de cuatro sitios: lo que ves al
-- despojar, lo que ven al despojar los demás de la banda que llevan el addon, los avisos de botín del chat
-- y lo que se pone a votar en el RCLootCouncil. Vale para la noche: a las 8 horas sin nada nuevo, se vacía.
-- ---------------------------------------------------------------------------------------
local NOCHE = 8 * 3600
local MAX_CAIDO = 200
local function EnRaid() return IsInRaid() and select(2, GetInstanceInfo()) == "raid" end
local function Noche(crear)
	local c = DotFSyncDB and DotFSyncDB.caido
	if c and GetServerTime() - c.t > NOCHE then
		DotFSyncDB.caido, c = nil, nil
	end
	if not c and crear and DotFSyncDB then
		c = { t = GetServerTime(), inicio = GetServerTime(), objetos = {} }
		DotFSyncDB.caido = c
	end
	return c
end
-- de: de dónde se sabe (el cadáver, «chat» o «votos»); cuantos: los que se han visto ahí.
-- El mismo objeto visto por dos sitios es el mismo: cuenta el sitio que más vio. Entre cadáveres, se suman.
local function Apuntar(id, de, cuantos)
	local c = EsBotin(id) and Noche(true)
	if not c then return false end
	local o = c.objetos[id]
	if not o then
		local n = 0
		for _ in pairs(c.objetos) do n = n + 1 end
		if n >= MAX_CAIDO then return false end
		o = { t = GetServerTime(), de = {} }
		c.objetos[id] = o
	end
	if (o.de[de] or 0) >= cuantos then return false end
	o.de[de] = cuantos
	if not o.jefe and ultimoJefe and ultimoJefe.zona == (GetInstanceInfo()) then o.jefe = ultimoJefe.nombre end
	c.t = GetServerTime()
	return true
end

-- { id, n (cuántos), jefe (nombre), para = { a quién se le ha dado con Gargul } }, lo último primero
function ns.Caido()
	local c, l = Noche(), {}
	if not c then return l end
	for id, o in pairs(c.objetos) do
		local suma = 0
		for de, n in pairs(o.de) do if de ~= "chat" and de ~= "votos" then suma = suma + n end end
		local info = ns.DelBotin(id)
		l[#l + 1] = { id = id, t = o.t, n = math.max(suma, o.de.chat or 0, o.de.votos or 0), jefe = info and info.jefe.nombre or o.jefe or "", para = {} }
	end
	for _, e in ipairs(DotFSyncDB.entregas or {}) do
		if e.t >= c.inicio then
			for _, x in ipairs(l) do if x.id == e.idObjeto then x.para[#x.para + 1] = e.jugador end end
		end
	end
	table.sort(l, function(a, b)
		if a.t ~= b.t then return a.t > b.t end
		return a.id < b.id
	end)
	return l
end

-- Lo mismo dicho una sola vez por cadáver: { [id] = cuántos }
local function DeUnCadaver(cadaver, cuenta)
	local nuevo = false
	for id, n in pairs(cuenta) do nuevo = Apuntar(id, cadaver, n) or nuevo end
	if nuevo then ns.CaidoNuevo() end
	return nuevo
end
local function AlDespojar()
	if not EnRaid() then return end
	local cadaveres = {}
	for i = 1, GetNumLootItems() do
		local enlace = GetLootSlotLink(i)
		local id = Visible(enlace) and tonumber(enlace:match("item:(%d+)"))
		if id and EsBotin(id) then
			-- De un cadáver o un cofre, lo que lo distingue de otro igual; sin ella, el jefe
			local guid = GetLootSourceInfo and GetLootSourceInfo(i)
			local cual = Visible(guid) and guid:match("(%d+%-%x+)$") or "x"
			cadaveres[cual] = cadaveres[cual] or {}
			cadaveres[cual][id] = (cadaveres[cual][id] or 0) + 1
		end
	end
	for cual, cuenta in pairs(cadaveres) do
		-- Solo lo cuenta a la banda quien ve algo que no sabía: si ya lo ha dicho otro, no se repite
		if DeUnCadaver(cual, cuenta) and cual ~= "x" and ns.Op("compartir") then
			local ids = {}
			for id, n in pairs(cuenta) do for _ = 1, n do ids[#ids + 1] = id end end
			for i = 1, #ids, 20 do Encolar("B;" .. cual .. ";" .. table.concat(ids, ",", i, math.min(#ids, i + 19)), "RAID") end
		end
	end
end
function ns.OirCaido(texto)
	local cual, lista = texto:match("^B;(%d+%-%x+);([%d,]+)$")
	if not cual or not EnRaid() then return end
	local cuenta = {}
	for id in lista:gmatch("%d+") do
		id = tonumber(id)
		cuenta[id] = (cuenta[id] or 0) + 1
	end
	DeUnCadaver(cual, cuenta)
end

-- «Fulano recibe el botín: …», en el idioma del juego. Las tiradas y lo que se compra no valen.
local avisos
local function Avisos()
	if avisos then return avisos end
	avisos = {}
	for _, frase in ipairs({ LOOT_ITEM_MULTIPLE or false, LOOT_ITEM_SELF_MULTIPLE or false, LOOT_ITEM or false, LOOT_ITEM_SELF or false }) do
		if frase then
			frase = frase:gsub("%%%d%$", "%%"):gsub("[%(%)%.%+%-%*%?%[%]%^%$%%]", "%%%0")
			avisos[#avisos + 1] = "^" .. frase:gsub("%%%%s", ".+"):gsub("%%%%d", "%%d+") .. "$"
		end
	end
	return avisos
end
local function AlSaquear(texto)
	if not EnRaid() or not Visible(texto) then return end
	local id = tonumber(texto:match("item:(%d+)"))
	if not id or not EsBotin(id) then return end
	for _, a in ipairs(Avisos()) do
		if texto:match(a) then
			local c = Noche()
			local o = c and c.objetos[id]
			if Apuntar(id, "chat", (o and o.de.chat or 0) + 1) then ns.CaidoNuevo() end
			return
		end
	end
end

-- La votación del RCLootCouncil. votado: lo de cada tanda, para no sumar dos veces la misma
local function AlVotar()
	local RC = RCLootCouncil
	local tabla = RC and RC.GetLootTable and RC:GetLootTable()
	if type(tabla) ~= "table" then return end
	local cuenta, nuevo = {}, false
	for _, x in pairs(tabla) do
		local enlace = type(x) == "table" and (x.link or x.string)
		local id = type(enlace) == "string" and tonumber(enlace:match("item:(%d+)"))
		if id then cuenta[id] = (cuenta[id] or 0) + 1 end
	end
	if not next(cuenta) or not IsInRaid() then return end
	for id, n in pairs(cuenta) do nuevo = Apuntar(id, "votos", n) or nuevo end
	if nuevo then ns.CaidoNuevo() end
	if ns.Op("abrirVotacion") and (RC.isCouncil or RC.isMasterLooter) then ns.AbrirCaido(true) end
end

local c = CreateFrame("Frame")
c:SetScript("OnEvent", function(_, evento, texto)
	-- El juego puede ocultar estos textos a los addons: un fallo aquí no molesta
	pcall(function()
		if evento == "LOOT_OPENED" then
			AlDespojar()
		elseif evento == "CHAT_MSG_LOOT" then
			AlSaquear(texto)
		elseif evento == "PLAYER_LOGIN" and RCLootCouncil then
			for _, f in ipairs({ "OnLootTableReceived", "OnLootTableAdditionsReceived" }) do
				-- Un momento después: el RCLootCouncil acaba de preparar su lista
				if RCLootCouncil[f] then hooksecurefunc(RCLootCouncil, f, function() C_Timer.After(0.5, function() pcall(AlVotar) end) end) end
			end
		end
	end)
end)
for _, evento in ipairs({ "LOOT_OPENED", "CHAT_MSG_LOOT", "PLAYER_LOGIN" }) do pcall(c.RegisterEvent, c, evento) end

-- Para la pestaña «Sincronización»: líneas de texto.
function ns.TextoCompartir(hace)
	local l = {}
	if SoyReceptor() then
		local n, nombres = 0, {}
		for _, c in pairs(DotFSyncDB.recibidos or {}) do
			n = n + 1
			nombres[#nombres + 1] = c.nombre .. " (" .. hace(c.recibido) .. ")"
		end
		table.sort(nombres)
		l[#l + 1] = "Recibes los datos de quien no tiene el programa; se suben a la web al hacer /reload."
		if n > 0 then
			l[#l + 1] = "De " .. table.concat(nombres, ", ", 1, math.min(n, 6)) .. (n > 6 and (" y " .. n - 6 .. " más") or "") .. "."
		else
			l[#l + 1] = "Todavía no te ha llegado nada de nadie."
		end
	elseif SoyEmisor() then
		local e = DotFSyncDB and DotFSyncDB.envios and DotFSyncDB.envios[MiClave() or ""]
		l[#l + 1] = "No tienes el programa: tu equipo, tus profesiones y tus marcas se pasan solos a un oficial de botín conectado que lo tenga."
		l[#l + 1] = e and ("Último envío: a %s, %s."):format(e.a, hace(e.t)) or "Todavía no has coincidido con ninguno."
	end
	local n = ns.Op("llevar") and ns.CuantasCopias() or 0
	if n > 0 then
		l[#l + 1] = ("Guardas los cambios de %d %s para quien no estaba."):format(n, n == 1 and "personaje" or "personajes")
	end
	return l
end
