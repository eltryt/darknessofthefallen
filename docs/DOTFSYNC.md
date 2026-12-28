# DotFSync

Sube a darknessofthefallen.com lo que llevan tus personajes de WoW Forever: equipo puesto, bolsas, banco, oro y profesiones. Se ve en **Mi perfil › Inventario**, y solo lo ves tú.

Y al revés: los oficiales de botín (y los rangos por encima) tienen **la wishlist de la hermandad dentro del juego**, con los iconos de los objetos, para repartir el botín sin salir del juego.

Son tres piezas:

```
Juego (addon DotFSync)  ──/reload──▶  WTF\…\SavedVariables\DotFSync.lua
                                              │
                         Programa DotFSync.exe (lee el archivo, sin ejecutarlo)
                                              │  HTTPS + clave secreta
                                              ▼
              Worker de Cloudflare  POST /api/dotfsync  ──▶  base de datos de la web
                                    GET  /api/dotfsync  ──▶  Mi perfil › Inventario

Web  GET /api/dotfsync/wishlist  ──▶  programa  ──▶  AddOns\DotFSync\Wishlist.lua  ──/reload──▶  ventana del addon
```

| Pieza                  | Carpeta                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| Addon                  | `addons/DotFSync/`                                                                        |
| Programa de escritorio | `desktop/DotFSync/` (el `.exe` se genera en `desktop/DotFSync/dist/`)                     |
| Endpoint               | `src/dotfsync-api.mjs`, tablas en `migrations/035_dotfsync.sql` y `038_dotfsync_keys.sql` |
| Página                 | `public/inventory-view.js` (pestaña «Inventario» de Mi perfil)                            |

## Instalación

1. **Addon.** Copia la carpeta `addons/DotFSync` dentro de
   `C:\Program Files (x86)\World of Warcraft\_forever_\Interface\AddOns\`.
   Entra al juego, comprueba que «DotF Sync» está activado en la lista de addons y haz `/reload`.
2. **Tu clave.** En la web, **Mi perfil › Inventario › Generar clave**. Cópiala: solo se enseña una vez.
3. **Programa.** Abre `DotFSync.exe`, pulsa «Clave…» y pega la clave. Se guarda en `config.json`, al lado del `.exe`:
   si mueves el `.exe` a otra carpeta, llévate `config.json` con él.
   La primera vez busca solo la carpeta del juego; si no la encuentra, pulsa «Cambiar…» y elige la carpeta `_forever_`.
4. **Web.** Para que la web enlace los datos contigo, cada personaje tiene que estar en
   **Mi perfil › Personajes** con el mismo nombre que en el juego (por ejemplo «Tryt» + apellido «Urador»).

## Uso

- En el juego no hay que hacer nada: el addon guarda solo al entrar, al cambiar de equipo, al mover cosas en las bolsas, al ganar oro o subir una profesión.
- **El banco** solo se puede leer con su ventana abierta. Visita a un banquero una vez con cada personaje: se guarda una copia con su fecha y se sube con lo demás.
- **El juego solo escribe el archivo al hacer `/reload`, al cerrar sesión o al salir.** Después de una sesión, haz `/reload` o sal del juego.
- Con «Envío automático» marcado, el programa ve que el archivo ha cambiado y lo sube solo. Si no, pulsa «Actualizar web».
- `/dotfsync` en el chat dice qué se guardó y cuándo; `/dotfsync todos` lista los personajes guardados; `/dotfsync banco` recuerda cómo se lee el banco.

### La ventana del juego y la wishlist

- Se abre con **el botón del logo junto al minimapa** (se arrastra alrededor), desde **la bolsa de addons del minimapa** o con `/dotf`. `/dotf minimapa` oculta o enseña el botón.
- **Botín (addon 1.9.0; la que sale al abrir)**, en tres columnas. A la izquierda, Barrow Deeps, Hyjal Summit y Onyxia: cada raid se despliega con sus jefes. En el centro, los objetos del jefe con cuántos lo piden («3 BiS», «7 mejoras»); los que nadie pide van al final, apagados. A la derecha, el objeto elegido: todos los que lo piden, uno por línea y en grupos (BiS, mejora mayor, mejora menor), con el nombre completo, la prioridad, Wowhead, la asistencia, lo que se ha llevado este mes y su nota; después, para quién es BiS según Wowhead sin pedirlo y quién lo tiene ya. El orden dentro de cada grupo es el de la web (prioridad → asistencia → menos botín); en grupo, los que no están en la banda van detrás, en gris y con «fuera». El botín lo ven todos; los nombres, solo quien ve todas las wishlists. El buscador encuentra objetos, jefes y jugadores en todas las raids. Lo pedido que no suelta ningún jefe del catálogo sale en «Otros objetos». Se abre sola con el botín de cada jefe al matarlo (`/dotf auto` lo apaga).
- **Marcar desde el juego:** en «Botín», elige un objeto, pulsa «Marcar» (o «Cambiar») y elige BiS (siempre prioridad 1), Mejora mayor o Mejora menor (prioridad 1 a 5) o Quitar. Vale para el personaje con el que estás. Los **patrones** tienen un solo botón, «Lo necesito», y solo si el personaje tiene esa profesión; en la web quedan como Mejora mayor, prioridad 1.
- **Ajustes** (o `/dotf ajustes`): enciende o apaga cada cosa. Abrirse sola al matar a un jefe (raid por raid) y al despojar, el botón del minimapa, las líneas en la descripción de los objetos, Alt + clic, enseñar solo a los de la banda, el tamaño de la ventana, y qué se guarda para la web (bolsas, banco, oro). Lo que se deja de guardar se borra también de lo ya guardado y sale vacío en la web tras el siguiente envío. `/dotf auto` apaga o enciende de golpe las dos aperturas automáticas.
- **Sin el programa: los addons se pasan los datos.** Quien tiene el addon pero no el programa manda solo su personaje conectado (equipo, profesiones y marcas) al addon de un oficial de botín que sí tenga el programa, cuando los dos están conectados y en la hermandad. El oficial lo sube al hacer `/reload`. A cambio, el addon del oficial le devuelve su wishlist y lo que la web contestó a sus marcas (nunca lo que piden los demás). Bolsas, banco y oro no se pasan salvo que se encienda en Ajustes, porque quedan guardados también en el ordenador del oficial. En mitad de un jefe no se manda nada.
- **Quién recibe:** el programa 1.4.0 o posterior, con la clave compartida o la de un rango que gestiona botín (`loot.manage`). La web comprueba lo mismo y solo guarda personajes dados de alta.
- **Nota y mano (addon 1.6.0).** Cada marca admite una nota de 200 letras para los oficiales, la misma que la de la web; se puede cambiar con el plazo cerrado. Las armas de «Una mano» de guerrero, pícaro, cazador y chamán se marcan mano por mano, cada una con su prioridad y su nota. Quien pasa sus marcas a un oficial necesita que ese oficial también tenga la 1.6.0: un addon anterior pierde la nota y la mano.
- **Cuándo llega la marca a la web:** al hacer `/reload` con el programa (1.2.0 o posterior) abierto. Sigue las normas de la web: solo tus personajes y, con el plazo cerrado, añadir o cambiar se convierte en una petición a los oficiales de botín. Si en la web hay un cambio más nuevo del mismo objeto, gana el de la web. La respuesta se ve en el juego tras el siguiente `/reload`.
- **Botín del RCLootCouncil, sin exportar (programa 1.5.0).** Al hacer `/reload`, si la clave es de un rango con `loot.import` (o la compartida), el programa lee `RCLootCouncilLootDB` de `SavedVariables\RCLootCouncil.lua` y manda el historial a `POST /api/dotfsync/loot`. La web se queda solo con lo que no tiene: compara el identificador de cada entrega y también lo registrado a mano (mismo personaje y objeto en 12 horas). Lo anulado sigue anulado y lo borrado no vuelve. Desencantar y banco no se apuntan. El nombre completo tiene que coincidir con un personaje de la web. Si en el juego se cambia una entrega ya subida, la antigua hay que anularla en la web.
- **Respuestas y votos (programa 1.6.0).** Con cada entrega van los votos del ganador y, de las 300 últimas, lo que marcó cada uno de los demás (respuesta, nota y número de votos). RCLootCouncil solo guarda lo de los demás si quien reparte activa «Send Session Responses» en `/rc config`, y no incluye a quien pasó. Qué oficial votó a quién no se guarda en ningún sitio. En la web lo ven los rangos con `loot.manage`, en el historial de Botín. A las entregas ya subidas se les añaden los votos en el siguiente envío.
- **Lo repartido con Gargul (addon 1.10.0, programa 1.9.0).** Gargul anuncia cada entrega en el chat de la banda, y el addon la apunta aunque no tengas Gargul (`DotFSyncDB.entregas`, las 300 últimas). Solo vale si lo dice un oficial, el líder de la banda o un ayudante, con el anuncio en inglés o en español. El programa la sube con lo del RCLootCouncil y las mismas normas. Si varios la apuntan, la web guarda una: mismo personaje y objeto en dos minutos. Sale sin tipo («Otros» en Reparto), porque Gargul no dice con qué se pidió. Si se cambia el ganador en Gargul, llegan las dos entregas y hay que anular la primera en la web. Se apaga en Ajustes.
- **Identificador del objeto (programa 1.7.0).** Con cada entrega va también el id del objeto, porque el nombre llega en el idioma de quien reparte: sin él, el addon enseña el nombre sin icono ni descripción. A las entregas ya subidas se les añade en el siguiente envío. Con el id, la web guarda el nombre del catálogo y marca el objeto como obtenido en la wishlist, esté el juego en el idioma que esté.
- **Anunciar en la banda:** el botón sale en «Botín» estando en grupo, si alguien de la banda pide el objeto. Al pasar el ratón se lee lo que se enviará. Sustituye, con «Botín», a la antigua pestaña «Por objeto».
- **Jugadores** («Mi wishlist» para quien solo ve la suya)**:** la wishlist de cada uno con los iconos de los objetos, el jefe y si ya lo tiene. Clic en un objeto: quién más lo pide. Con «Recibido» (addon 1.7.0), todo lo que se ha llevado ese personaje, con qué lo pidió, de qué jefe y qué día.
- **Reparto (addon 1.7.0):** la tabla de toda la raid, con cuántos BiS, mejoras mayores, mejoras menores y otros (offspec o sin tipo) se ha llevado cada uno en total, cuántos este mes y su asistencia. Clic en una columna para ordenar. Sale del historial de botín de la web, sin lo anulado ni lo que ganó alguien que había pasado, y cuenta por personaje. Solo la ve quien ve todas las wishlists; los demás ven en «Mi wishlist» lo suyo.
- **BiS de Wowhead (addon 1.8.0):** qué dice la guía de Wowhead Forever de cada objeto para tu clase y especialización: BiS, 2.ª opción («Great») o 3.ª opción («Good»). Solo recomienda: nunca marca nada. La especialización es la de la web o la que elijas en Ajustes; si no hay ninguna, la ventana la pregunta una vez. Quien ve todas las wishlists lo ve también de los demás: columna «Wowhead» y, al final, para quién es BiS sin pedirlo (Botín), y la lista entera por hueco (Jugadores › Wowhead). No cambia el orden del reparto. Los dos interruptores están en Ajustes. Se cuenta solo el BiS general, no el que lo es contra un tipo de enemigo o en una zona. El 24 de diciembre, las guías de Cazador Supervivencia y Sacerdote Disciplina aún no valoraban el botín de raid, y el addon lo dice.
- Al despojar a un jefe, si cae algo que alguien pide, «Botín» enseña solo lo que ha caído y quién lo quiere, con «Ver todo» para volver a la lista del jefe (`/dotf auto` también lo apaga), y **Alt + clic** en un objeto que alguien pide lo abre en «Botín». La descripción emergente de los objetos dice quién los pide.
- **Quién la tiene.** El programa la baja con la clave personal solo si tu rango ve todas las wishlists en la web (`wishlists.read`: oficial de botín, líder de raid, oficial, GM). El resto baja solo la suya: ve el botín de cada jefe y sus marcas, no lo que piden los demás. Los oficiales de botín de ahora: **Infusiones, Colhados, Adrios y Tryt** (comprueba en el Panel que los cuatro tienen ese rango o uno mayor).
- El programa la baja al abrirse, después de cada envío y cada 15 minutos; la escribe en `AddOns\DotFSync\Wishlist.lua` (está en `.gitignore`: lleva datos de los miembros). El juego la lee al hacer `/reload`. **La primera vez hay que cerrar y abrir el juego**: el juego no ve archivos nuevos de un addon hasta reiniciarse.
- DotFSync sustituye al addon `DarknessWishlist` (el de copiar y pegar). Si los dos están activos, la descripción emergente no se repite, pero lo mejor es desactivar `DarknessWishlist`.

**Siempre activo y escondido (programa 1.10.0).** Se apunta en el arranque de Windows de cada usuario (`HKCU\…\Run`, con `--oculto`) y espera sin ventana: no sale en la barra de tareas ni con Alt + Tab. Windows no sabe abrir un programa cuando se abre otro, así que está dormido y mira cada 5 segundos si el WoW está abierto: al abrirlo aparece el icono junto al reloj y baja la wishlist; al cerrarlo sube lo último y el icono se va a los 3 minutos. Cerrar o minimizar la ventana la esconde; para verla, clic en el icono o abrir otra vez el `.exe` (solo hay una copia abierta). Para cerrarlo del todo, clic derecho en el icono › Salir. La casilla «Listo siempre» quita el arranque con Windows. Sin clave o sin carpeta del juego, enseña la ventana. El icono es pystray (LGPL).

**El programa se actualiza solo (desde la 1.8.0) y actualiza el addon (desde la 1.10.0).** Al abrirse y cada 6 horas mira si hay una versión publicada más nueva del programa o del addon. Si la hay, sale una barra con «Actualizar» y, si está escondido, un aviso en la esquina de la pantalla (nunca encima del juego; «Luego» lo deja para el día siguiente): la baja, comprueba que es la publicada (SHA-256), cambia el `.exe` y se vuelve a abrir. Del addon cambia los archivos menos `Wishlist.lua`; si la carpeta es un enlace (el addon en desarrollo), no la toca. También lo apunta en `Wishlist.lua` (`DotFSyncNovedades`) y el addon lo recuerda al entrar en el juego.

**Aviso de versión entre jugadores (addon 1.12.0).** Cada addon dice su versión por el canal de la hermandad al entrar; quien oye una más vieja contesta con la suya. Así se entera también quien no tiene el programa. Sale una línea en el chat cada vez que se entra y un cartel una vez al día, nunca en combate ni dentro de una mazmorra. Se apaga en Ajustes. Las versiones anteriores a la 1.12.0 no avisan. La clave y los ajustes no se tocan. Las versiones anteriores a la 1.8.0 no saben hacerlo: hay que cambiar el `.exe` a mano una última vez.

Si la web no responde (por ejemplo, el bloqueo de IP de LaLiga los fines de semana), el programa guarda el envío en `pendiente.json` y lo reintenta solo: 1, 2, 4, 8… minutos, hasta una vez por hora. Si cierras el programa, lo vuelve a intentar al abrirlo.

Sin ventana también vale: `python sync_core.py --enviar --reintentar` desde `desktop/DotFSync`.

## Desarrollo

- Pruebas del programa: `python -m unittest discover -s tests` en `desktop/DotFSync`.
- Generar el `.exe`: `powershell -ExecutionPolicy Bypass -File build.ps1` en `desktop/DotFSync` (pasa las pruebas, llama a PyInstaller y copia `config.json` junto al `.exe`).
- **Publicar el programa.** `.github/workflows/programa.yml` lo genera en GitHub y lo publica en [Releases](https://github.com/eltryt/darknessofthefallen/releases/latest) con cada push a `main` que toque `desktop/DotFSync/`, **solo si cambió `APP_VERSION`** (`sync_core.py`). Cada versión lleva la etiqueta `programa-v<versión>`, `DotFSync.exe` y `version.json` (versión, SHA-256 y tamaño), más `DotFSync-addon.zip` y `addon.json`, que el flujo de CurseForge cambia con cada versión del addon. Ese `.exe` no lleva clave ni datos de nadie. Tiene que ser siempre la última publicación del repo: los programas instalados miran `releases/latest`.
- Pruebas del endpoint: `node --test tests/dotfsync.test.mjs`.
- El botín del addon (`Botin.lua`) sale de `public/catalog/raids.json`: si cambia el catálogo, `node scripts/build-dotfsync-loot.mjs` y sube la versión del addon. Una prueba avisa si se queda atrás.
- Un archivo `.lua` nuevo del addon va en el `.toc`, y obliga a cerrar y abrir el juego.
- Worker en local: `npx wrangler dev --local --var APP_ORIGIN:http://localhost:8787`, con `DOTFSYNC_KEY=…` en `.dev.vars` (ignorado por git), y `"url": "http://localhost:8787/api/dotfsync"` en `config.json`.

### Actualizar el BiS de Wowhead

- `node scripts/build-dotfsync-bis.mjs` lee las 28 guías de BiS (`src/guide-catalog.mjs`), se queda con los objetos de `public/catalog/raids.json` y escribe `addons/DotFSync/Bis.lua`. Las piezas de conjunto se cuentan en la ficha que cae del jefe. Después, subir la versión del addon.

### Publicar en CurseForge

- `.github/workflows/curseforge.yml` sube el addon a CurseForge en cada push a `main` que toque `addons/DotFSync/`, **solo si cambió `## Version:` del `.toc`**. Cada versión publicada queda marcada con la etiqueta `dotfsync-v<versión>` y no se vuelve a subir. Por eso, con cada cambio del addon se sube la versión (1.1.0 → 1.1.1, o 1.2.0 si es algo nuevo).
- El zip lo hace `scripts/build-dotfsync-zip.py` con los `.lua` que nombra el `.toc`. Lleva solo el addon y el logo, con un `Wishlist.lua` vacío: nunca los datos de los miembros. Al actualizar, el addon usa la copia de la última wishlist (`DotFSyncCopia`, en SavedVariables, de una semana como mucho) hasta que el programa la baja otra vez.
- Hace falta, en GitHub › Settings › Secrets and variables › Actions: el secreto `CURSEFORGE_TOKEN` (curseforge.com › My Profile › API Tokens) y las variables `CURSEFORGE_PROJECT_ID` y `CURSEFORGE_GAME_VERSIONS` (ids separados por comas). Sin `CURSEFORGE_GAME_VERSIONS`, el flujo lista las versiones del juego que admite CurseForge, para elegir. Sin token ni proyecto, avisa y no publica.

### Las claves

- **Personales** (lo normal): cada miembro genera la suya en Mi perfil › Inventario. Empiezan por `dotf_`; la web solo guarda su SHA-256 (`dotfsync_keys`), así que no se puede volver a enseñar: «Generar otra» la sustituye y «Anular» la borra. Con ella el programa sube **solo los personajes de ese miembro** (los demás del archivo se ignoran y la respuesta los lista en `others`) y baja la wishlist entera si su rango la ve, o solo la suya.
- **La compartida** `DOTFSYNC_KEY` (64 caracteres) sigue valiendo: secret del Worker `darknessofthefallen-backend` y `desktop/DotFSync/config.json` (más su copia en `dist/`). Sube cualquier personaje y baja la wishlist. No se la des a nadie: para los oficiales, claves personales.
- Nada de esto está en el repositorio: `config.json`, `estado.json`, `pendiente.json`, `marcas.json`, `dist/`, `build/`, `.dev.vars` y `addons/DotFSync/Wishlist.lua` están en `.gitignore`.
- Para cambiar la compartida: pon una nueva en `config.json` y súbela con `npx wrangler secret put DOTFSYNC_KEY` (la pide por teclado).

## Decisiones tomadas

- **Base de datos en vez de KV.** El encargo pedía un namespace de KV, pero el backend guarda todo en la base SQLite de su Durable Object y no usa KV en ningún sitio. Para respetar cómo está montado, DotFSync es una tabla más (`dotfsync_characters`, una fila por personaje, clave `Reino-Nombre`) con su migración, igual que el resto de datos. Así entra también en las copias de seguridad que ya existen. No se ha creado ningún namespace de KV.
- **Rutas.** `POST /api/dotfsync` sube (con `Authorization: Bearer <clave>`), `GET /api/dotfsync` lee (con sesión), `GET /api/dotfsync/wishlist` baja la wishlist (con clave), `POST`/`DELETE /api/dotfsync/key` crea o anula tu clave (con sesión). La subida se comprueba antes que las sesiones y el control de origen, como `/api/backup` y `/api/v1/raids`, porque el programa no tiene cookie ni origen.
- **Quién ve qué.** El `GET` exige haber entrado con Discord y devuelve los personajes subidos con tu clave personal, más los subidos con la compartida cuyo nombre coincide con uno de los tuyos en la web («Nombre Apellido» o solo «Nombre»). Oro, bolsas y banco son privados: ni los oficiales ni la página pública los ven. Si alguien más tuviera un personaje con el mismo nombre en otro reino, también lo vería; en Forever no se repiten nombres en un mismo reino, así que es un riesgo muy pequeño.
- **CORS.** Solo `https://darknessofthefallen.com` (la variable `APP_ORIGIN`). La subida no necesita CORS porque no la hace un navegador.
- **Límites.** 2 MB por envío (se rechaza antes de leerlo), 50 personajes, 800 objetos por lista, 20 profesiones; 20 subidas por minuto por IP. Solo se guardan los campos conocidos y con tamaño acotado; el resto del archivo se descarta. Una copia más vieja que la guardada nunca la pisa.
- **Enlaces de objeto.** Se guardan solo si tienen forma de enlace de WoW; la página nunca los pinta como HTML, solo usa el `id` para enlazar a Wowhead.
- **Lector de Lua propio.** `lua_reader.py` entiende solo tablas, cadenas, números y booleanos; cualquier otra cosa (llamadas, operadores, funciones) es un error. No se ejecuta nada.
- **Número de Interface.** El `.toc` declara `16001, 16002, 16003` (WoW Forever en diciembre de 2026, el mismo que usan los addons que ya tienes). Si el juego marca el addon como desactualizado, cambia la primera línea del `.toc` por lo que diga `/dump select(4, GetBuildInfo())`.
- **API del juego.** Forever usa las API modernas (`C_Container`, `C_Item`, `C_SkillInfo`, pestañas de banco `CharacterBankTab_1…9`), como confirman Syndicator y GoldScout. El addon cae a las funciones antiguas si alguna falta, para no romperse con un parche.
- **Mensajes entre addons.** `Compartir.lua` explica el protocolo. El nombre de quien habla lo pone el juego, así que cada uno solo puede mandar su propio personaje. Un mensaje cada 1,2 segundos (el juego limita a uno por segundo), en trozos de 220 bytes. Lo recibido se borra a los 14 días. Desde la 1.9.1, quien no tiene el programa solo manda sus datos a personajes con rango GM, Oficial Banco u Oficial en la hermandad del juego (los tres primeros), y solo acepta la wishlist de uno al que se los ha mandado.
- **La wishlist entera entre oficiales (addon 1.14.0).** Un oficial cuyo programa no la baja entera (no lo tiene, está cerrado o su clave solo ve lo suyo) se la pide al addon de otro oficial que sí la tenga, y este se la susurra comprimida: 2 o 3 minutos. El rango lo comprueba quien la da en la lista de la hermandad (GM, Oficial Banco u Oficial), así que aquí manda el rango del juego, no el de la web. Se guarda en `DotFSyncDB.entera` para ese personaje, 14 días como mucho, y se borra si deja de ser oficial. Los dos necesitan la 1.14.0. Se apaga en Ajustes.
- **Copias de los demás (addon 1.13.0).** `Copias.lua` explica el protocolo. Cada addon guarda el último equipo, profesiones y marcas de cada personaje de la hermandad que use el addon, y se los pasa a quien no estaba conectado: así los cambios de alguien que ya se ha ido llegan al oficial con programa que entra más tarde. Al entrar y cada media hora cada uno dice de quién tiene copia y de cuándo; solo se manda lo que falta, y lo manda uno solo. Las copias nunca llevan bolsas, banco ni oro y no se enseñan en ninguna pestaña: quién ve las wishlists lo sigue decidiendo la web. Eso sí, están en el archivo de datos del addon de cada uno, así que quien lo abra a mano puede leerlas. Lo que pasa un tercero no se puede comprobar del todo: se rechaza lo de alguien que no está en la hermandad, lo que lleva fecha futura y lo de un personaje propio, y la web apunta qué oficial lo subió. Se apaga en Ajustes.
- **Pilas juntas.** El addon junta las pilas iguales de un mismo objeto para que el archivo sea pequeño.
- **Nombre.** Se mantiene «DotFSync» (Darkness of the Fallen Sync).
- **Interfaz.** Las tres caras (ventana del programa, chat del addon y página web) se diseñaron antes de programarlas, con los colores de la web: fondo `#0c0e15`, dorado `#c9a25a`, colores de clase de WoW. La captura trabaja en silencio; la ventana (con el logo de la hermandad, `addons/DotFSync/Media/logo.tga`, sacado de `public/assets/guild-logo.png`) solo se abre al pedirla o al despojar.
- **Aspecto de la ventana (1.11).** `addons/DotFSync/Estilo.lua` tiene los colores, la letra (Fira Sans, licencia OFL en `Media/Fuentes`) y los controles propios: recuadro redondo, botón, pestaña, interruptor, buscador, icono con marco, barra de asistencia y lista. No se usan plantillas de Blizzard ni funciones que solo tengan algunas versiones del juego (degradados, máscaras, recortes de nueve piezas): las esquinas son un círculo blanco partido en cuatro y teñido, y los degradados, imágenes. Todas salen de `python scripts/build-dotfsync-arte.py`: `Media/Arte` (piezas, cabecera y la foto de cada raid) y los retratos redondos de `Media/Jefes/<npc>.tga`, desde `public/assets`. Un jefe o una raid nuevos: volver a lanzarlo (la raid se añade también a `FOTOS` en `Ventana.lua`). Una carpeta nueva de `Media` va también en `scripts/build-dotfsync-zip.py`. Los archivos nuevos necesitan cerrar y abrir el juego: `/reload` no basta.
- **Nombres vacíos.** Mientras carga un objeto, el juego puede devolver su nombre como texto vacío. `ns.InfoObjeto` lo trata como desconocido y se usa el nombre de `Botin.lua` o de la wishlist.
- **La wishlist en un archivo del addon.** Un addon no puede conectarse a internet, pero el juego vuelve a leer los `.lua` del addon con `/reload`; por eso el programa escribe `Wishlist.lua` con el mismo texto que el botón «Copiar para el addon» de la web (`public/addon-export.js`, generado ahora en el servidor).
