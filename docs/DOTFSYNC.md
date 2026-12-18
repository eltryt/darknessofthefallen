# DotFSync

Sube a darknessofthefallen.com lo que llevan tus personajes de WoW Forever: equipo puesto, bolsas, banco, oro y profesiones. Se ve en **Mi perfil › Inventario**, y solo lo ves tú.

Son tres piezas:

```
Juego (addon DotFSync)  ──/reload──▶  WTF\…\SavedVariables\DotFSync.lua
                                              │
                         Programa DotFSync.exe (lee el archivo, sin ejecutarlo)
                                              │  HTTPS + clave secreta
                                              ▼
              Worker de Cloudflare  POST /api/dotfsync  ──▶  base de datos de la web
                                    GET  /api/dotfsync  ──▶  Mi perfil › Inventario
```

| Pieza | Carpeta |
|---|---|
| Addon | `addons/DotFSync/` |
| Programa de escritorio | `desktop/DotFSync/` (el `.exe` se genera en `desktop/DotFSync/dist/`) |
| Endpoint | `src/dotfsync-api.mjs`, tabla en `migrations/035_dotfsync.sql` |
| Página | `public/inventory-view.js` (pestaña «Inventario» de Mi perfil) |

## Instalación

1. **Addon.** Copia la carpeta `addons/DotFSync` dentro de
   `C:\Program Files (x86)\World of Warcraft\_forever_\Interface\AddOns\`.
   Entra al juego, comprueba que «DotF Sync» está activado en la lista de addons y haz `/reload`.
2. **Programa.** Abre `desktop/DotFSync/dist/DotFSync.exe`. A su lado está `config.json` con la clave:
   si mueves el `.exe` a otra carpeta, llévate `config.json` con él.
   La primera vez busca solo la carpeta del juego; si no la encuentra, pulsa «Cambiar…» y elige la carpeta `_forever_`.
3. **Web.** Para que la web enlace los datos contigo, cada personaje tiene que estar en
   **Mi perfil › Personajes** con el mismo nombre que en el juego (por ejemplo «Tryt» + apellido «Urador»).

## Uso

- En el juego no hay que hacer nada: el addon guarda solo al entrar, al cambiar de equipo, al mover cosas en las bolsas, al ganar oro o subir una profesión.
- **El banco** solo se puede leer con su ventana abierta. Visita a un banquero una vez con cada personaje: se guarda una copia con su fecha y se sube con lo demás.
- **El juego solo escribe el archivo al hacer `/reload`, al cerrar sesión o al salir.** Después de una sesión, haz `/reload` o sal del juego.
- Con «Envío automático» marcado, el programa ve que el archivo ha cambiado y lo sube solo. Si no, pulsa «Actualizar web».
- `/dotfsync` en el chat dice qué se guardó y cuándo; `/dotfsync todos` lista los personajes guardados; `/dotfsync banco` recuerda cómo se lee el banco.

Si la web no responde (por ejemplo, el bloqueo de IP de LaLiga los fines de semana), el programa guarda el envío en `pendiente.json` y lo reintenta solo: 1, 2, 4, 8… minutos, hasta una vez por hora. Si cierras el programa, lo vuelve a intentar al abrirlo.

Sin ventana también vale: `python sync_core.py --enviar --reintentar` desde `desktop/DotFSync`.

## Desarrollo

- Pruebas del programa: `python -m unittest discover -s tests` en `desktop/DotFSync`.
- Generar el `.exe`: `powershell -ExecutionPolicy Bypass -File build.ps1` en `desktop/DotFSync` (pasa las pruebas, llama a PyInstaller y copia `config.json` junto al `.exe`).
- Pruebas del endpoint: `node --test tests/dotfsync.test.mjs`.
- Worker en local: `npx wrangler dev --local --var APP_ORIGIN:http://localhost:8787`, con `DOTFSYNC_KEY=…` en `.dev.vars` (ignorado por git), y `"url": "http://localhost:8787/api/dotfsync"` en `config.json`.

### La clave

- La genera el programa de instalación una vez (64 caracteres aleatorios) y vive en **dos sitios**: el secret `DOTFSYNC_KEY` del Worker `darknessofthefallen-backend` y `desktop/DotFSync/config.json` (más su copia en `dist/`). Ninguno está en el repositorio: `config.json`, `estado.json`, `pendiente.json`, `dist/`, `build/` y `.dev.vars` están en `.gitignore`.
- Para cambiarla: pon una nueva en `config.json` y súbela con `npx wrangler secret put DOTFSYNC_KEY` (la pide por teclado).
- Sin el secret instalado, `POST /api/dotfsync` responde 404: el endpoint no existe.

## Decisiones tomadas

- **Base de datos en vez de KV.** El encargo pedía un namespace de KV, pero el backend guarda todo en la base SQLite de su Durable Object y no usa KV en ningún sitio. Para respetar cómo está montado, DotFSync es una tabla más (`dotfsync_characters`, una fila por personaje, clave `Reino-Nombre`) con su migración, igual que el resto de datos. Así entra también en las copias de seguridad que ya existen. No se ha creado ningún namespace de KV.
- **Una sola ruta, `/api/dotfsync`.** `POST` sube (con `Authorization: Bearer <clave>`), `GET` lee. La subida se comprueba antes que las sesiones y el control de origen, como `/api/backup` y `/api/v1/raids`, porque el programa no tiene cookie ni origen.
- **Quién ve qué.** El `GET` exige haber entrado con Discord y devuelve solo los personajes cuyo nombre coincide con uno de los tuyos en la web («Nombre Apellido» o solo «Nombre»). Oro, bolsas y banco son privados: ni los oficiales ni la página pública los ven. Si alguien más tuviera un personaje con el mismo nombre en otro reino, también lo vería; en Forever no se repiten nombres en un mismo reino, así que es un riesgo muy pequeño.
- **CORS.** Solo `https://darknessofthefallen.com` (la variable `APP_ORIGIN`). La subida no necesita CORS porque no la hace un navegador.
- **Límites.** 2 MB por envío (se rechaza antes de leerlo), 50 personajes, 800 objetos por lista, 20 profesiones; 20 subidas por minuto por IP. Solo se guardan los campos conocidos y con tamaño acotado; el resto del archivo se descarta. Una copia más vieja que la guardada nunca la pisa.
- **Enlaces de objeto.** Se guardan solo si tienen forma de enlace de WoW; la página nunca los pinta como HTML, solo usa el `id` para enlazar a Wowhead.
- **Lector de Lua propio.** `lua_reader.py` entiende solo tablas, cadenas, números y booleanos; cualquier otra cosa (llamadas, operadores, funciones) es un error. No se ejecuta nada.
- **Número de Interface.** El `.toc` declara `16001, 16002, 16003` (WoW Forever en diciembre de 2026, el mismo que usan los addons que ya tienes). Si el juego marca el addon como desactualizado, cambia la primera línea del `.toc` por lo que diga `/dump select(4, GetBuildInfo())`.
- **API del juego.** Forever usa las API modernas (`C_Container`, `C_Item`, `C_SkillInfo`, pestañas de banco `CharacterBankTab_1…9`), como confirman Syndicator y GoldScout. El addon cae a las funciones antiguas si alguna falta, para no romperse con un parche.
- **Pilas juntas.** El addon junta las pilas iguales de un mismo objeto para que el archivo sea pequeño.
- **Nombre.** Se mantiene «DotFSync» (Darkness of the Fallen Sync).
- **Interfaz.** Las tres caras (ventana del programa, chat del addon y página web) se diseñaron antes de programarlas, con los colores de la web: fondo `#0c0e15`, dorado `#c9a25a`, colores de clase de WoW. El addon no tiene ventanas ni botón de minimapa: trabaja en silencio y solo habla al pedírselo o cuando lee el banco.
