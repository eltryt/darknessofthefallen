# Darkness of the Fallen — estado actual

Actualizado el 9 de octubre de 2026. Fuente de requisitos: `docs/REQUIREMENTS.md`;
prevalecen las instrucciones posteriores del propietario. Único repositorio de
trabajo: `eltryt/darknessofthefallen`. Los documentos de `docs/imported/` son históricos.

## Publicación y arquitectura

- Aplicación completa: https://darknessofthefallen.com/
- Presentación pública: https://eltryt.github.io/darknessofthefallen/
- Cloudflare Workers con Durable Object SQLite persistente; mismo origen para frontend/API/sesiones.
- Pages publica solo recursos y datos editoriales; acceso de miembros y candidaturas enlazan al backend.
- Node 24 + SQLite sigue disponible para desarrollo local. Herramientas fijadas en package-lock.json.
- Última base de despliegue verificada antes de esta tanda: `bea2d19`; backend Actions 37885504841, Pages 37885504249. Consultar Actions del commit actual para comprobar nuevas publicaciones.

## Decisiones confirmadas por el propietario

- WoW Forever Realmless, Alianza, «Servidor PvP» sin nombre de reino.
- Martes, miércoles y jueves, 23:00–01:00 Europe/Madrid.
- Invitación oficial: https://discord.gg/4PTrHVYUNT
- Reclutamiento abierto a todas las clases y roles. No seleccionar prioridades por cuenta propia.
- Sin avisos a Discord por ahora. No crear bot ni activar webhooks automáticamente.
- No contratar planes ni dominios de pago. No cambiar la visibilidad del repositorio como efecto lateral de otro trabajo.

## Implementado y comprobado

- Sitio público con logo original, diseño adaptable, calendario de horarios e iCalendar.
- Discord OAuth publicado; primer acceso real confirmado por el propietario. Líder por ID explícito y cuatro roles mapeados en `.github/workflows/discord.yml`.
- Permisos backend, sesiones de 30 minutos, cookies seguras, origen/CSRF, validación y auditoría. Cambios de rol o salida de Discord no invalidan instantáneamente una sesión existente.
- Personajes, Main/Alters, edición propia, archivado, roster público limitado a nombre/clase/rol.
- Raids manuales, asistencia, wishlist, loot, consejo y progreso con permisos y pruebas locales. No equivalen a integraciones activas con proveedores.
- Candidaturas públicas persistentes, referencia, consentimiento y revisión privada para Líder/Oficiales; filtros, estados y notas. La migración 004 abrió el formulario una vez y respeta posteriores cierres desde el panel.
- Envíos sin avisos ni cola de notificaciones con la configuración actual. Requieren opt-in explícito para futuras integraciones.
- Configuración del líder: identidad, horarios, invitación, loot, composición y apertura del reclutamiento.
- Esta tanda completa edición del texto «Sobre la hermandad» y selección/limpieza de clases y roles buscados, con validación, auditoría y publicación en la aplicación. Las prioridades son informativas; no rechazan otras clases.
- Exportaciones JSON/CSV y auditoría; backup SQLite para Node local.

## Verificación de esta tanda

- 33 pruebas Node correctas: permisos de los seis rangos, validación, operaciones, OAuth simulado, Pages y calendario.
- Integración workerd correcta: datos y candidaturas conservados tras reiniciar, cierre del formulario persistente, rollback, CSRF, origen y controles privados.
- Prueba de navegador local: guardar y limpiar prioridades, editar texto de hermandad, recargar, mostrar cambios al público, conservar todas las opciones de candidatura y diseño móvil.
- No se guardan preferencias ficticias ni candidatos de pruebas en producción.
- Estado observado en producción antes de publicar esta tanda: reclutamiento abierto y listas de prioridades vacías.

## Pendiente del prompt maestro

1. Roster avanzado: resumen de composición frente a objetivos y filtros de disponibilidad/Main-Alter/rango/asistencia coherentes con los datos existentes.
2. Revisión completa de flujos manuales de raids/asistencia/loot/progreso con usuarios reales y corrección de vacíos de interfaz.
3. Estrategia y ensayo de recuperación de SQLite remoto. El JSON exportado no tiene restauración implementada; `npm run backup` solo cubre Node local.
4. Integraciones Raid-Helper/Warcraft Logs/Forever: comprobar APIs oficiales y compatibilidad antes de implementar; no fabricar datos ni usar scraping frágil.
5. Avisos privados de candidaturas: aplazados explícitamente por el propietario.
6. Auditoría de accesibilidad, rendimiento y revisión final de seguridad antes de declarar terminada la versión completa.

## Desarrollo y despliegue

`npm ci`, `npm test`, `npm run test:backend`, `npm run build`, `npm run build:backend`.
`npm run dev:backend` para Cloudflare local; `npm start` para Node; `npm run preview`
para Pages. Los procesos deben reiniciarse en nuevas sesiones. No crear worktrees
ni sobrescribir secretos o trabajo ajeno. QA solo local y desechable.

Pages se publica al hacer push a main. El backend utiliza el workflow manual
**Deploy backend to Cloudflare**; comprobar su resultado y la URL pública.
**Configure Discord login** instala credenciales y roles desde GitHub. Nunca
publicar valores de secretos ni bases. Ver `docs/CLOUDFLARE.md`, `docs/DISCORD.md`
y `docs/RECRUITMENT.md`.

## Textos de organización y loot — 9 de octubre de 2026

- Inicio, Hermandad, Raids y preguntas de Reclutamiento explican comunidad estable, compañerismo, progreso conjunto y transparencia.
- Horario base configurable (actualmente 23:00–01:00 peninsular); raid de 40 con día específico todavía por concretar. No se asigna a ningún día del calendario.
- Dos rosters potenciales de 20 preferentemente en horario base; 22:00–00:00 solo como ejemplo de alternativa si hay demanda. Raids de 10 con mayor flexibilidad.
- Convocatorias oficiales y extraordinarias fuera de los días habituales: coordinadas con el Líder o personas designadas, adicionales y no obligatorias.
- Loot Council de tres personas por grupo, no necesariamente oficiales; criterios objetivos y transparentes pendientes de definición colectiva y normas comunes para todos los rosters y tipos de raid.
- Esta tanda es editorial: no modifica OAuth, permisos, sesiones, datos de producción, lógica de loot ni generación de calendarios. Reutiliza las tarjetas y secciones existentes.
- Verificado: 33 pruebas Node, build de Pages y navegador a 1440/768/390/320 px en Inicio, Hermandad, Raids y Reclutamiento; un H1 por página, sin errores JavaScript ni desbordamiento, preguntas desplegables operativas. Publicación mediante los workflows existentes de Pages y Cloudflare; consultar Actions del commit de esta tanda.

## Dirección pública sin «backend» — activación

- URL principal: https://darknessofthefallen.com/
- El propietario confirmó el registro del nuevo callback OAuth en Discord.
- Worker público `darknessofthefallen` conectado mediante Service Binding al Worker original `darknessofthefallen-backend`. La entrada no almacena secretos ni crea otra base de datos.
- Se conservan la clase Guild, la migración v1 y el identificador darknessofthefallen del Durable Object original. APP_ORIGIN cambia al dominio público.
- Las navegaciones por la dirección antigua se redirigen a la nueva; los formularios antiguos piden recargar en la dirección nueva en lugar de reenviar escrituras automáticamente.
- Las cookies siguen siendo HttpOnly/Secure y limitadas al dominio actual; los usuarios deberán iniciar sesión de nuevo en la dirección nueva. No se transfieren tokens en enlaces.
- El workflow de backend publica primero la entrada y luego el backend; comprueba HTTPS, permisos privados y el callback OAuth nuevo. La entrada contempla temporalmente la propagación de versiones antiguas.
- Pages y documentación activa enlazan al nuevo origen. Conservar ambos callbacks durante la transición.

## Borrado de loot solicitado por el líder — 9 de octubre de 2026

- Panel → Loot: botón «Borrar» por asignación, incluidas las anuladas, exclusivo del permiso `loot.delete` (rango Líder).
- Confirmación con nombre del objeto; elimina el registro del historial y conserva la copia anterior y el actor en Auditoría (`loot.deleted`). No hay restauración desde el panel.
- Endpoint DELETE protegido por rango, origen y CSRF; borrado y auditoría en una misma transacción. No cambia Discord, los datos existentes ni las facultades de anulación de otros responsables.
- Validación local: 36 pruebas Node, integración SQLite de Cloudflare, builds de Pages/backend y prueba Chromium de cancelación, borrado activo/anulado, recarga y lista vacía en móvil/escritorio. Pruebas con datos sintéticos; no se han borrado objetos reales.
- Publicación mediante los workflows existentes del commit de esta tanda; consultar Actions para el resultado del despliegue.

## Convocatorias con Raid-Helper — cierre 10 de octubre de 2026

- Implementada integración con la API oficial Raid-Helper v4, plantilla `wowforever`
  y canal `1550997172982382723`. Clave configurada mediante GitHub Secrets y Cloudflare.
  Decisión, fuentes, instalación y limitaciones: `docs/RAID_EVENTS.md`.
- Panel y `/raids`: crear, editar horarios/capacidad/distribución, clasificar, asignar
  roster libre, filtrar, inscribir personajes registrados, gestionar suplentes/bajas
  y cancelar. Perfil: próximas convocatorias. Controles y permisos en backend.
- Reutiliza SQLite/Durable Object existente con migración 005 aditiva, sin segundo
  login, bot propio, servidor nuevo ni suscripción Premium. Conserva loot/asistencia.
- Raid-Helper es fuente de verdad para eventos e inscripciones; la web conserva
  clasificación, visibilidad y vínculos de personajes. Alarmas cada cinco minutos,
  cola de escritura, deduplicación, reintentos limitados y reconciliación.
- Calendario: miércoles raid 20, jueves raid 40, martes continuación/alternativo;
  23:00–01:00 Europe/Madrid con cambios estacionales. No limita otras convocatorias.
- Validación local: 44 pruebas Node aprobadas; integración workerd/SQLite y builds
  verificados. Chromium: creación, clasificación, inscripción, permisos y anchos
  1440/768/390/320 sin desbordamiento. Fallos temporales 429/503 y respuestas perdidas
  comprobados con proveedor simulado, no provocados en el servicio real.
- Aceptación API real aprobada: Actions 38074135714, commit 35d53e5. Handlers reales
  con base efímera: publicación en Discord, envío repetido sin duplicado, modificación
  de horario/capacidad, inscripción, cambio de personaje, suplente, baja y cancelación.
  Limpieza del único evento técnico confirmada. No modifica perfiles de producción.
- Corregidas incompatibilidades observadas: ID de plantilla (no su imagen), textos
  de éxito de la API, roles agrupados de Forever, restricciones desactivadas con
  `none` y especialización anterior conservada por Raid-Helper al pasar a Bench.
- Producción: `/api/events` devuelve sincronización saludable y evento externo real
  importado, incluida su cancelación. No se editó ni borró ese evento del propietario.
- Aceptación pendiente del propietario: crear/apuntarse usando directamente los
  botones de Discord y comprobar su sesión en la web. La prueba API real no sustituye
  esa interacción manual ni demuestra un nuevo login OAuth desde el navegador.
- Límites: borradores programados aún no publicados no se importan; eventos con
  restricciones de roles requieren inscripción en Discord. La API no ofrece CAS,
  por lo que existe una ventana GET/PATCH; resultados ambiguos no se repiten a ciegas.
  No se han activado webhooks Premium ni definido nuevas normas de composición.
- Siguiente paso recomendado: usar una convocatoria normal en el canal configurado
  y comprobar el resultado en Panel → Raids tras el siguiente ciclo de sincronización.


## Copias y recuperación — 11 de octubre de 2026

- El propietario confirma que el flujo real de convocatorias desde Discord y el
  recorrido de candidatura funcionan. La comprobación de rangos con cuentas reales
  sigue pendiente; se mantienen las pruebas automáticas de permisos.
- Exportación privada del líder: formato 2, esquema 5, snapshot transaccional y
  SHA-256; incluye outbox y todas las tablas de negocio, excluye autenticación.
- Nueva herramienta `npm run restore -- copia.json [nueva.sqlite]`: ensayo offline
  o archivo nuevo 0600, validación de integridad/referencias y rechazo de sobrescritura.
  Restauración pausa colas para no reenviar operaciones a Discord.
- Backup local nativo: rechaza rutas inexistentes y comprueba integridad SQLite.
- Documentado procedimiento en `docs/RECOVERY.md`, incluyendo PITR oficial de
  Cloudflare, limitaciones, retención documentada y precauciones de recuperación.
- No se han descargado datos privados de producción ni realizado PITR real.
  Las copias externas siguen siendo manuales; importación a Cloudflare no automatizada.
  Siguiente acción del líder: descargar una copia en Panel → Exportación y guardarla
  en almacenamiento privado. No enviar el archivo al chat ni al repositorio.
- Validación: 47 pruebas Node completas y un test adicional de backup nativo (48 en total),
  integración workerd con exportación/restauración aprobada, builds de Pages/backend correctos.

## Orden del código y estilos — 11 de octubre de 2026

- Primera limpieza de legibilidad: JavaScript, HTML, CSS, backend, scripts y pruebas
  con formato consistente y tabulaciones. Plantillas HTML extensas formateadas.
- CSS unificado en `public/style.css` conservando el orden de cascada de las tres
  hojas anteriores. HTML, backend y exportador de Pages apuntan a la única hoja.
- Prettier fijado, EditorConfig y comandos format/format:check; CI exige el formato.
- Corregidas dependencias del exportador respecto a espacios del código comprimido.
  Se conservan las rutas de Pages, metadatos y aviso de presentación estática.
- No cambia la lógica de login, permisos, loot, raids ni recuperación de copias.
- Validación: 48 pruebas Node aprobadas; comparación Chromium de inicio, raids,
  candidatura y exportación del líder a 1440 y 390 px, sin errores de JavaScript.
  Las páginas públicas comparadas conservan los mismos píxeles; el panel conserva
  dimensiones y contenido (variación visual limitada al estado de sus pestañas).
- Guía de mantenimiento en `docs/CODE_STYLE.md`. La modularización adicional de
  vistas puede continuar en próximas tandas; no se presenta el formato como una
  reescritura de toda la arquitectura.

## Vistas separadas en módulos — 11 de octubre de 2026

- `app.js` reducido de más de 1.200 líneas a unas 180: arranque, navegación,
  petición API y utilidades comunes. Sin dependencias circulares entre vistas.
- Nuevos módulos: `public-views.js` (rutas públicas y sus eventos),
  `public-layout.js` (composición visual), `profile-view.js` (perfil y personajes)
  y `panel-view.js` (pestañas y configuración). Reciben contexto explícito.
- Backend y exportador sirven/copían los nuevos módulos. Los enlaces de candidatura
  de la presentación siguen apuntando a la aplicación cuando MEMBER_APP_URL existe.
- Pruebas Pages verifican que cada import estático resuelva en el artefacto.
- Verificación: 48 pruebas Node; Chromium sobre todas las rutas públicas, filtros
  del roster, perfil miembro y todas las pestañas del líder, sin errores JavaScript.
  Comparación móvil/escritorio conserva dimensiones y diseño de las vistas revisadas.
- No cambia el CSS unificado ni las reglas del backend, login o sincronización.

## Wishlist por encuentro y roster visual — 11 de octubre de 2026

- Roster público y de panel con tarjetas compactas por rol, colores/distintivos
  por clase y filtros existentes. Respeta la separación entre datos públicos y privados.
- Wishlist extraída a módulo propio: agrupación raid/boss, prioridades, búsqueda,
  filtro de personaje, alta y retirada. Las entradas antiguas siguen funcionando.
- Backend conserva `raid` opcional en el JSON de wishlist, validado a 120 caracteres;
  sin migración de esquema. La vista de oficiales muestra raid y boss.
- Investigación: página oficial de Forever consultada; no se identificó en ella
  una lista verificable de bosses y loot. No se han cargado encuentros inventados.
- Catálogo extensible en `public/encounter-catalog.js`: fuentes/estado, raids,
  bosses y espacio para objetos. Las entradas verificadas podrán sugerirse en el
  formulario. Hasta entonces se permite entrada manual explícita.
- Fuentes, alcance y mantenimiento documentados en `docs/WISHLIST_CATALOG.md`.
- Validación: 48 pruebas Node y runtime Cloudflare aprobados; Chromium a 1440,
  390 y 320 px verifica roster, filtros, privacidad, wishlist antigua, creación,
  persistencia tras recarga y retirada. Sin errores JavaScript ni desbordamiento.

## Avisos privados al GM — 11 de octubre de 2026

- Webhook `DISCORD_GM_WEBHOOK_URL` exclusivo del backend; avisos genéricos con
  enlaces al panel para nuevas candidaturas, contactos e incidencias.
- Formulario de contacto para miembros autenticados y pestaña «Mensajes y avisos»
  privada del GM/oficiales; permisos comprobados en backend y CSRF existente.
- Cola persistente con deduplicación, reintentos de límites de Discord, auditoría
  y revisión manual de entregas inciertas para evitar duplicados por timeout.
- Incidencias manuales y trabajos recientes bloqueados de Raid-Helper. No incluye
  monitorización universal de errores ni reenvío de candidaturas históricas.
- Migración 006 y copias de esquema 6 compatibles con restauración de esquema 5.
- Procedimiento y límites: `docs/GM_NOTIFICATIONS.md`. Workflow manual comprueba
  servidor, envío/lectura de prueba e instala secretos sin imprimir sus valores.
- Validación: 55 pruebas Node, runtime Cloudflare, compilación backend/Pages y
  Chromium a 320/390/1440 px aprobados (contacto, privacidad y panel).
- Desplegado: backend `ee1981a`, Actions 38138933814 correcto. API pública de salud
  responde y `/api/gm-messages` devuelve 401 sin sesión; módulo UI publicado verificado.
- Activación real completada en Actions 38138936000: servidor del webhook validado,
  mensaje de PRUEBA enviado y releído desde Discord, secreto instalado en backend
  y `GM_NOTIFICATIONS_ENABLED=true`. No se crearon candidaturas ficticias en producción.
- Primera validación rechazó una variante de URL; corregido soporte para variantes
  oficiales (dominio antiguo, token con punto, barra final y parámetro wait).
- Pendiente externo: permisos del canal NO verificados. No existe token de bot
  disponible para consultarlos; revisar en Discord @everyone sin Ver canal y
  acceso solo GM/oficiales, teniendo en cuenta administradores/propietario.
- Siguiente comprobación de uso: observar en el panel el estado de entrega de la
  próxima candidatura real. Pruebas de formularios y cola realizadas localmente;
  prueba de webhook y lectura realizadas contra Discord real.

## Corrección del aviso automático de candidaturas — 11 de octubre de 2026

- La candidatura sí generaba su aviso, pero Workers rechazaba `redirect: error`
  antes de realizar el envío. La prueba anterior desde Node no detectaba esta
  incompatibilidad; no demostraba el recorrido completo en Cloudflare.
- Cambiado a `redirect: manual`; las redirecciones se rechazan explícitamente sin
  seguirlas ni reenviar la credencial a otro destino.
- Prueba de regresión workerd: POST real al endpoint de candidaturas, comprobación
  de cola, envío con Discord simulado y estado entregado. Reproduce el fallo antes
  del arreglo y pasa después; sin datos privados en el contenido del aviso.
- Recuperación única y auditada en Workers de los avisos anteriores al
  11/10/2026 12:29:08 UTC con el error concreto del despliegue inicial. El runtime
  rechazaba la petición antes de enviarla; se reencolan sin recrear candidaturas.
  No se reenvían entregados, restaurados, interrumpidos ni fallos posteriores.
- Despliegue correctivo `3a94811` completado: Actions 38139501462 correcto,
  56 pruebas Node y prueba workerd aprobadas. Salud HTTPS y login verificados.
  Recuperación automática instalada; la recepción final del aviso del usuario
  debe confirmarse en Discord/panel. No se ha accedido a su sesión privada.

## Borrado de candidaturas — 11 de octubre de 2026

- Botón «Borrar candidatura» en cada tarjeta, con confirmación de borrado definitivo.
  Actualiza tarjetas y contador conservando filtros; muestra errores sin ocultar datos.
- Endpoint DELETE protegido con `recruitment.manage` (Líder/Oficiales), sesión,
  origen y CSRF. Borrado atómico de candidatura, cola antigua y avisos asociados;
  auditoría por referencia sin copiar el contenido personal de la solicitud.
- No elimina mensajes ya publicados en Discord ni altera otras candidaturas.
- Validación: 57 pruebas Node, runtime Cloudflare y Chromium a 320/390/1440 px
  (cancelar, confirmar, persistencia tras recargar y estado vacío) aprobados.
- Publicación mediante el workflow de backend existente.
- Despliegue confirmado: `94b580f`, Actions 38164777202 correcto. Módulo de
  candidaturas servido en producción idéntico al probado y salud HTTPS correcta.

## Integración del roster de Qwen — 12 de octubre de 2026

Base revisada: `12ca327` (último commit de main al iniciar esta tanda).
La implementación recibida no estaba lista para publicación: los 35 supuestos PNG
contenían XML AccessDenied, faltaban módulos/recursos en el servidor y el exportador,
el CSS de iconos no se cargaba y el editor intentaba añadir opciones a un input.

Correcciones locales:
- Iconos JPEG válidos, alojados en public/assets/icons; rutas explícitas en el backend
  y recursos incluidos en la exportación de Pages. CSS integrado en style.css.
- Catálogo único en public/specs.js, reexportado por src/specs.mjs. Etiquetas corregidas
  y compatibilidad con textos antiguos. Selector de especialización según clase.
- La edición conserva la selección y los valores personalizados; cambiar de clase
  limpia la especialización. No hay migración destructiva de personajes existentes.
- Componentes con rutas controladas, escape de etiquetas y alternativa para clases
  desconocidas. No se amplían los datos del roster público ni los permisos.
- Las clases siguen almacenadas con sus nombres actuales; los IDs de especialización
  se utilizan en el selector. No afirmar que se ha migrado toda la base a IDs de clase.
- Catálogo heredado de Qwen: no constituye confirmación de especializaciones o talentos
  específicos de Forever. No se deducen automáticamente roles ni reglas de guild.

Validación: 58 pruebas Node correctas, integración workerd correcta, build Pages y
build backend (dry-run) correctos. Chromium local: crear/editar, conservar una spec
personalizada e iconos sin errores/overflow a 320, 390 y 1440px.
Publicación autorizada por el propietario, incluida la retirada de la restricción
anterior sobre commits, push y despliegues para las tareas encargadas.
Commit de integración: `2b876ba`. Pages publicado correctamente (Actions 38253556095);
icono público comparado con el archivo local. Cloudflare bloqueado por errores de
respuesta de su API, incluidos respuestas malformadas y timeout en varios intentos.

## Sesiones de siete días — 12 de octubre de 2026

A petición del propietario, las nuevas sesiones duran siete días desde el login
(604800 segundos), tanto en SQLite como en la cookie persistente HttpOnly/Secure.
Las sesiones existentes conservan su vencimiento; volver a entrar crea la de siete días.
Se conserva cierre de sesión, CSRF y consulta del rango local en cada petición.
No se almacenan tokens de Discord. Limitación existente: los cambios de rango o bajas
hechos únicamente en Discord se sincronizan al volver a entrar, no continuamente;
al ampliar la sesión se amplía también ese intervalo máximo. No se afirma revocación
inmediata desde Discord. Prueba añadida: duración, cookie, vigencia al sexto día,
vencimiento exacto, cambios de rango local y revocación de sesión.

Resultado de publicación: commit `4419c2e` subido a main, 59 pruebas Node y prueba
workerd correctas. Backend Actions 38254036285 falló también en el reintento durante
el despliegue del gateway; no llegó a desplegar el backend con sesiones de siete días.
La aplicación existente responde correctamente a /api/health. No afirmar activación
del cambio hasta completar un despliegue y sus comprobaciones.
Pages Actions 38254035223 queda esperando aprobación del entorno github-pages;
la conexión actual indica current_user_can_approve=false. No se modificaron protecciones.
Siguiente paso: reintentar backend.yml cuando la API de Cloudflare se estabilice;
revisar la aprobación de GitHub Pages desde GitHub.

## Recuperación de la carga de la web — 12 de octubre de 2026

Se detectó un reemplazo del historial de main: `53115d4` se publicó sobre `12ca327`,
sin las correcciones `2b876ba` ni las sesiones de siete días `4419c2e`.
En producción /components.js devolvía 404 y detenía la carga del frontend.
Se fusiona la nueva hoja de estilos con las correcciones anteriores, conservando
ambas líneas de trabajo y sin force-push. La prueba workerd comprueba ahora también
components.js, specs.js, roster-ui.js e iconos de clase/especialización.
Navegador local: edición de personajes y roster correctos a 320/390/1440px.
Recuperación desplegada: `e276d11`. Cloudflare Actions 38269207941, Pages
38269202768 y validación 38269202747 completados correctamente.
Verificado el contenido público servido: components.js responde 200 y coincide con
el local; icono mage.jpg idéntico al local. Portada de la aplicación y roster de Pages
renderizados sin errores JavaScript en Chromium con recursos HTTPS obtenidos mediante
curl (validación TLS del entorno; el almacén de Chromium no confía en la CA del proxy).
Las sesiones de siete días están incluidas en el backend publicado; no se realizó
un login real de Discord en esta comprobación. Pages sigue siendo una presentación
estática: el roster con datos reales está en la aplicación Cloudflare.

## Convocatorias de portada — 13 de octubre de 2026

Revisión del intento de Qwen `c6aefb8`: se completa su objetivo sobre main sin
incorporar la sustitución del historial ni las afirmaciones de trabajo no incluido.
- Contenedor real en la portada y módulo home-events.js compartido por ambos builds.
- Tres eventos futuros abiertos, orden cronológico, fechas Europe/Madrid con DST.
- Solo datos devueltos por la API existente según los permisos del visitante.
- Estado de carga, vacío y fallo diferenciados, botón de reintento y acceso a raids.
- Pages enlaza a las convocatorias de la aplicación, sin API ni datos simulados.
- No se cambian OAuth, sesiones, permisos ni integraciones. No se afirman nuevas
  animaciones o rediseños que no se han realizado en esta corrección.
- Verificación: 60 pruebas Node; navegador local con proveedor simulado para error,
  reintento y evento futuro, y API local real para vacío; 320/390/768/1440px sin overflow.
  Build Pages y prueba workerd con nueva ruta de módulo. Pendiente verificar publicación.

Publicación confirmada de `82d8f46`: Cloudflare 38319233011, Pages 38319230583 y
validación 38319230616 correctos. Módulo home-events.js servido idéntico al local.
Portada real renderizada como visitante: bloque visible con estado vacío y enlace
al calendario, sin errores JavaScript. Eventos futuros y reintento se comprobaron
con datos sintéticos localmente, no creando convocatorias en Discord.

## Google Calendar y borrado de convocatorias — 13 de octubre de 2026

- El botón del planificador abre Google Calendar con el horario recurrente de las
  próximas doce semanas, zona de la hermandad y final al día siguiente. El usuario
  guarda la copia en Google; no se descarga ICS ni se abre la aplicación del sistema.
- Borrar convocatoria disponible solo para Líder y Oficial, validado en backend
  con sesión, origen y CSRF. Los Raid Leaders no tienen permiso de borrado.
- Borrado lógico de la web: desaparece de las convocatorias y de la portada,
  conserva historial y referencias para impedir reimportación por Raid-Helper.
  No cancela ni borra en Discord; la confirmación lo indica expresamente.
- Se rechaza borrar si hay una operación pendiente, en ejecución o incierta.
- Verificación: 62 pruebas Node, workerd y build Pages correctos; navegador local
  comprueba destino Google (sin crear eventos reales), cancelar/confirmar borrado
  y tamaños 320/390/1440. Pruebas de permisos, CSRF y no reaparición al sincronizar.
- Publicación pendiente de verificar mediante los workflows existentes.

Publicación confirmada: `d66b8b2`, Cloudflare 38320290060, Pages 38320289855 y CI
38320289882 correctos. Los módulos de calendario y convocatorias servidos en la web
coinciden con los probados. No se borraron convocatorias reales durante la verificación.

## Preparación de Google Analytics — 13 de octubre de 2026

Integración local pendiente del ID público de medición GA4 proporcionado por el
propietario. No se ha activado ni desplegado. Carga solo tras aceptar estadísticas;
excluye panel, perfil, login, candidaturas y contacto. No se envían query strings,
referencias de candidaturas, IDs de usuarios ni contenido de formularios.
Solo aplicación principal; Pages queda excluido de esta primera integración.
Pendiente: añadir el ID G-…, revisar configuración de medición mejorada de la propiedad,
comprobar consentimiento en navegador y comprobar recepción real en Google Analytics.
No afirmar que registra visitas antes de esa comprobación. Nunca pedir claves secretas.

## Activación GA4 — 13 de octubre de 2026

ID público confirmado por el propietario: G-CEGJTCH2DX. Se configura la integración
preparada, con consentimiento previo opcional y retirada desde el pie de página.
Al rechazar se deshabilita GA, se limpian sus cookies accesibles y se recarga si estaba activo.
Rutas medidas: inicio, hermandad, roster, raids y progreso. No Pages, formularios,
autenticación, perfil ni panel. Sin parámetros de URL, referrer ni identificación de usuarios.
Se indicó desactivar Medición mejorada en GA4; no se ha verificado esa configuración
remota. CSP permite los hosts de carga y recogida de GA4 sin habilitar inline scripts.
Validación: 63 pruebas Node, build Pages, workerd y navegador local con script de
Google simulado: aceptar/rechazar/retirar, rutas excluidas y URL limpia correctos.
Pendiente comprobar publicación y recepción en el informe Tiempo real de la propiedad;
no se dispone de acceso de lectura al panel de Analytics ni se afirma recepción confirmada.

GA4 publicado: e784ed8; Cloudflare 38321203958, Pages 38321203008 y validación
38321202815 completados correctamente. analytics.js servido en producción idéntico
al probado. Falta confirmación del propietario en Tiempo real de GA4 tras aceptar
estadísticas en la portada; no se ha accedido a su cuenta de Google.

## SEO técnico — 13 de octubre de 2026

- Metadatos HTML por ruta pública entregados por el servidor: título, descripción,
  canonical sin parámetros, Open Graph y Twitter Card con el logo existente.
- Resumen editorial público y enlaces en el HTML inicial, legibles sin JavaScript;
  la interfaz interactiva lo sustituye al cargar. Sin personajes ni datos privados.
- /sitemap.xml con siete páginas públicas y /robots.txt con referencia al sitemap.
  Rutas privadas, login, API y errores llevan X-Robots-Tag noindex; no es sustituto
  de los controles de acceso. No se bloquea el rastreo de privadas en robots para
  que el buscador pueda observar sus respuestas noindex/autenticación.
- URLs públicas con barra final redirigen a su versión sin barra; raíz conservada.
- Pages permanece noindex y su canonical apunta a la aplicación, no a la copia estática.
- Pruebas de metadatos, escape de HTML, sitemap, rutas servidas por workerd y canonical
  de Pages. Navegador local confirma que la portada interactiva sigue funcionando.
- No se inventan logros, bosses, valoraciones ni datos estructurados de eventos.
  Pendiente Search Console: verificar propiedad de prefijo de URL y enviar sitemap.
  No hay acceso a esa cuenta ni se ha solicitado indexación; no prometer posiciones.
- El propietario confirmó recepción de visitas GA4 en el turno anterior.

SEO publicado en 099522b: backend 38321839599, Pages 38321838603 y CI 38321838641
correctos. 64 pruebas Node y workerd pasan. HTTP real verifica título, canonical,
contenido inicial de Reclutamiento y las siete URLs del sitemap. No equivale a
confirmación de indexación de Google, pendiente de Search Console.

## Search Console — etiqueta de propiedad

Añadida al head de public/index.html la etiqueta google-site-verification entregada
por el propietario para la propiedad de prefijo de URL de la aplicación. Mantenerla
tras verificar. No equivale a confirmación de propiedad: el propietario debe pulsar
Verificar en Search Console cuando el despliegue esté comprobado.

## Corrección de riesgo Soft 404 — 13 de octubre de 2026

Search Console: portada obtenida correctamente, rastreo e indexación permitidos,
pero clasificada Soft 404. Reproducción local: bloquear /api/* hacía que boot()
reemplazara el resumen del servidor por una pantalla de error con respuesta HTML 200.
robots.txt bloqueaba también /api/public, necesario para renderizar el contenido.
Ahora permite esa ruta pública exacta; la sesión opcional puede fallar sin bloquear
las páginas públicas y el contenido inicial se conserva si falla la carga. Privadas
mantienen su comportamiento autenticado y noindex. No se cambia la respuesta según bot.
64 pruebas Node y navegador con API bloqueada: contenido público conservado.
La causa concreta que observó Google no está confirmada sin su HTML renderizado;
volver a probar URL publicada tras desplegar. El sitemap válido continúa accesible.

Despliegue a0a7947: backend 38383799650, Pages 38383799539 y CI 38383799507 correctos.
Versión backend reportada por Wrangler: 50434130-3443-4ae2-9430-6361c8d8bf6a.
Verificación externa pendiente: las peticiones públicas inmediatamente después del
éxito (incluyendo no-cache y parámetros distintos) todavía devolvieron app.js y
robots.txt anteriores. No declarar corregido el resultado de Search Console hasta
observar la nueva versión y repetir su prueba en tiempo real.

## Roster manual — 13 de octubre de 2026

- Panel → Roster: «Añadir o gestionar jugador manualmente», para Líder, Oficial y
  Raid Leader mediante roster.manage validado en backend, origen y CSRF.
- Alta de personaje Main independiente con nombre, clase, rol, especialización,
  profesiones, disponibilidad y notas privadas; editar y archivar desde el selector.
- Identidad local manual:UUID con rango técnico visitor y source=staff. No representa
  una cuenta Discord ni concede acceso; issueSession rechaza estas identidades.
  Se reutilizan tablas y referencias existentes, sin migración ni pérdida de datos.
- Visible en roster/contadores y disponible para asistencia/loot mediante sus IDs;
  información pública limitada a nombre/clase/rol. Notas y contacto solo en panel.
- Evita nombres completos duplicados activos; solo modifica registros staff,
  nunca los personajes de una cuenta Discord mediante este endpoint.
- Archivado conserva historial. Auditoría de altas, ediciones y archivados.
- No vincula automáticamente registros si una persona inicia sesión posteriormente;
  no simula inscripciones de Discord/Raid-Helper ni permite asignar rangos de acceso.
- Validación: 65 pruebas Node, workerd y build Pages; Chromium local creación,
  edición y archivado, identificación manual y anchuras 320/390/1440 sin overflow.
- Publicación pendiente de comprobación. No se han añadido personas reales en pruebas.

Roster manual publicado en a2910a6: Cloudflare 38384865084, Pages 38384863650 y
validación 38384863642 correctos. Los módulos manual-roster-ui.js y operations-ui.js
servidos en producción coinciden con los comprobados localmente. No se realizó
alta de jugadores reales ni se usó una sesión del propietario para la validación.

## Edición de personajes existentes — 13 de octubre de 2026

- Panel → Roster → «Añadir o editar personajes del roster» permite seleccionar
  cualquier personaje activo, también los registrados por usuarios de Discord.
- PATCH /api/roster/characters/:id exige roster.manage (Líder, Oficial o Raid Leader),
  sesión, origen y CSRF. Actualiza nombre/apellido, clase, rol, especialización,
  profesiones, disponibilidad y notas del personaje; rechaza nombres duplicados.
- Conserva propietario, rango, nombre de cuenta Discord, Main/Alter, origen,
  referencias e historial. El propietario mantiene su edición desde el perfil.
- Auditoría roster.character.updated. Los registros archivados no pueden editarse.
  El botón Archivar continúa limitado a los registros manuales.
- Validación: 66 pruebas Node, build Pages, formato y prueba Chromium con datos
  sintéticos (alta/edición/archivado manual, edición de personaje con cuenta y móvil).
- Sin nuevas variables, secretos, dependencias o migraciones. Despliegue mediante
  los workflows existentes; no se modificaron personajes reales para las pruebas.

## Importación del roster de Raid-Helper — 13 de octubre de 2026

- La edición de personajes existentes se publicó en 4823ac0, Cloudflare 38424672159 correcto.
- El propietario facilita una captura con 22 jugadores e indica Raider para todos
  excepto Mishuka (Oficial) y Tryt (Líder). Lista preparada fuera del repositorio;
  los datos de jugadores no se incluyen en el código ni en los commits.
- Nueva importación JSON autenticada en Panel → Roster, con vista previa y botón
  Aplicar lista. POST /api/roster/import exige roster.manage y CSRF. Compara nombre
  completo normalizado, conserva campos adicionales e historial y evita duplicados.
- Transacción completa: errores de clase, rango, nombres ambiguos o duplicados
  revierten toda la lista. Los registros manuales admiten rango informativo hasta
  Raider, pero siguen sin poder iniciar sesión. No cambia rangos de cuentas Discord.
- Rango visible y filtro del roster incluyen también los registros manuales.
- Lista externa preparada: 16 altas, 6 actualizaciones; Nøxik tanque y darthom DPS
  melee. Roles totales: 2 tanques, 3 sanadores, 7 melee y 10 distancia. Sin inventar
  disponibilidad o especialización; nombres nuevos son los de la captura y no se
  presentan como personajes verificados ni se vinculan a Discord automáticamente.
- Pruebas Node: 67; prueba local de lista de 22 y repetición sin duplicados.
- Bloqueo operativo: este entorno no tiene sesión autenticada del propietario en
  el panel. La lista NO se ha aplicado a producción; debe elegirse el JSON y pulsar
  Aplicar lista desde una sesión autorizada. No se ha creado un acceso alternativo.

Importación publicada en 54639fc: Cloudflare 38425441823, Pages 38425441986 y
validación 38425441891 correctos. Módulo manual-roster-ui.js servido en producción
idéntico al local. Chromium comprobó carga del archivo y aplicación autenticada
con datos sintéticos; workerd y build correctos. Pendiente únicamente aplicar el
archivo del propietario desde su sesión; no se modificaron sus jugadores reales.

## Interfaz dinámica del roster — 13 de octubre de 2026

- Grupos por rol distribuidos en filas de tarjetas adaptables, en lugar de cuatro
  columnas desiguales. Colores e iconos de clase conservados; texto secundario reducido.
- Tarjetas privadas desplegables mediante ratón/teclado, con disponibilidad, jugador
  y tipo de registro. Editar personaje abre y selecciona su ficha cuando el usuario
  tiene roster.manage; datos privados no se añaden al roster público.
- Filtros rápidos por rol, estado pulsado accesible y búsqueda conservada al cambiar
  filtros. Roster del panel hasta 100 por página; otros listados mantienen 20.
- CSS en style.css; transiciones discretas desactivadas con reduced-motion.
- Validación: 67 pruebas Node, build Pages y formato. Chromium: 22 tarjetas, filtros,
  búsqueda combinada, acceso a edición, teclado y sin overflow a 320/390/1440 px.
- Solo presentación: no modifica personajes, clases, rangos, cuentas o datos reales.

Rediseño publicado en 0b30521. Cloudflare 38432556423, Pages 38432557149 y
validación 38432557148 correctos. Tras propagación, roster-ui.js, operations-ui.js
 y style.css coinciden con los archivos locales comprobados (consulta versionada).

## Referencia visual y fundación — 13 de octubre de 2026

- Preferencias del propietario guardadas en docs/DESIGN_REFERENCES.md: referencia
  Guilds of WoW, iconos y prioridades de reclutamiento y tarjetas de progreso.
- Año de fundación confirmado: 2026. Añadido en portada y Hermandad, con descripción
  SEO de inicio actualizada. No se inventa una fecha completa.
- El rediseño de reclutamiento/progreso queda pendiente; sigue el reclutamiento
  abierto. APIs del ejemplo y compatibilidad con WoW Forever no verificadas.

Fundación y referencia publicadas en 737e0c3: Cloudflare 38433741408, Pages
38433743047 y validación 38433743060 correctos; public-views.js verificado en vivo.

## Botones y navegación de fantasía oscura — 13 de octubre de 2026

- Controles con degradado carmesí, bisel y bordes metálicos, estados hover/activo,
  secundarios oscuros y botones deshabilitados sin movimiento. CSS en style.css.
- Cabecera con iluminación tenue, navegación activa con rombo luminoso y menú móvil
  enmarcado. Conserva etiquetas, enlaces, permisos y comportamiento existentes.
- Foco visible y preferencias de movimiento reducido respetadas, sin assets externos.
- Comprobación Chromium de Inicio, Raids, Reclutamiento y Panel a 1440/1100/768/390/320;
  menú, Escape, foco por teclado y reduced-motion correctos, sin errores JavaScript.
- Corregidas reglas de reclutamiento sobrescritas por la cascada que provocaban
  desbordamiento móvil en la introducción y los pasos de candidatura.
- Build Pages y formato comprobados; no cambia datos ni lógica de autenticación.

Controles publicados y verificados en fc95c64: Cloudflare 38434498549, Pages
38434498202 y validación 38434498329 correctos. style.css servido en producción
coincide con el archivo local y /roster responde HTTP 200. Tanda finalizada.

## Transición de carga uniforme — 14 de octubre de 2026

- Las páginas públicas muestran «Abriendo las puertas de Azeroth…» durante el
  arranque, igual que Perfil, sin mostrar fugazmente la presentación SEO simplificada.
- boot-state.js activa el estado antes del primer pintado. El HTML público permanece
  en la respuesta, visible sin JavaScript o al fallar la API. Un límite de 8 segundos
  recupera la presentación si el módulo no arranca; no introduce un retraso mínimo.
- Boot elimina siempre el estado al terminar. Sin detección especial de Google,
  sin relajar CSP, sin cambios de sesión o autenticación. Asset incluido en Pages.
- Chromium: carga lenta, render completado, JavaScript desactivado, error de API y
  módulo bloqueado comprobados. Suite Node y build Pages correctos.

Carga uniforme publicada en c09c087: Cloudflare 38482320338, Pages 38482319564 y
validación 38482319589 correctos; boot-state.js comprobado en producción.

## Rediseño de lectura, reclutamiento y progreso — 14 de octubre de 2026

- Tipografía sans-serif para información y controles, mejor contraste, tamaños y
  espaciado; títulos, tarjetas, formularios, menú y panel mantienen una identidad
  oscura con acentos carmesí. Capa visual en public/theme.css.
- Portada con ilustración vectorial original night-sanctum.svg y el logo existente;
  año 2026 conservado en Inicio/Hermandad. Sin copiar HTML/CSS ni fondos de referencias.
- Reclutamiento: horario/filosofía/expectativas a simple vista, CTA al formulario
  existente, nueve tarjetas con tintes e iconos de clase/especialización y filtros
  combinables de prioridad/rol. Formulario, privacidad y envío existentes conservados.
- Configuración exclusiva del Líder para classPriorities (abierta/alta/media/baja),
  validada en backend y auditada. Por defecto Abierta; no se cambian prioridades reales.
  No se rechazan candidaturas por clase/prioridad; niveles por especialización pendientes.
- Progreso: tarjetas visuales, contadores, barras, estados de jefes y primeras victorias
  procedentes del panel. Sin datos, Onyxia es una referencia explícita sin progreso;
  no crea registros, no simula kills ni conexión a Raider.IO. Portadas fotográficas
  por encuentro y fuentes externas compatibles quedan pendientes de verificación.
- Icono Onyxia local verificado JPEG; procedencia documentada. CSS/JS/SVG incluidos
  en backend y Pages. Sin dependencias, secretos, servicios o migraciones nuevos.
- Validación: pruebas de prioridades autorizadas/inválidas y tarjetas; Chromium en
  ocho rutas y cinco anchuras, guardado/recarga de prioridades, filtros y CTA; sin
  errores de JavaScript ni assets fallidos. No se alteraron jugadores o progreso real.

## 2026-10-14 — Rediseño ilustrado, pendiente de revisión

Rama local `visual/illustrated-guild`. Sin push ni despliegue en esta fase.

- Inicio: castillo panorámico, título y lema oficiales como texto HTML, cuatro accesos ilustrados; horarios y próximas convocatorias conservados.
- Raids: cabecera con expedición, navegación hacia convocatorias/progreso y tarjeta vertical de Onyxia sin datos ficticios. Convocatorias, inscripción y calendario siguen usando sus componentes actuales.
- Roster público: sala de guerra, tabla semántica con iconos de clase, búsqueda/filtros/reset y resumen de composición de la selección. Solo nombre, clase y rol públicos; no se exponen datos privados ni se modifica el editor del panel.
- Sistema visual compartido: negro/carmesí/marfil/oro envejecido, superficies y marcos finos, ilustraciones y degradados independientes. Logo original conservado. Calendario semanal y enlaces inferiores adaptados a móvil.
- Assets: siete WebP en public/assets/art; originales intactos en docs/design-originals. Publicación estática incluida en los exportadores. Único cambio de servidor: registro autorizado de esas siete rutas y su MIME image/webp; no cambia APIs, permisos, autenticación ni base de datos.
- Validación: 69 pruebas Node; build Pages; smoke de ocho rutas y cinco anchuras; revisión adicional de Inicio/Raids/Roster a 1920/1440/768/390 px, búsqueda, rol y reset con datos sintéticos en SQLite en memoria. Capturas en /workspace/pages-validation/illustrated-{home,raids,roster}-{1440,390}.png.
- Diferencias deliberadas con los mockups: no se añaden niveles, presencia online, asistencia pública, raids inexistentes, botín destacado ni guías sin respaldo funcional. Se conserva el contenido y navegación real. La ilustración vertical de Onyxia se muestra completa en su tarjeta.
- Siguiente paso: revisión visual del propietario antes de publicar. No se han tocado datos de producción.

Ajuste solicitado durante la revisión: Google Calendar queda en un desplegable nativo cerrado por defecto, con próximo horario y zona visibles en el resumen. Se conservan selector, fechas y enlace de copia. Comprobados apertura con Enter, cierre y destino calendar.google.com sin enviar datos a Google. 69 pruebas pasan tras el ajuste; formato correcto. Prueba Cloudflare SQLite: 1/1 aprobada antes del ajuste visual del calendario.

Publicación autorizada por el propietario el 14/10/2026: se prepara push a main y despliegue mediante el workflow backend.yml. Los resultados se registrarán al finalizar la comprobación pública.

### Publicación verificada — 14/10/2026

Rediseño publicado con commit `3aeca5e`. Push autorizado a main. Workflows completados correctamente: Cloudflare `38500174193`, Pages `38500168448`, validación `38500168675`. Tras la propagación, las tres rutas públicas responden correctamente y CSS, módulos visuales y siete WebP coinciden byte a byte con los archivos locales. Google Calendar continúa en el desplegable compacto. Sustituye el estado anterior de pendiente de publicación.

## 2026-10-14 — Marcos e iconos en tarjetas de Inicio

Marco metálico fino con cuatro esquinas ornamentales en CSS e iconos SVG decorativos de comunidad, montañas, espadas cruzadas y casco. Títulos actualizados a Explora Azeroth y Raids; descripciones y destinos conservados. Sin nuevas imágenes, dependencias ni cambios de backend. Verificado build y navegador a 1920/1440/768/390 px, sin desbordamientos ni errores JS. Publicación siguiendo la autorización vigente del propietario.

## 2026-10-14 — Menú ilustrado propio y encuadre

Iconos SVG de línea decorativos en los siete enlaces públicos y Panel (solo usuarios autorizados). Barra oscura con borde metálico, activo carmesí y foco visible; todos los nombres y destinos conservados. Panel recibe aria-current después de insertar su enlace. Logo alineado y encuadre del castillo ajustado a escritorio/móvil. Menú adaptable con pruebas de abrir/cerrar y Escape a 900/800/768/390 px, siete iconos públicos, siete anchuras sin overflow. 69 pruebas aprobadas; pruebas existentes de ocho rutas también pasan. Sin cambios backend.

## 2026-10-14 — Continuidad visual y segunda serie de ilustraciones

Rediseñados los bloques antiguos señalados en Inicio, Hermandad, Progreso, Reclutamiento y Contacto: superficies carbón/carmesí, marcos metálicos finos, cabeceras ilustradas y tarjetas de clase con acento de su color. Calendario compacto conservado. Los nueve assets nuevos se incorporan con autorización expresa; ubicaciones y originales en docs/design-originals/README.md. Onyxia usa la ilustración del dragón tanto en la referencia vacía como en progreso registrado; reconoce también el nombre existente «Guarida de Onixya». No altera nombres, cifras, estados, prioridades ni formularios.

Nueve WebP añadidos al registro estático y exportadores; sin cambios en APIs, permisos o base de datos. Validación: 69 pruebas aprobadas, incluyendo construcción Pages; navegador en ocho rutas/cinco anchuras, filtros de reclutamiento, persistencia de prioridades y ausencia de errores/recursos fallidos. Capturas de las cinco páginas a 1440/390 en /workspace/pages-validation/finish-*.png. Fixture sintético de Onixya mantiene 0/1 y muestra el fondo del dragón. Corregido desbordamiento móvil del layout antiguo de Hermandad. Publicación autorizada dentro de la iteración visual vigente.

### Corrección de alineación en Reclutamiento — 14/10/2026

Dos paneles con la misma altura, bordes superior/inferior alineados y espaciado uniforme; CTA y nota inferior colocados al pie. Horario y filosofía mantienen alturas iguales. Textos y acciones conservados. Comprobación de geometría a 1440/1280/1024 y sin overflow a 768/390/320, captura alignment-1440.png; smoke de ocho rutas aprobado. Ajuste exclusivamente CSS.

## 2026-10-14 — Corrección de pestañas del panel

Causa: Convocatorias refrescaba cada 30 segundos sobre #panel-body, reutilizado por Progreso; host.isConnected seguía siendo true. Cada selección ahora crea su propio contenedor y desconecta el anterior. Los errores tardíos solo se muestran si el host sigue activo. Convocatorias no renderiza ni inicia polling tras una carga si su host ya está desconectado. Sin cambios de backend.

Validación: 69 pruebas aprobadas. Regresión de navegador /workspace/pages-validation/panel-race-regression.mjs con SQLite en memoria: polling acelerado, respuesta tardía correcta, error tardío y vuelta a Raids; Progreso y aria-pressed permanecen sincronizados, sin errores JS.

## 2026-10-14 — Revisión de errores de frontend

Cambios exclusivamente CSS, sin modificar funciones, endpoints ni datos:
- Checkbox «Solo mis inscripciones»: ya no hereda ancho mínimo de campos de texto (desbordaba 13 px); alineación y área de etiqueta corregidas.
- Tipografía de campos móviles: 16 px hasta 900 px para evitar el zoom automático habitual de Safari iOS (no se ha ejecutado Safari).
- Formularios a 320 px: fechas de Asistencia y creación de convocatorias contenidas; filtros apilados y columnas sin mínimo intrínseco.
- Foco visible explícito para desplegable de Google Calendar; hover de enlaces respeta movimiento reducido.

Verificación en Chromium: nueve páginas a 1440/1024/900/768/390/320, medición de overflow de textos/controles/formularios; todas las pestañas del panel a 1440/390/320, sin incidencias restantes en esta comprobación. Smoke existente de ocho rutas, filtros/prioridades/calendario aprobado. La corrección anterior del panel 326e4ed está desplegada (workflow 38560504905) y su módulo público coincide con el local.

## 2026-10-14 — Coherencia visual entre páginas públicas (Claude)

Trabajo coordinado con Codex en main; archivo tocado: `public/theme.css` (bloque final «Consistency pass»). Solo CSS, sin cambios de datos, APIs, permisos ni textos.

- Pie de página alineado con el contenedor de las páginas (mismos márgenes laterales y ancho máximo); aviso legal y botón de estadísticas en una fila más compacta.
- Inicio: títulos de las cuatro tarjetas ilustradas alineados aunque la descripción ocupe una o dos líneas.
- Raids: la tarjeta de Onyxia ocupa todo el ancho del contenido y la ilustración llena su marco (antes quedaba centrada y con bandas negras en móvil); título con la tipografía serif común.
- Progreso: nota «Progreso registrado…» alineada con la tarjeta. La tarjeta «Guarida de Onixya» sigue mostrando el dragón y los datos reales (Normal, Onyxia «No intentado», 0/1, comprobado contra /api/public de producción y replicado en QA local).
- Reclutamiento: nueve clases en rejilla 3×3 (sin Druida huérfano), 2 columnas en tableta y 1 en móvil con tarjetas más compactas; titular de «Así jugamos» en serif.
- Horario semanal: en móvil pasa de siete losetas altas a una lista compacta día · tipo · horario (dos líneas por debajo de 380 px); textos auxiliares a 12–13 px.
- Roster: las etiquetas de rol no se parten en dos líneas.

Validación: 69 pruebas Node y build Pages correctos. Capturas de página completa con Edge (playwright-core, fuera del repo) de las siete páginas públicas a 1440/1024/768/390/320 px: sin desbordamiento horizontal, sin errores JavaScript ni recursos fallidos.
Publicado: commit `a3ad894` en main; Pages `38635391332` y validación `38635391300` correctos; backend Cloudflare `38645488758` correcto (lanzado con gh). theme.css servido en producción idéntico al local; siete rutas públicas y /api/health responden 200; capturas reales a 1440/390 sin desbordamiento ni errores JS, «Guarida de Onixya» con datos reales 0/1.
Pendiente propuesto: botón «Acceso de miembros» a ancho completo en la cabecera móvil (ocupa espacio en todas las páginas), orden de bloques en Raids (pestañas tras el filtro vacío) y tipografía de las cabeceras de sección sans/serif aún mixta en algunos bloques.

## 2026-10-15 — Enlace de afiliado RestedXP

A petición del propietario (código de afiliado Tryt; su cupón ofrece un 10% de descuento a quien compre desde el enlace, comprobado por él con otra persona).
- Botón persistente en la cabecera de todas las páginas: «10% de descuento · RestedXP», estilo carmesí/oro propio, abre https://shop.restedxp.com/forever/ref/Tryt/ en otra pestaña con rel="sponsored noopener" y texto accesible que indica enlace de afiliado. En móvil comparte fila con «Acceso de miembros» (la cabecera queda más baja que antes).
- Un único banner discreto (728×90) al final de Inicio, rotulado «Aliado de la hermandad · Enlace de afiliado», hacia https://shop.restedxp.com/ref/Tryt/. Copia local en public/assets/partners/ (la CSP solo admite imágenes propias y así no se carga nada de terceros sin pulsar). Los banners de 160×600 y 320×365 no se usan para no recargar la web.
- Sin scripts ni seguimiento de terceros; no cambia CSP, analítica, APIs ni datos. Registrado el asset en app.mjs, build y exportador de Pages.
- Corrección de paso: a más de 1640 px las ilustraciones de cabecera llegan ahora a ambos bordes; el menú de escritorio pasa a segunda fila hasta 1380 px para dejar sitio al botón.
- Validación: 69 pruebas Node, prueba workerd y build Pages correctos; capturas de las siete páginas a 2560/1920/1440/1381/1280/1100/900/768/390/320 px sin desbordamiento ni errores JS.
Publicado: commit `0feb409`; Pages `38648958730`, validación `38648958780` y backend Cloudflare `38648980775` correctos. theme.css y public-layout.js servidos idénticos al local; banner servido (200); capturas reales de siete rutas a 1920/1440/390/320 sin desbordamiento ni errores JS.

## 2026-10-15 — Horario semanal legible, lista de valores e icono de Raids

- Calendario semanal rehecho (Inicio, Hermandad y Raids): nombres de día 14 px, títulos 22–26 px, horario 16 px con icono de reloj y detalle de cada noche («Continuación · Progreso pendiente o contenido alternativo», «Raid de 20 · Empieza el progreso semanal», «Raid de 40 · Roster conjunto de la hermandad»). Las noches de raid ocupan más ancho; marca «Hoy» según Europe/Madrid. Por debajo de 1100 px pasa a filas legibles; en móvil, filas compactas. Días y horas siguen leyéndose de la configuración.
- Nota del horario reescrita con los mismos hechos y a 15 px.
- Hermandad: números 01–03 con ancho fijo para alinear los títulos; textos a 15 px. Eliminada la franja clara que la ilustración del campamento trae en sus últimas filas (el fondo se extiende por debajo del marco).
- Icono de Raids del menú redibujado (dos espadas cruzadas limpias, trazo de línea como el resto).
- Validación: 69 pruebas Node, prueba workerd y build Pages; siete páginas a 1920/1440/1280/1024/768/390/320 px sin desbordamiento ni errores JS.
Publicado: `0e8ee4d`; backend `38650997078`, Pages `38650986419` y validación `38650986410` correctos; theme.css/public-layout.js servidos idénticos y capturas reales de Inicio/Hermandad/Raids a 1440/390 sin incidencias.

## 2026-10-15 — Panel y perfil con la línea visual actual

- Causa: Panel y Perfil no marcaban `data-page` en el body, así que no recibían la capa visual nueva (seguían las tarjetas azul marino antiguas). app.js lo marca ahora para esas dos rutas antes de renderizar; sin cambios de lógica, permisos ni datos.
- Cabecera ilustrada (sala de guerra en Panel, campamento en Perfil), títulos serif y pestañas en una barra enmarcada con activo carmesí; en móvil, una sola fila deslizable en lugar de cinco filas.
- Métricas en oro, avisos con filete dorado a 14 px, leyendas y desplegables en oro, casillas de días/clases/roles en cuadrícula compacta, tablas con cabecera dorada a 14 px, grupos del roster con marco y contador carmesí. Filtros en 2 columnas en móvil; contadores de composición en tres columnas.
- Validación: 69 pruebas Node, prueba workerd y build Pages; las 12 pestañas del Panel y el Perfil con sesión QA de líder (datos sintéticos) a 1440/1024/768/390/320 px sin desbordamiento ni errores JS; páginas públicas sin regresiones.
Publicado: `aa1b606`; backend `38652050382`, Pages `38652035269` y validación `38652035080` correctos. theme.css y app.js servidos idénticos al local tras la propagación; /panel y /perfil responden 401 sin sesión, como corresponde. No se ha visto el panel de producción con una sesión real: pendiente de revisión del propietario.

## 2026-10-15 — Reclutamiento por especialización

- Petición de un miembro de la hermandad: prioridades por especialización y no por clase.
- Ajustes: nuevo specPriorities (`Clase:specId` → abierta/alta/media/baja), validado en backend (clase existente, especialización de esa clase, prioridad permitida) y auditado. Sin prioridad propia, la especialización hereda la de su clase, así que la configuración anterior se conserva. No se cambian prioridades reales.
- Reclutamiento público: 28 tarjetas de especialización agrupadas por rol (Tanques, Sanadores, DPS cuerpo a cuerpo, DPS a distancia), con icono de especialización y de clase, color de clase y prioridad; las altas primero. Filtros de prioridad y rol conservados; los grupos vacíos se ocultan.
- Panel → Configuración: un selector por especialización, agrupados por clase.
- Validación: 83 pruebas Node (herencia y orden por prioridad, validación de especialización ajena e intento __proto__), workerd y build; navegador: guardar en el panel, ver en Reclutamiento, filtros combinados y mensaje vacío, 1440/390 sin desbordamiento ni errores.
- Publicado: `04249ac`; backend 38731593684, Pages 38731560213 y validación 38731560265 correctos. En producción Reclutamiento muestra las 28 especializaciones en 4 grupos, con las prioridades por clase que ya había heredadas por sus especializaciones (alta, media y baja presentes), sin errores JS.

## 2026-10-15 — Tablero de alineación: clases, roles y bufos

- Datos reales de la plantilla de Forever: Raid-Helper envía el grupo (Tank/Melee/Ranged/Healer) como clase y la clase real en la especialización. La clase se toma del personaje vinculado o Main en la web; si no, de una especialización inequívoca (Affliction → Brujo, Beastmastery → Cazador…). Holy, Protection y Restoration sin personaje web quedan «?» en lugar de adivinar.
- Tarjetas con color e icono de clase, nombre completo, rol específico (Tanque, Sanador, Melee, Distancia) y avisos en una segunda línea; contadores por rol; huecos libres visibles en cada grupo; los grupos ocupan todo el ancho.
- Bufos: franja de bufos de banda (Intelecto Arcano, Entereza, Espíritu divino, Marca de lo Salvaje, Bendiciones) y en cada grupo los de grupo (Grito de batalla, Tótems, Aura de paladín, Pacto de sangre, Aura de disparo certero con Puntería), cubiertos o ausentes con su motivo. Catálogo editable en public/raid-buffs.js, marcado como provisional: WoW Forever está en beta y las fuentes (Classic Era y guías de la comunidad: nivel 60, 9 clases en ambas facciones, algunos bufos de talento pasan a básicos) no son oficiales.
- Validación: 82 pruebas Node, workerd y build; navegador con convocatoria ficticia en formato Forever a 1440/1024/768/390/320 sin desbordamiento ni errores.
- Publicado: `06f3ab4`; backend 38726550548 (bot sigue activo), Pages 38726535542 y validación 38726535510; módulos servidos idénticos al local.

## 2026-10-15 — Alineaciones de raid y convocatorias por privado

- Decisión del propietario (sustituye a «sin bot ni avisos a Discord»): bot propio para mensajes privados de convocatoria; estado «Convocado» que se confirma tras la raid; grupos de 5 más banquillo.
- Panel → Raids → Alineación: inscritos de Raid-Helper (excepto ausencias) en tarjetas por clase; arrastrar con ratón, asa táctil o selector «Mover a…» accesible; grupos según capacidad (20 → 4, 40 → 8), límite de 5 por grupo, banquillo, autocompletar equilibrado, borrador con control de revisión (409 si otro la cambió).
- Enviar convocatoria crea una convocatoria por jugador (raid_callups) y encola el privado. Reenviar solo avisa a quien cambia de puesto o sale. Cola con reintentos (429/5xx), privados cerrados → fallo con motivo, envío interrumpido o sin respuesta → «sin confirmar» y nunca se repite solo. Sin bot: se guarda igual y queda «Sin aviso».
- Perfil → Convocatorias muestra «Mis convocatorias» (grupo y asistencia). Tras la raid, «Confirmar asistencia» prerrellenado (grupos Asistió, banquillo Reserva) usa el endpoint de asistencia existente; solo cuenta para quien tiene cuenta y personaje.
- Migración 009 aditiva (raid_lineups, raid_lineup_slots, raid_callups); copias en base 9, compatibles con 5–8; las convocatorias restauradas no reenvían privados.
- Bot: scripts/configure-discord-bot.mjs y paso en backend.yml validan token y presencia en el servidor e instalan DISCORD_BOT_TOKEN y DISCORD_DM_ENABLED como secretos del Worker sin imprimirlos. Guía en docs/DISCORD_BOT.md. Pendiente del propietario: crear el bot, invitarlo y guardar el secreto en GitHub.
- Validación: 82 pruebas Node (5 nuevas: permisos, validación, concurrencia, envío sin bot, entrega simulada con éxito/fallo/sin confirmar/límite y reenvío), workerd y build; navegador con convocatoria ficticia en memoria: autocompletar, arrastre con ratón y táctil, selector, guardar, enviar, perfil del miembro y anchos 1440/1024/768/390/320 sin desbordamiento ni errores.
- Publicado: `f1dcf79`; backend 38720564041, Pages 38720544873 y validación 38720545027 correctos. El paso del bot informó «secret not configured» (esperado). Módulos servidos idénticos al local; rutas de alineación y convocatorias responden 401 sin sesión; /api/public conserva los 23 personajes tras la migración 009.
- Bot activado el 15/10/2026: aplicación «Convocatorias» privada (sin enlace de instalación público, sin intents ni permisos), añadida al servidor por el propietario. Backend 38723441540: «Discord bot authenticated and present in the guild server» y secreto instalado; DISCORD_DM_ENABLED=true. El paso del bot ya no bloquea el deploy si falla (continue-on-error). El propietario confirmó el 15/10/2026 que la convocatoria real y el mensaje privado funcionan.

## 2026-10-15 — Imágenes en WebP

- Los 35 iconos JPEG de clase/especialización/Onyxia, el logo PNG y el banner de RestedXP pasan a WebP (sharp, calidad 85–88; logo reducido de 1254 a 1024 px). Recursos de imagen de 2,53 MB a 0,33 MB; el logo de 2,4 MB a ~0,25 MB.
- Se conserva guild-logo.png únicamente para og:image (vista previa en redes, compatibilidad). night-sanctum.svg sigue en SVG por ser vectorial. Las ilustraciones ya eran WebP.
- Actualizadas rutas del servidor (image/webp), build, exportador, favicon y pruebas (la de iconos verifica ahora la firma RIFF/WEBP). Originales eliminados del árbol; quedan en el historial de Git.
- Validación: 77 pruebas Node, workerd y build; 76 imágenes en 11 páginas (públicas, perfil, armería y panel) cargadas en WebP sin roturas.
- Publicado: `96bfb59`; backend 38716891939, Pages 38716871708 y validación 38716871683 correctos. En producción las 7 páginas públicas cargan solo WebP, sin imágenes rotas; los .jpg antiguos responden 404.

## 2026-10-15 — Armería estilo «paperdoll», cabecera y ajustes de personaje

- Componente común public/paperdoll.js en el perfil y en la pestaña Equipamiento de la ficha: columnas de objetos a izquierda y derecha, personaje en el centro, armas debajo y estadísticas al pie; nivel de objeto medio, ranuras registradas y origen. La calidad solo tiñe marco y nombre. Ranuras vacías con estado sereno; sin objetos ni estadísticas inventados.
- Disposición y lista de estadísticas definidas por versión de juego en armory-catalog.js. Imagen del personaje solo desde rutas locales (la CSP bloquea imágenes externas); hoy se muestra silueta con el emblema de clase.
- Migración 008 aditiva: `characters.stats` (JSON, solo para un futuro proveedor). Copias de seguridad en base 8, compatibles con 5–7.
- Cabecera del perfil rediseñada (marco con esquinas, emblema circular con distintivo Main, indicadores en franja con anillo de asistencia, botón «Salir» compacto). Tarjetas de personaje con «Ver ficha» y menú «Ajustes» (editar, marcar Main, archivar) que se cierra al pulsar fuera o con Escape.
- Validación: 77 pruebas Node, workerd y build; navegador con sesión QA y objetos ficticios solo en memoria a 1440/1024/768/390/320 sin desbordamiento ni errores.
- Publicado: `1c039e4`; backend 38715402437, Pages 38715383010 y validación 38715383021 correctos. Módulos servidos idénticos al local; /api/public conserva 23 personajes y el progreso tras la migración 008; /perfil pide sesión.

## 2026-10-15 — Perfil convertido en panel personal

- /perfil abre directamente la armería del personaje Main: mosaico de ranuras y tarjetas de lista BiS (progreso conseguido/prioritario), guías comprobadas y datos pendientes de la ficha, todas enlazadas a la ficha completa.
- Cabecera con emblema de clase, rango, asistencia y número de personajes como indicadores compactos; selector de personaje sin recarga.
- Menú fijo de secciones (Mi armería, Personajes, Wishlist, Botín, Convocatorias) con URL #sección, historial del navegador, animación de entrada, esqueleto de carga y movimiento reducido respetado. Todo a uno o dos clics.
- Personajes en tarjetas por clase (Ficha, Editar, Marcar Main, Archivar) y formulario plegable. Se reutilizan las APIs, la wishlist, el historial de loot, el consejo y las convocatorias existentes; sin cambios de backend ni datos.
- Validación: 77 pruebas Node, workerd y build; navegador con sesión QA a 1440/1024/768/390/320 sin desbordamiento ni errores, navegación por menú, atrás, cambio de personaje, edición y enlace a la lista BiS.
- Publicado: `fbff490`; backend 38713389293, Pages 38713376625 y validación 38713376874 correctos; módulos servidos idénticos al local; /perfil pide sesión (401). Pendiente de revisión del propietario con su sesión.

## 2026-10-15 — Armería, listas BiS y guías (rama feature/armeria, sin publicar)

- Ficha por personaje en `/armeria` (Resumen, Equipamiento, Mi BiS, Guías, Revisiones), enlazada desde el perfil y el roster del panel; Panel → Guías externas para el Líder.
- Migración 007 aditiva: amplía `characters` y crea equipamiento, listas/entradas BiS, proveedores y enlaces de guías, revisiones y notas internas. Copias de seguridad en base 7, compatibles con 5 y 6.
- Sin objetos, equipamiento, listas ni enlaces de guía precargados; solo los tres proveedores. WoW Forever marcado como provisional en el catálogo. Detalle en docs/ARMORY.md.
- Validación: 77 pruebas Node (6 nuevas de Armería y 2 de copias) y prueba workerd; navegador con sesión QA: recorrido completo, permisos y anchos 1440/1024/768/390/320 sin desbordamiento ni errores JS.
- Publicado con autorización del propietario: merge `33f0672` en main; backend `38658863757`, Pages `38658853228` y validación `38658853322` correctos. Los módulos de Armería, app.js y theme.css servidos idénticos al local; /armeria, /api/armory/* y panel/perfil responden 401 sin sesión; /api/public conserva los 23 personajes y el progreso real tras la migración 007; páginas públicas a 1440/390 sin regresiones.
- No se ha abierto una ficha real con sesión de Discord en producción: pendiente de prueba del propietario. Ningún enlace de guía cargado todavía.

## 2026-10-15 — Estados vacíos honestos en Asistencia, Loot y Wishlists

- El propietario señaló la tarjeta grande «Sin resultados · No hay registros que coincidan con esta búsqueda» en secciones que todavía no tienen datos (no hay APIs/catálogo de objetos ni de raids de Forever).
- Cuando la lista no tiene ningún registro se muestra un aviso compacto que explica la situación, sin buscador ni paginación vacíos: Asistencia (se anota a mano; sin conexión con registros de combate), Loot (asignación manual; sin catálogo verificado de objetos/bosses) y Wishlists (cada miembro desde su perfil; objetos escritos a mano). «Sin resultados» se conserva solo cuando una búsqueda o un filtro no encuentran coincidencias.
- Cambio en operations-ui.js (parámetro opcional de `paginated`) y estilo `.empty-note` en theme.css. Sin cambios de APIs ni datos.
- Validación: 69 pruebas Node, workerd y build; navegador local con sesión QA: avisos en las tres pestañas y en el historial de loot del perfil, «Sin resultados» al filtrar asistencia y al buscar en el roster, 1440/390 px sin errores.
Publicado: `7628b5a`; backend `38652910420`, Pages `38652910475` y validación `38652910464` correctos; theme.css y operations-ui.js servidos idénticos al local.

## 2026-10-16 — Navegación por rango, perfil unificado, wishlist por jefe y convocatorias visuales (rama claude/navegacion-perfil)

- Navegación: los miembros ven las páginas públicas y «Mi perfil»; el Panel solo aparece con `roster.read` y el servidor sigue respondiendo 403/401 en accesos directos. Pestañas del panel renombradas a herramientas de gestión (Gestión del roster, Convocatorias, Registrar botín, Wishlists de la hermandad, Consejo de botín —solo Líder—, Registrar progreso). Candidaturas intactas.
- Mi perfil reúne Armería, Personajes, Wishlist / BiS, Botín y Convocatorias. El personaje elegido se conserva en la URL (`?personaje=`) y en el navegador; Main/Alter visible en selector, cabecera y tarjetas. Datos de la ficha y guías comprobadas dentro de Armería; desaparece «Ver ficha completa».
- `/armeria`: los personajes propios redirigen al perfil; los rangos con `armory.read` ven una ficha de solo lectura (Resumen, Equipamiento, Guías). Revisiones y notas internas salen del recorrido visible; sus tablas, datos y API se conservan.
- Equipo: cada hueco abre un panel contextual. Solo el propietario registra el objeto a mano (`PUT/DELETE /api/armory/characters/:id/equipment/:slot`, origen manual, auditado). No hay catálogo verificado de Forever: se explica en el panel y no se inventan iconos ni estadísticas.
- Wishlist / BiS única por personaje: raid → jefe → botín, estados BiS / Me interesa / Pasar, «Ya lo tengo», filtros y alta manual por jefe. Jefes desde el progreso registrado; objetos desde la wishlist del jugador y el historial de botín. Conmutador «Equipo actual / Objetivo BiS» en Armería con los mismos datos. `PATCH /api/wishlists/:id` solo para el propietario.
- Migración 010 aditiva: copia las entradas BiS a la wishlist (principal o Prioritario → BiS, resto → Me interesa, Conseguido → conseguido) conservando raid, jefe, hueco, prioridad y notas; las tablas BiS originales quedan intactas. Crea `raid_boss_plans` y `raid_boss_assignments`. Copias en base 10, compatibles con 5–9.
- Botín: consejo actual con nombre y rango (enlace a perfil de Discord solo para cuentas reales, sin prometer conversación), «¿Dudas sobre el botín?» con el formulario de contacto existente (asunto «Consulta sobre botín») e historial.
- Convocatorias del jugador: «Tu estado» separando inscripción en Raid-Helper, plaza en la alineación web y asistencia; composición por grupos con color e icono de clase y «Tú» resaltado; última sincronización y aviso de datos desactualizados; ayuda plegable. Los miembros solo ven alineaciones enviadas.
- Participación por jefe planificada en la web por quienes gestionan la convocatoria (Dentro / Reserva / Pendiente). Sin asignación = Pendiente. Las convocatorias antiguas sin plan siguen igual. No se sincroniza con Discord.
- Corregido: expresiones regulares sin barra invertida en lineup-board.js (la especialización «Shadow» se leía como «hadow» y no se quitaban los dígitos finales), y el anillo de asistencia del perfil, bloqueado por la CSP.
- Validación: 88 pruebas Node (9 nuevas: estados de wishlist, equipo manual, migración sin pérdida, alineación visible solo enviada, plan por jefe y permisos), workerd y build; navegador con servidor QA en memoria: Líder, miembro y visitante, rutas directas, persistencia tras recargar, cambio rápido de pestañas, 1440 y 390 px sin desbordamiento ni errores JS.
- Publicado: merge `76125a3` en main (rama `claude/navegacion-perfil` también subida); backend 38823185291, Pages 38823172519 y validación 38823172473 correctos. Los nueve módulos cambiados servidos idénticos al local; /api/public conserva 23 personajes y el progreso tras la migración 010; /perfil, /panel, /api/wishlists y /api/armory/* responden 401 sin sesión. Pendiente: revisión del propietario con su sesión de Discord.

## 2026-10-16 — Guía interactiva de Mi perfil

- Botón «Guía del perfil» en la cabecera (con un punto discreto hasta la primera vez; nunca se abre sola). 17 pasos por las cinco secciones: cambia de sección por sí misma, ilumina cada elemento con el resto atenuado y mueve la ventana con transiciones.
- Controles: Atrás, Siguiente, «Saltar sección», puntos para ir a cualquier paso, cerrar con × o Escape, flechas del teclado. El foco queda dentro de la ventana y vuelve al botón al cerrar. En móvil la ventana se acopla abajo o arriba según dónde esté el elemento. Respeta «reducir movimiento».
- Los pasos cuyo elemento no existe para ese jugador (sin personajes, sin convocatorias) se omiten solos. Módulo nuevo `public/profile-tour.js`; sin dependencias externas (CSP intacta) ni cambios de backend.
- Validación: 88 pruebas Node y build; navegador con servidor QA en memoria a 1440 y 390 px: recorrido completo, atrás, salto por puntos, saltar sección, teclado, Escape y foco, sin errores JS.
- Publicado: `6d0793a`; backend 38828855194, Pages 38828856097 y validación 38828856246/38828855946 correctos; profile-tour.js, profile-view.js y theme.css servidos idénticos al local.

## 2026-10-16 — Revisión de seguridad

- Revisado: cabeceras, cookies de sesión (HttpOnly, SameSite=Lax, Secure, guardadas como hash), OAuth de Discord (state de un solo uso), CSRF (Origin + token + JSON obligatorio), permisos por rango en el servidor, propiedad de personajes/wishlist/equipo, validación de entradas, escape de HTML en navegador y servidor, menciones bloqueadas en avisos de Discord y errores internos ocultos. Sin fallos en esas áreas.
- Corregido (importante): el rango solo se comprobaba al iniciar sesión y la sesión dura 7 días, así que quien salía del Discord o perdía su rol conservaba el acceso hasta una semana. Ahora el bot revisa al miembro cada 10 minutos: si ya no está en el servidor (código Unknown Member 10007) se cierran todas sus sesiones; si cambió su rol, el rango se actualiza al momento. Si Discord falla o el bot no ve el servidor, la sesión se mantiene.
- Añadido: cabeceras Cross-Origin-Opener-Policy, Cross-Origin-Resource-Policy, X-Frame-Options y `object-src 'none'` en la CSP; Permissions-Policy ampliada (pago y USB). Candidaturas anónimas limitadas a 3 cada 10 minutos por dirección y 30 por hora en total. Límite de intentos en la vuelta del inicio de sesión.
- Pendiente: 3 avisos de npm en herramientas de desarrollo (sharp dentro del simulador local de Wrangler), no en la web publicada. La versión que lo corrige (4.151.0) tiene dos días y depende de una beta; se actualizará cuando madure.
- Validación: 95 pruebas Node (7 nuevas de sesiones, cabeceras y límites), workerd y build del backend.
- Publicado: `dc6da32`; backend 38830378512, Pages 38830378814 y validación correctos. Cabeceras nuevas comprobadas en producción; /api/public 200 y /api/me sin sesión responde sin usuario. La escaparate de GitHub Pages solo enlaza al backend, así que la nueva Cross-Origin-Resource-Policy no le afecta.

## 2026-10-16 — Pack de assets del propietario

- Retratos de las 9 clases (fondo transparente, 600×800 WebP, 100–170 KB) en el centro de la Armería cuando el personaje no tiene imagen propia. **Provisionales**: el pie lo indica («Se sustituirá por tu personaje real cuando la web se conecte con la API de Blizzard»).
- Nuevo retrato de Onyxia como icono de jefe (wishlist, progreso y escaparate), 256 px.
- Imagen para compartir 1200×630 (`og-image.jpg`) en Open Graph y Twitter (`summary_large_image`), también en la copia de GitHub Pages.
- Iconos de aplicación desde el nuevo logo: favicon PNG 32 px, icono de iPhone 180 px, 192/512 px y `site.webmanifest` con rutas relativas. El emblema plateado de la web no cambia.
- Corregido: el estilo genérico de hover de los botones se aplicaba a los huecos de equipo.
- Validación: 95 pruebas Node y build (la exportación crea la carpeta de retratos); navegador QA a 1440 y 390 px con el retrato cargado y rutas nuevas con su tipo correcto.
- Publicado: `0d22dc8`; backend 38833526845, Pages 38833527191 y validación 38833527172 correctos. Retratos, icono de Onyxia, imagen para compartir, iconos y manifiesto responden 200 con su tipo en producción; og:image apunta a og-image.jpg; paperdoll.js idéntico al local.

## 2026-10-16 — Carga de imágenes

- Causa de que el texto apareciera antes que las imágenes: todos los archivos se servían con `Cache-Control: no-store`, así que cada visita y cada cambio de página volvía a descargar las ilustraciones; además, las de cabecera están en el CSS y el navegador solo las pedía después de pintar el texto.
- Imágenes con caché de un día y renovación en segundo plano; JS/CSS con huella (ETag) y `no-cache`, de modo que un despliegue se ve al momento y si no cambió responde 304 sin descargar. Las páginas HTML siguen sin guardarse.
- `boot-state.js` pide con prioridad alta la ilustración principal de cada página antes de pintar y la muestra con un fundido suave (nunca queda oculta más de 2,5 s).
- Logo de cabecera, pie y pestaña en versión de 128 px (9,5 KB en lugar de 261 KB) en todas las páginas.
- Carga diferida (`loading="lazy"`) y decodificación asíncrona en iconos y en las imágenes que quedan más abajo; fundido en retratos, emblemas, Onyxia y el banner de RestedXP. El retrato de clase de la Armería se pide con prioridad.
- Validación: 96 pruebas Node (nueva: caché de imágenes, 304 con ETag y páginas sin guardar) y build; navegador: ilustración precargada en Inicio, Raids, Hermandad y Perfil, nada oculto y, al recargar, todas las imágenes salen de la caché (0 bytes).
- Publicado: `f85ebea`; backend 38834455382, Pages 38834454890 y validación 38834454775 correctos. En producción las imágenes llevan caché de un día con ETag, app.js responde 304 si no ha cambiado, las páginas siguen en no-store y el logo de 128 px pesa 9,5 KB.

## 2026-10-16 — Entradas animadas y transiciones entre páginas

- Ninguna imagen aparece de golpe en ninguna página: `public/motion.js` vigila el contenido y aplica un fundido a toda imagen que aún no está cargada (las que vienen de la caché se muestran tal cual) y a las ilustraciones de fondo de cabeceras, tarjetas y bandas mientras se descargan (máximo 2,5 s ocultas).
- Inicio: la ilustración del castillo se asienta con un zum suave, el texto de la portada entra línea a línea y después las cuatro tarjetas; las secciones de más abajo aparecen al hacer scroll.
- Cambio de página: transición nativa del navegador (View Transitions entre documentos) con la cabecera fija y fundido del resto; en navegadores sin soporte (Firefox), fundido de salida de 0,18 s. En todas las páginas el contenido sube suavemente al estar listo.
- Todo se desactiva con «reducir movimiento». Sin dependencias externas.
- Validación: 96 pruebas Node y build; navegador a 1440 y 390 px: fotogramas de la entrada, nada oculto al terminar, 7/7 secciones reveladas al bajar y navegación Inicio → Raids sin errores.
- Publicado: `e1e678f`; backend 38835547515, Pages 38835548161 y validación 38835547966 correctos; motion.js, app.js y theme.css servidos idénticos al local.

## 2026-10-16 — Entrada cinematográfica en Inicio

- Intro (una vez por sesión del navegador, se salta con un clic o una tecla): pantalla oscura, el emblema se enciende con brillo dorado, una línea de luz y el nombre que se despliega; el telón se abre en dos mitades sobre el castillo. Se marca antes del primer pintado para que la página no asome debajo; si el módulo fallara, se descubre a los 3 s.
- Portada viva: el castillo sale del desenfoque con un zum profundo (recortado a su zona), brasas que suben sobre la escena, el título entra letra a letra con un destello dorado que lo recorre, el menú baja desde arriba y el resto del texto llega en cascada.
- Tarjetas de aventura «repartidas» en 3D con sus esquinas doradas encendiéndose; las secciones inferiores aparecen al hacer scroll con desenfoque y sus elementos en cascada.
- Emblema de 320 px (40 KB) para la intro. Título con etiqueta accesible «Darkness of the Fallen». Todo se desactiva con «reducir movimiento».
- Validación: 96 pruebas Node y build; navegador a 1440 y 390 px con fotogramas de 0,15 a 6 s, salto por clic, sin intro en la segunda visita, nada oculto al terminar y sin desbordamiento.
- Publicado: `ed16e19`; backend 38836454470, Pages 38836454070 y validación correctos; motion.js, boot-state.js y theme.css servidos idénticos al local; emblema de 320 px disponible.

## 2026-10-16 — Sistema de logros con medallas

- Diseño acordado con el propietario: logros personales (por persona, sumando Main y Alters) y de la hermandad; solo automáticos; cuentan desde la activación (sin historial previo); niveles bronce/plata/oro (10/25/50 puntos); ranking histórico (Top 10 y tu puesto); visibles para miembros; muro público de la hermandad en Progreso; el banquillo cuenta como asistencia; algunos secretos («???» hasta conseguirlos); sin avisos.
- Migración 011 aditiva: `user_achievements`, `guild_achievements` y fecha de activación en la configuración (`achievementsSince`). Copias en base 11, compatibles con 5–10. Las medallas ganadas no se pierden aunque cambien los registros.
- Motor en `src/achievements.mjs` (catálogo solo en el servidor para que los secretos no se lean en el navegador): asistencia, rachas por semanas de raid de la hermandad, puntualidad, testigo de primeras victorias (misma noche, hora de Madrid), conquistador, convocatorias, banquillo, ficha, armería, wishlist, familia, «Ave fénix» y «Maratón»; hermandad: primera sangre, azote de jefes, raid conquistada, hermandad viva y noches de raid. API `GET /api/achievements` (miembros) y `guildAchievements` en `/api/public`.
- Medallas solo con CSS (`public/medals.js`): cinta del color de la categoría, disco metálico por nivel con canto acordonado, anillo grabado, icono en relieve, destello al pasar el ratón y estrella en las de oro; bloqueadas en gris con anillo de progreso. Mejores medallas en la cabecera del perfil, pestaña «Logros» con colección, progreso y clasificación, paso nuevo en la guía y muro de la hermandad en Progreso.
- Pendiente de comprobar con datos reales: la hora de inscripción de Raid-Helper (por eso no hay logro de «inscribirse a tiempo»).
- Validación: 100 pruebas Node (4 nuevas: niveles y banquillo, rachas y secretos ocultos, primeras victorias y muro público, medallas permanentes y permisos), workerd y build; navegador QA con datos ficticios en memoria a 1440 y 390 px sin desbordamiento ni errores.
- Publicado: `3698632`; backend 38838758414, Pages 38838758190 y validación correctos. Activado en producción el 2026-10-16 02:07 UTC (todos los contadores parten de cero); /api/public conserva 23 personajes y muestra los logros de la hermandad; /api/achievements pide sesión (401); medals.js y profile-view.js idénticos al local.

## 2026-10-16 — 12 logros nuevos (30 en total)

- Elegidos por el propietario. Personales: Fiel (meses con asistencia 3/6/12), Mes perfecto (todas las raids de un mes terminado, mínimo 4; oro), Matajefes (jefes caídos con el jugador presente, según el botín registrado de esa raid; 5/15/40), Superviviente del wipe (noches de intentos sin victoria; 3/10/25), Imprescindible (Dentro en todos los jefes de una noche con plan; 1/5/15) y Deseo cumplido (objeto de tu wishlist recibido según el historial de botín; 1/3/10).
- Secretos nuevos: Primera piedra, Centenario, Todoterreno e Incansable. Hermandad: Aniversario (oro) e Imparables (plata).
- Una «noche de raid» va de 2 h antes a 6 h después del inicio, así que un registro hecho pasada la medianoche cuenta para la raid de esa tarde (también para Testigo de la historia).
- Limitaciones: Progreso solo guarda cambios de estado, no cada victoria repetida, por eso Matajefes usa el botín registrado; Superviviente necesita que los oficiales marquen «En progreso» la misma noche de los intentos.
- Validación: 102 pruebas Node (2 nuevas cubren los 12 logros) y build; navegador QA a 1440 y 390 px.
- Publicado: `85a5127` (backend 38840271637 y Pages correctos; /api/public muestra los 7 logros de la hermandad y medals.js es idéntico al local). La validación de ese commit falló solo por el formato de tests/achievements.test.mjs (Prettier no era idempotente en un bloque); corregido en el commit siguiente, con validación 38840422813 correcta.

## 2026-10-16 — Medallas con estilo de emblema de logro

- A petición del propietario (con capturas de referencia): las medallas pasan a ser emblemas circulares sin cinta. Marco de metal forjado según el nivel (cobre, plata, oro; hierro oscuro con arco de progreso si está bloqueado), bisel interior, centro de pizarra con el icono plateado en relieve, cuatro tachuelas en rombo (la superior más grande) con la gema de la categoría (rubí, amatista, zafiro, esmeralda, violeta, topacio), destello al pasar el ratón y brillo suave en las de oro.
- Tarjetas como la lista de logros de referencia: emblema a la izquierda, título y descripción, pastillas Bronce/Plata/Oro a la derecha y barra de progreso con contador (también «0 / 1» en los logros únicos); cabeceras de sección en dorado con filete.
- Solo CSS y HTML; sin cambios de datos ni de API. Validación: 102 pruebas Node y build; navegador QA a 1440 y 390 px sin desbordamiento.
- Publicado: `ab97ea2`; backend 38915961857, Pages 38915962382 y validación correctos; medals.js, profile-view.js y theme.css servidos idénticos al local.

## 2026-10-18 — Dominio propio darknessofthefallen.com

- Decisión del propietario: la web completa (no solo el escaparate de GitHub Pages) en darknessofthefallen.com, servida por el Worker de Cloudflare; el código sigue en GitHub.
- Cloudflare (plan Free): zona creada con los registros de correo de IONOS revisados (MX mx00/mx01.ionos.es, SPF, _dmarc, autodiscover y las firmas DKIM s1/s2-ionos._domainkey, todos «DNS only»); borrados el sitio por defecto de IONOS (A/AAAA) y _domainconnect. Dominios personalizados darknessofthefallen.com y www conectados al Worker darknessofthefallen-backend; certificados emitidos.
- IONOS: servidores de nombres cambiados a ivy.ns.cloudflare.com y karl.ns.cloudflare.com. Como los servidores de IONOS seguían respondiendo con la IP antigua (217.160.0.123) a los resolutores con caché, se cambió también el A de la zona antigua de IONOS a 188.114.96.5 (Cloudflare) y se desactivó su «Default Site».
- Discord: añadida la redirección https://darknessofthefallen.com/auth/discord/callback (se conserva la antigua).
- Código: APP_ORIGIN, comprobaciones de despliegue, enlace de miembros de GitHub Pages, scripts y documentación con el dominio nuevo. La dirección workers.dev antigua (pasarela) reenvía al backend, que redirige al dominio nuevo; las sesiones anteriores caducan y hay que volver a entrar con Discord una vez.
- Verificado desde 55 ubicaciones (check-host.net): /api/public responde 200 por el dominio nuevo y la dirección antigua devuelve 302; solo un nodo de Madrid conservaba la IP antigua en caché. Despliegue backend 39149539063 con sus comprobaciones (HTTPS, controles de acceso y redirección de Discord) correctas; validación verde tras un ajuste de formato.
- Limitación conocida: en España, durante los partidos de LaLiga las operadoras bloquean IPs compartidas de Cloudflare por orden judicial; afecta al dominio y a workers.dev por igual. El propietario decide de momento no hacer nada (VPN en esos ratos). Alternativas valoradas: proxy propio fuera de Cloudflare, migración a servidor propio o IP dedicada de Cloudflare.

## 2026-10-18 — SEO en el dominio nuevo

- Redirecciones permanentes (301) de la dirección workers.dev antigua y de www hacia https://darknessofthefallen.com, para que Google traslade la reputación al dominio.
- Datos estructurados JSON-LD: en Inicio, la hermandad (Organization: nombre, logo, imagen, Discord, fundación 2026) y la web (WebSite, es-ES); en el resto de páginas públicas, migas de pan (BreadcrumbList). Es un bloque de datos que la CSP no ejecuta; los valores se escapan.
- Títulos (≤ 60 caracteres) y descripciones (≤ 160) con los términos de búsqueda: hermandad/guild española, WoW Forever, Alianza, raids. Se mantienen canónicas, Open Graph, sitemap, robots.txt, páginas privadas en noindex y la copia de GitHub Pages en noindex con canónica al dominio.
- Validación: 109 pruebas Node (nueva: datos estructurados, valores hostiles y longitudes) y prueba de runtime con el 301; despliegue backend 39150904721 y validación correctos. En producción: check-host devuelve 301 desde la dirección antigua y la prueba de resultados enriquecidos de Google detecta 1 elemento válido (Organización).
- Pendiente del propietario: dar de alta darknessofthefallen.com en Google Search Console y enviar el sitemap.
- Google Search Console (2026-10-18): propiedad de dominio `darknessofthefallen.com` verificada por DNS con un registro TXT `google-site-verification` en Cloudflare (no borrarlo: si se quita, se pierde la verificación). Sitemap https://darknessofthefallen.com/sitemap.xml enviado, estado «Correcto» con 7 páginas descubiertas. Indexación de la portada solicitada. No se dio a Google acceso de escritura a Cloudflare (verificación manual).

## 2026-10-19 — Dirección antigua fuera de Google y logo en resultados

- La dirección workers.dev antigua salía segunda al buscar la hermandad. Se pidió en Search Console (propiedad antigua, ya verificada desde el 12-10) la retirada temporal de todas sus URL (≈ 6 meses; cancelable). Las redirecciones 301 hacen que Google la sustituya por el dominio de forma definitiva. La herramienta «Cambio de dirección» no pudo validarse porque Google no consigue obtener la portada de un subdominio de workers.dev; no es necesaria con los 301.
- Logo en los resultados: Google solo muestra iconos cuadrados en múltiplos de 48 px. Añadidos favicon-48/96/144.png y /favicon.ico (16/32/48) a partir del logo de la hermandad, enlazados en la cabecera. Desplegado (backend 39177738895, validación correcta); /favicon.ico responde 200 desde fuera. La portada ya figura como indexada y se ha vuelto a solicitar su rastreo. Google puede tardar días o semanas en cambiar el icono.

## 2026-10-19 — Logro «Matadragones» con el emblema de Onyxia

- Logro nuevo de Progreso (oro, 50 puntos): estar presente en la primera victoria de la hermandad contra Onyxia (acepta Onyxia/Onixya/Onixia). Cuenta desde la activación, como el resto.
- Las medallas admiten un emblema ilustrado local (`/assets/achievements/*.webp`) en lugar del icono dibujado; bloqueado se ve en gris y en oro brilla. Emblema de Onyxia aportado por el propietario (84 px, WebP sin pérdida).
- Validación: 110 pruebas Node (nueva: Matadragones) y build; navegador QA con la medalla conseguida y bloqueada. Desplegado: backend 39236218135, Pages y validación correctos.

- 2026-10-19: Medallas de las tarjetas de logros reducidas (50 px) y emblema de Onyxia ampliado para igualar su tamaño, manteniendo la alineación del texto. Deploy 39241276224.

- 2026-10-20: Pista del logro secreto «Pacto de los Caídos»: tras 5 min de tiempo visible en Inicio, «Darkness» parpadea con «Pact» y aparece una vez por sesión un susurro que invita a llamar al nombre (clics rápidos). Respeta movimiento reducido. Deploy 39417749497.

- 2026-10-23: Enlaces solo para miembros (/perfil, /armeria) sin sesión muestran una página con «Entrar con Discord» en vez del JSON de error; tras entrar vuelves al enlace original (solo rutas del propio sitio). Deploy 39945665305.

- 2026-10-23: Crédito del mapa (/mapa) en un solo bloque de texto junto al botón de pantalla completa; antes se partía alrededor del enlace. Deploy 39956628023.

- 2026-10-27: Search Console: /mapa marcada como Soft 404 (tenía noindex y poco contenido). Ahora es indexable (título, descripción, canonical, migas, sitemap) y tiene una guía de uso. Validación de la corrección iniciada en Search Console. Redirecciones http/www y noindex de /login son intencionados. Deploy 40484013914.

- 2026-10-27: Retirados (archivados) del roster a petición: Chocolove, DaBigBoss, PotrasX, stopin1991, Kazza, Nyght y Nøxik Grimforge (32 → 25). El panel ahora permite archivar también personajes de miembros con cuenta de Discord. Pendiente identificar a «juanjo». Deploy 40486623181.
- 2026-10-27: «juanjo» era darthom: archivado también (roster 25 → 24).
- 2026-10-27: Nøxik Grimforge restaurado al roster (24 → 26 públicos) con el nuevo botón «Restaurar» del panel. Deploy 40569963226.

- 2026-11-02: Nueva raza Cielonato (Skyborne en inglés; antes «Célicos» en castellano). Es neutral: vale para Alianza y Horda, y al elegirla se mantiene la facción escogida. Deploy 41362048170.

- 2026-11-02: Formulario de crear convocatoria reorganizado (Qué y cuándo / Quién va), ayudas «?» en cada campo, hora por defecto 23:00, fin automático +2 h, plazas según roster y resumen en vivo. No se pueden crear convocatorias con inicio pasado (Raid-Helper cierra inscripciones al inicio); mensaje de inscripción cerrada más claro; una convocatoria terminada se puede borrar aunque quede una petición sin respuesta. Borrada de la web la convocatoria de prueba «dfxgdfgdfg» (sigue en Discord). Deploy 41368270332.
- 2026-11-02: Archivados los 13 personajes sin cuenta de Discord (creados a mano): Albein, Colhados, Coroccotta, Dulce Infierno, Gunae, Infusiones, Nauzet, Pipe, Raloti, Supismo/Julian, Turco, Xtian33, Zeríze. Roster: 26 personajes, todos vinculados a Discord.
- 2026-11-02: Vídeos tutoriales en ventana emergente (9, sin sonido y con subtítulos): Miembros (entrar con Discord y crear personaje, armería, wishlist, apuntarse a una raid, logros), Nuevos (unirse a la hermandad) y Oficiales (crear convocatoria, alineación y aviso por Discord, botín y asistencia). Grabados en una demo local con el roster público y datos de ejemplo; las ventanas de Discord son ilustraciones rotuladas. Botones en perfil, Raids, Reclutamiento, login y en cada herramienta de oficiales. public/tutorials.js y public/assets/tutorials/ (MP4 720p + póster). El Worker sirve los vídeos por rangos (206) para que Safari/iPhone pueda reproducirlos. Originales 1080p y grabador en Videos/Proyecto TikTok/tutoriales-web. Deploys 41469989297 y 41470431881.
- 2026-11-02: Ruleta de la hermandad (perfil → «Ruleta», solo miembros): High-Low con oro sobre una ruleta europea 0–36. Cualquier miembro abre mesa con «oro por número»; los demás se apuntan; quien abre (o un oficial) gira. El servidor saca los números; el más bajo paga al más alto (diferencia × oro por número) y los empates arriba/abajo vuelven a girar solo entre empatados. Animación de rueda y bolita para todos los que miran (sondeo cada 4 s), deudas pendientes que el ganador marca «Cobrado», clasificación e historial. Tope por mesa configurable por el GM en la propia sección (por defecto 1.000 de oro de pérdida máxima). Sin avisos a Discord. Migración 015 aditiva; las tablas entran en las copias (databaseVersion 15). Commit d40afbd, deploy 41498214959.
- 2026-11-02: Ruleta simplificada: cada mesa tiene una apuesta en oro (36 a 1.000 por defecto). El número más bajo paga al más alto la apuesta menos su número (mesa de 100, sale un 5 → paga 95); los del medio ni pagan ni cobran y apuntarse es gratis. El 0–36 solo decide quién queda arriba y abajo. Commit f400bfd, deploy 41499872020.
- 2026-11-02: Ruleta según la especificación del propietario: cada mesa tiene un valor máximo M (2 a 1.000 por defecto); la casilla r vale 1 + redondear(r × (M − 1) / 36) (0 → 1, 18 → 51, 36 → M en mesa de 100). Los empatados arriba o abajo vuelven a tirar y su nuevo resultado sustituye al anterior; se compara de nuevo a todos hasta un único más alto y un único más bajo (si todos empatan, todos vuelven a tirar). El más bajo paga al más alto la diferencia (máx. M − 1); los del medio ni pagan ni cobran. Con 3+ jugadores M debe ser ≥ 3. Sala en tiempo real: sondeo cada 2 s, «En la sala ahora» y giros sincronizados para todos (cuenta atrás de 4 s según el reloj del servidor). Los oficiales borran mesas (borrado suave, migración 016; databaseVersion 16). Commits 9e1f3db y 8bd3bae, deploy 41501803417.
- 2026-11-02: Ruleta: cada resultado muestra casilla y valor (22 → 62) y el veredicto nombra las casillas; antes solo salía el valor y parecía un error. Commit 25456ec, deploy 41504482380.
- 2026-11-02: Ruleta, interfaz: tarjeta por jugador (nombre, etiqueta Gana/Paga, resultado vigente grande casilla → oro y tiradas anteriores tachadas en «Antes»), escala de la mesa en línea aparte; filas de deudas/historial «X paga N de oro a Y» con acciones a la derecha (Cobrado, «Ver tirada» con icono, papelera para borrar). Commit be580d6, deploy 41505342976.
- 2026-11-02: Ruleta con volumen vista desde arriba (madera barnizada, casillas hundidas con trastes de latón, cruz y cúpula de latón, luz fija y sombreado que no giran con la rueda, bolita con brillo y sombra que crece en cada bote). Solo degradados SVG, sin librerías. Commit 6759f3b, deploy 41509971541 (repetido tras fallo intermitente de la prueba de copias cifradas).
- 2026-11-02: Vídeo tutorial de la ruleta (1:42, miembros): abrir mesa de 100, jugadores que se apuntan en directo, cuenta atrás compartida, desempate arriba, resultado 95 − 23 = 72, «Cobrado», clasificación, «Ver tirada» y borrar. Grabado en la demo local con tiradas preparadas. Botón «Ver tutorial en vídeo» en la cabecera de la ruleta y en los tutoriales de miembros. Original 1080p en Videos/Proyecto TikTok/tutoriales-web. Commit a683872, deploy 41516073114.
- 2026-11-02: Ruleta: privado de Discord al ganador como prueba (bot de Convocatorias): oro ganado, ambos resultados (casilla → valor), quién le debe y referencia de la mesa. Misma entrega que las convocatorias (reintentos, sin reenvíos dudosos, solo con DISCORD_DM_ENABLED). Estado del aviso visible para ganador y oficiales en la fila de la deuda. Migración 017 aditiva; mesas anteriores marcadas como no avisadas; copias v17 sin reenvío. Commit 91008ce, deploy 41525595148.
- 2026-11-02: Ruleta: privado de Discord también para quien paga (cuánto debe, a quién, ambos resultados y referencia), misma entrega que el del ganador. Cada jugador ve el estado de su aviso en la fila de la deuda; los oficiales, los dos. Migración 018 aditiva; copias v18 sin reenvío. Commit 2599e18, deploy 41526523502.
- 2026-11-02: Ruleta: los privados de Discord esperan a que termine la animación (cuenta atrás + giros + pausas) y 10 s más, mínimo 15 s, para no destripar el resultado. Commit 7e8eef9, deploy 41527570184.
- 2026-11-02: Armería: guías integradas de WoW Forever por clase y especialización (src/guide-catalog.mjs, 250 enlaces): Wowhead (general, subida de nivel, talentos, rotación, BiS, estadísticas, consumibles) e Icy Veins (guía PvE y subida de nivel; la de feral sirve para feral y guardián). Sacados de la navegación de cada web y comprobados (200). Un enlace del Líder en Panel → Guías externas para el mismo hueco, aunque no esté verificado, sustituye al integrado. Sin especialización elegida, la ficha ofrece todas las de la clase. Archon no tiene guías de Forever. Commit 094fa48, deploy 41537181976.
- 2026-11-02: Armería, guías rediseñadas: una tarjeta por web con su color, sello y número de guías, y cada guía como ficha pulsable con icono, nombre y descripción; sin filas «No disponible»; las webs sin guías de Forever (Archon) en una línea al final. Commit 98c0760, deploy 41538449515.
- 2026-11-02: Ruleta con sonido (public/roulette-sound.js, Web Audio sintetizado, sin archivos): rueda que retumba y frena, bola que zumba y hace tic en el borde, botes en los trastes y caída en la casilla, pitidos de cuenta atrás y fanfarria de tragaperras con monedas al resultado; limitador contra saturación. Botón Sonido/Silencio recordado por navegador; se activa con el primer clic en la ruleta. Muestra en Videos/Proyecto TikTok/ruleta-sonido-muestra.mp3. Commit 1dabc61, deploy 41539615287.
- 2026-11-02: Ruleta: «Retirarse» para cualquier jugador sentado, también el anfitrión (la mesa pasa al siguiente; si no queda nadie, se cancela) y «Jugar otra vez · misma mesa» bajo el resultado y en el historial (misma apuesta, todos los jugadores sentados, cada uno puede retirarse; etiqueta «Otra ronda»). Migración 019 (rematch_of), databaseVersion 19. Tarjeta de mesa reorganizada. Commit 1de9542, deploy 41541197712.
- 2026-11-03: Ruleta: chat de la sala junto a las mesas abiertas (mensajes de hasta 300 caracteres, uno por segundo; se ven en el refresco de 2 s). Nombre y clase guardados al escribir; el autor o un oficial lo borra (borrado suave). Migración 020 (roulette_chat), databaseVersion 20. Commit 6aa4fd6, deploy 41544203674.
- 2026-11-03: Ruleta: los mensajes del chat ya no se pueden borrar (ni el autor ni los oficiales). «Otra ronda» sienta a todos, así que no se puede girar hasta que termine la animación de la mesa anterior y pasen 15 s más (lo comprueba el servidor; la mesa muestra «nueva ronda: N s para retirarse» y «Girar en N s»): antes el anfitrión podía girar antes del siguiente refresco y los demás nunca veían la mesa para retirarse. Privados de Discord más cortos: solo lo ganado o perdido, quién paga a quién y el enlace a la ruleta. Commit 7287366, deploy 41546905657.
- 2026-11-05: Wishlist e historial de botín: el nombre de cada objeto que está en el catálogo enlaza a Wowhead Forever (wowhead.com/forever/es/item=ID) con su tooltip en castellano (public/wowhead.js, script de Wowhead cargado una vez). Como se guardan por nombre, se busca el ID en public/catalog/names.json (nombre en castellano → ID, 8471 nombres, sin distinguir mayúsculas, tildes ni espacios), que sync-items regenera con el catálogo; Forever conserva los ID de Classic. Los nombres desconocidos siguen como texto. CSP: wow.zamimg.com (script, estilos, imágenes) y nether.wowhead.com (datos). Commit 8c8ea7e, deploy 41982057153.
- 2026-11-05: Perfil → Personajes: botón «Conectar con Battle.net». Cada miembro autoriza su cuenta (permiso wow.profile) y la web importa sus personajes de WoW Forever desde /profile/user/wow (namespace profile-forever-eu, sin documentar por Blizzard): nombre, apellido, clase, raza, facción y nivel. Un personaje escrito a mano con el mismo nombre, apellido y clase se vincula en vez de duplicarse; los nuevos llevan un rol inicial por clase que el miembro revisa; no se borra nada, los archivados siguen archivados y repetir la importación actualiza el nivel. El estado de la autorización va ligado al miembro y el token de Battle.net se usa una vez y no se guarda. El despliegue instala BLIZZARD_CLIENT_ID/SECRET en el Worker (scripts/configure-battlenet.mjs); sin ellos el botón no aparece. Requiere la URL de retorno https://darknessofthefallen.com/auth/battlenet/callback en la app de develop.battle.net. Equipo y retrato no se importan: los endpoints de personaje de Forever siguen en 404. Commit b5f540f, deploy 42001256340.
- 2026-11-05: Battle.net cada 6 horas: el Durable Object (alarma) consulta con el token de aplicación (client_credentials) el nivel y las profesiones de cada personaje importado, 10 por pasada, el más antiguo primero. El reino oculto sale del id de protected-character al importar (tabla battlenet_characters, migración 021, aditiva y fuera de las copias porque se rehace al importar); se prueba /profile/wow/character/{reino}/{nombre} y la ruta sin reino {nombre}-{apellido}, y solo se acepta si Blizzard devuelve el mismo id importado. Las profesiones sustituyen el texto solo si Blizzard trae alguna. Cada pasada deja en la auditoría character.battlenet_sync qué respondió Blizzard. Commit d04cacf, deploy 42112239298. Primera pasada en producción: 16 personajes, 4 encontrados por la ruta sin reino {nombre}-{apellido} (200) y 12 en 404 (sin conectarse desde el lanzamiento o sin reino); reintentan cada 6 horas. Forever devuelve las profesiones en inglés aunque se pida es_ES: se traducen por id (commit 9956552, deploy 42112846792).
- 2026-11-06: Entrada con Discord: un fallo en /auth/discord/callback ya no muestra JSON sino una página «No hemos podido completar la entrada» con el motivo y «Volver a intentarlo»: cuenta que no está en el servidor (con su nombre), Discord limitando peticiones (429), autorización cancelada, inicio en otro navegador (app de Discord), caducada. Cada intento fallido queda en la auditoría como auth.discord_failed con el motivo y, si Discord lo dio, el id y nombre de la cuenta; nunca tokens. Motivo: Infusiones no podía entrar y no había rastro del porqué. Commit bba4b29, deploy 42128853581.
- 2026-11-06: Auditoría legible: nombre de quién lo hizo y del personaje o miembro afectado, acción en castellano, detalle (importaciones, pasadas de Battle.net, motivo de los fallos de entrada), fallos en rojo, filtros Todo / Fallos / Entradas con Discord / Battle.net y buscador por nombre (/api/audit?kind=&q=). Commits 23d5dbf y 273ef7b.
- 2026-11-06: Asistencia → «Pasar lista»: al elegir la raid sale la alineación (grupos y banquillo; si no hay, los inscritos; si no hay inscritos, el roster con su Main), cada jugador como tarjeta con el color de su clase y cuatro botones (Asistió, Tarde, Ausente, Reserva) que guardan al tocar, contadores y «Todos asistieron». El formulario de un solo registro queda en un desplegable. API GET /api/raids/:id/attendance-sheet (src/attendance-sheet.mjs). Commit 51abe87.
- 2026-11-06: Reclutamiento: prioridad «Cerrada» por especialización y casilla «Cerrar clase» por clase en Configuración; lo cerrado no aparece en Reclutamiento. Una clase cerrada se guarda como su prioridad de clase y al reabrirla recupera los valores de sus especializaciones. Commit df28390.
- 2026-11-06: Roster privado: bajo el nombre de cada alter sale «Alter de <Main> · <jugador>» sin abrir la tarjeta; el roster público sigue sin enlazar personajes. Commit 2ff66fd, deploy 42149106329.
- 2026-11-06: Candidaturas con seguimiento, sin obligar a tener cuenta: cada candidatura tiene un enlace privado /candidatura/<token> (se muestra al enviarla, con botón Copiar) con lo enviado y el estado (Recibida, En contacto, En periodo de prueba, Aceptada, No seleccionada), nunca las notas. Opcionalmente el candidato se identifica con Discord desde el formulario (scope identify, acceso de candidato aparte de las sesiones de miembros y sin más permisos; no hace falta estar en el servidor): se guarda su cuenta e id reales y /candidatura le lista las suyas. Una candidatura abierta (Nuevo/Contactado/Prueba) por id de Discord o por nombre normalizado. Panel → Candidaturas: «Discord verificado / escrito a mano», «Copiar enlace del candidato» y «Avisar por Discord» (privado del bot con estado, enlace y mensaje opcional; solo a un id o a una única coincidencia exacta de nombre en el servidor). Migración 022 (application_tracking en copias; applicant_sessions fuera). Las 22 candidaturas existentes recibieron enlace. Pendiente comprobar en producción la búsqueda de miembros del bot (puede requerir el intent Server Members). Commit 73caba7, deploy 42150812053.
- 2026-11-06: La armería de WoW Forever ya está publicada (worldofwarcraft.blizzard.com/es-es/forever/eu/armory/character/<nombre>-<apellido>). La pasada de Battle.net de cada 6 horas trae además, con el token de aplicación: equipo (/equipment → character_equipment con origin provider/battlenet; los huecos rellenados a mano no se pisan y lo que Blizzard ya no reporta se quita), retrato (/character-media → avatar_url, solo render.worldofwarcraft.com/forever-*) y estadísticas (/statistics → characters.stats con salud, poder y su nombre, atributos, armadura y golpe crítico). Lote de 6 personajes por pasada (hasta 7 peticiones cada uno). Iconos de objetos desde public/catalog por id. La ficha muestra el render de cuerpo entero sobre el fondo de armería de su raza (profile-backgrounds/v2/armory_bg_race_*), enlace «Ver en la armería de Blizzard», avatar en las tarjetas del perfil y estadísticas con emblemas propios (no copiados de Blizzard). Commits a4c8150, a4b301d, c6c4117; deploy 42154001066.
- 2026-11-06: Armería: sin «Origen» en la cabecera del equipo; las ranuras se alinean al borde de su columna (el estilo general de botones las centraba según la longitud del nombre). Commit 2aa04ce, deploy 42154562524.
- 2026-11-06: Armería: al pasar el ratón por un objeto con id sale su tooltip de Wowhead Forever en castellano (la ranura es un enlace a wowhead.com/forever/es/item=ID; el clic abre nuestra ficha del objeto). Commit 4fd1b57, deploy 42154916201.
- 2026-11-06: Armería: el enlace de cada objeto ocupa solo su icono y nombre, así el tooltip de Wowhead sale junto al objeto y no al borde de la columna. Commit 8df6b13, deploy 42155162409.
- 2026-11-06: Mensajes y avisos como casos: estado (Nueva, En curso «Estamos en ello», Resuelta, Descartada), responsable («Me encargo yo» o asignar a alguien del equipo; coger un caso nuevo lo pasa a En curso), prioridad Urgente y chat interno del equipo que también registra cada cambio. Filtros Abiertas / Mías / Nuevas / En curso / Resueltas / Todas con contadores; el remitente nunca ve el chat; las notas solo se ocultan. «Registrar una incidencia» queda en un desplegable. API /api/gm-cases, PATCH /api/gm-messages/:id, POST /api/gm-messages/:id/notes, DELETE /api/gm-notes/:id (src/gm-cases.mjs).
- 2026-11-06: Pasar lista en borrador: los toques y «Todos asistieron» no se guardan hasta «Guardar lista» (barra fija con cambios pendientes); «Deshacer cambios» vuelve a lo guardado y «Vaciar la lista» deja la raid sin marcar archivando sus asistencias en attendance_archive (POST /api/raids/:id/attendance/reset, auditado). Aviso al cambiar de raid con cambios sin guardar. Migración 023: gm_cases, gm_case_notes, attendance_archive (en copias). La Primera Raid tiene 35 asistencias guardadas por un «Todos asistieron» anterior. Commit 2122fc2, deploy 42156533650.
- 2026-11-07: Armería: los objetos de Battle.net usan el icono propio de Forever (media del objeto en static-forever-eu, guardado como forever:<id de archivo>; máximo 30 consultas por refresco y se reutiliza el icono ya conocido del mismo objeto). Forever tiene objetos e iconos propios (p. ej. Escrito enano 279898), así que el catálogo de Classic queda solo de respaldo. Los personajes ya sincronizados lo reciben en su próximo refresco (cada 6 h). Commit d80b8fb, deploy 42329915593.
- 2026-11-07: Armería: los iconos de Forever que faltan se buscan enseguida (como mucho cada 10 minutos) y no en el refresco de 6 h de cada personaje. Los objetos sin icono en Blizzard quedan como forever:0 y usan el catálogo de Classic. Commit 9c88c8a, deploy 42330307727.
- 2026-11-07: Battle.net: el refresco de los personajes vinculados pasa de cada 6 horas a cada hora (SYNC_EVERY_MS). Commit eef6baf, deploy 42330662403.
- 2026-11-07: Armería: si Blizzard no sirve el icono de un objeto en la ruta de Forever (forever-eu, p. ej. 135020 y 134593), la imagen pasa una vez a la misma id en la ruta normal (eu/icons/56). Commit ca50023, deploy 42332714161 (el primer intento falló por la prueba de la ruleta de tests/roulette.test.mjs:151, que depende del número de giros y a veces se queda corta; repetido sin cambios).
- 2026-11-08: Cloudflare avisó del 90 % del límite diario gratuito de filas leídas en Durable Objects (5 M). Causa: la pasada de iconos cada 10 minutos recorría la tabla de equipo una vez por objeto y se repetía sin fin si un icono no llegaba, y cada petición comprobaba si faltaban iconos. Ahora los iconos solo se buscan en el refresco horario, para los personajes refrescados, con una sola lectura de los iconos conocidos. Commit c43b8df, deploy 42517900405 (el primer intento falló por el test intermitente de la ruleta, tests/roulette.test.mjs:151).
- 2026-11-08: Menos filas leídas en Durable Objects: la clasificación de la ruleta (recorría todo el historial en cada consulta, cada 2 s por persona con la sala abierta) se guarda en memoria hasta un cambio en la ruleta o 1 minuto; las visitas (GET/HEAD) solo revisan las alarmas una vez por minuto, las escrituras siempre. Commit f788512, deploy 42522605646.
- 2026-11-11: Filas leídas (90 % del límite otra vez): medición en producción. db.rowsRead suma cursor.rowsRead; el worker apunta en la auditoría (system.usage) las llamadas de más de 2000 filas, el arranque de más de 500, totales cada 10 min o 50 000 filas, y qué tareas tocaban en cada alarma (una vez por 10 min). Hallazgo: cada arranque del Durable Object leía ~2430 filas (repairGMRedirectFailures recorría la auditoría buscando su marca) y arrancaba hasta cada 30 s; ahora mira antes gm_notifications por índice. Además: la ruleta reutiliza el estado de cada persona hasta un cambio o 20 s; la lista de raids solo se recarga con la pestaña visible; arreglado el test intermitente de la ruleta (dos Date.now() para los privados). Las alarmas ahora solo saltan por Battle.net unas veces por hora.
- 2026-11-17: El 16/11 se agotaron las 5 M filas leídas (web caída 17:00-00:30 UTC). Causa: GET /api/achievements (lo pide la portada en cada visita) recalculaba los logros de todos los miembros, ~115 000 filas por visita; ahora recalcula solo los del que mira y los de la hermandad (datos compartidos 10 min, los suyos 5 min; cada miembro recibe sus logros al mirarlos). Además, Battle.net hacía ~38 tandas por hora (una por personaje) con una lectura de toda la tabla de equipo para iconos: ahora cada tanda coge también los que vencen en 15 min y solo lee iconos si falta alguno. Base antes ~90 000 filas/h. Commit 6cba904, deploy 43993712754.
- 2026-11-19: Reclutamiento: la web busca Paladín Sagrado, Chamán Restauración, Guerrero Armas/Furia y Mago Fuego/Escarcha (resto cerrado); editado el anuncio del foro ES 80146 con las plazas (el foro no deja enlaces con la cuenta: la web va como texto). SEO: /reclutamiento lleva en el HTML del servidor las plazas abiertas y 7 preguntas frecuentes con datos FAQPage (public/recruitment-faq.js, compartido con la página); la app ya no sustituye los títulos SEO de las páginas públicas por los cortos; títulos de inicio y reclutamiento con «guild española», Alianza y WoW Forever; IndexNow (clave pública en /f5c3c9a2a6c1e727b47560bf8b98c5fe.txt, se avisa al guardar ajustes; aviso inicial de las 8 páginas hecho) y lastmod en el sitemap desde settings.updatedAt. Pendiente del propietario: alta en Bing Webmaster Tools, Kami-Labs, Guild Order, ForeverCommunity.org y Disboard. Commit 1cb8d35, deploy 44623110283.
- 2026-11-23: Normas de raid del 22/11. Wishlist: los oficiales de loot abren y cierran un plazo por tier desde Panel → Wishlists; cerrado, solo se quitan objetos o se marca «Ya lo tengo», y añadir o cambiar es una petición que un oficial aprueba (se aplica sola) o rechaza con motivo. Historial de cambios de wishlist para loot.manage, con aviso (y push a quien tenga avisos activados, hoy solo oficial y líder) si se toca un hueco donde ya se llevó pieza por wishlist; armas, anillos y abalorios cuentan como un hueco. Asistencia: ausencias justificadas con motivo (tabla attendance_excuses) fuera del porcentaje, porcentaje mensual por miembro (hora de Madrid) y mínimo del 75 % para botín en raids de 20 y 40. Botín: tipo de petición BiS / Mejora mayor / Mejora menor / Offspec. Migración 026 (aditiva; reconstruye push_jobs para los dos tipos nuevos de aviso) y tablas nuevas en las copias. Sin abrir ningún plazo todavía: la wishlist sigue libre hasta que se abra el primero. Commit be31ceb, deploy 45167093623.
- 2026-11-24: Rango PvP desde Battle.net. La API de perfil de Forever responde /pvp-summary con pvp_rank (0 = sin rango, 1-14) y honorable_kills; la sincronización horaria los guarda en characters (migración 027, aditiva; copias antiguas los restauran vacíos) y se ven en la ficha de armería («Rango PvP», «Muertes con honor») y en las tarjetas del roster del panel. Comprobado en producción: la columna llega al roster y se rellena con cada tanda. Commit bcbacae, deploy 45501434541.
- 2026-11-24: Senda del honor. Sección nueva del perfil (#pvp, junto al Camino al 60, solo miembros): escalera de rangos de honor (Sin rango → 14) con los Mains de los miembros, podio «Los más temidos» (3 con más muertes con honor) y clasificación por rango y muertes; aparte, quién no tiene datos de Battle.net. API /api/pvp (community.read). La cabecera del perfil muestra además las muertes con honor y el rango del personaje seleccionado. Rangos como «Rango N»: no se han verificado sus nombres en castellano en Forever. Commit c2463b5, deploy 45505027647.
- 2026-11-25: Nombres de personaje enlazados a su armería. Cualquier cuenta con sesión abre la ficha de otro en solo lectura (antes solo raid_leader y más con armory.read); disponibilidad, notas personales e id de Battle.net quedan para el dueño y armory.read, y revisiones y notas de oficiales para armory.review. Enlaces en Senda del honor, Camino al 60, roster público y del panel, inscripciones y convocatorias de raid, alineaciones, asistencia, botín y wishlists. /api/public y las inscripciones de eventos llevan ahora el id del personaje para el enlace; sin sesión, la armería pide entrar con Discord. Commit bee69ce, deploy 45509922879.
- 2026-11-25: La sincronización con Battle.net apunta en la auditoría (character.battlenet_sync, campo guilds) la hermandad que Blizzard da a cada personaje revisado; no se guarda nada. Con eso se vio que Lyzandred Zcorp está ahora en «STB» y se le quitó de la convocatoria «Lista de Raiders» del 9/12 desde el panel (el bot lo aplicó en Discord; queda en inscripciones canceladas). Otros personajes fuera de la hermandad según Blizzard, no apuntados a esa convocatoria: Kylian (Crusade Force), Rockless (Hacienda Tributaria), Harry (Minguild), Zaebos y Avisena (sin hermandad). Commit 78304a3, deploy 45518864444.
- 2026-11-25: Nada subrayado en la web. Se quitaron todos los subrayados de style.css y theme.css (enlaces, hover, pistas de Wowhead) salvo los tachados; al pasar el ratón ahora cambia a dorado. Las acciones de texto («Verificar»/«Quitar» del Camino al 60, «Cancelar mesa» de la ruleta, «Según grupos» de alineaciones, «Saltar sección» del tour) pasan a ser botones pequeños con borde dorado redondeado. Commit 394d2ed, deploy 45622955919.
- 2026-11-25: Wishlist visual con todas las raids. Catálogo public/catalog/raids.json (scripts/build-raid-loot.mjs): Núcleo de Magma, Onyxia, Guarida Alanegra, Zul'Gurub, Ruinas y Templo de Ahn'Qiraj y Naxxramas, 62 jefes y ~920 objetos; tablas de AtlasLoot Classic, nombres/iconos/hueco de Wowhead Classic en español, contrastado con Wowhead (Nefarian coincide); orientativo para Forever. 54 retratos de jefe en public/assets/bosses (8 jefes de ZG/Naxx sin arte usan la inicial). Interfaz: tarjetas de raid → retratos de jefe → panel con iconos de botín clicables y editor al lado (BiS / Mejora mayor / Mejora menor, prioridad 1-5, notas para oficiales, Ya lo tengo, Quitar). Estados nuevos en servidor; «Me interesa» y «Pasar» siguen aceptados: Me interesa se muestra como Mejora menor y Pasar se oculta, sin tocar datos. Commit 06b51e5, deploy 45626145586.
- 2026-11-25: Pestaña Convocatorias del perfil modernizada (public/my-callups.js). La convocatoria elegida (por defecto la próxima) sale como portada con la ilustración de expedición, etiquetas, fecha y cuenta atrás; debajo, tu estado en tres pasos (inscripción en Raid-Helper, plaza en la alineación web, asistencia) con marca ✓/…/✕ y texto. Composición con barra por roles y leyenda, y fichas de jugador con color e icono de clase por rol o por grupo (tú resaltado). Jefe a jefe como píldoras. El resto de convocatorias, próximas y anteriores, como tarjetas con fecha que llevan a la portada. Commit 7227cef, deploy 45629504937.
- 2026-11-25: Auditoría de la web. Bien: cabeceras de seguridad, cookies, CSRF y límites; las 47 rutas de la API rechazan sin sesión o no exponen nada privado; SEO completo en las 8 páginas públicas; alt, lang y etiquetas correctos. Arreglos: CI fallaba por el formato de public/boss-portraits.js (7a5ffa1; el script lo escribe ya formateado); quitados 214 selectores CSS de 95 clases sin uso (-16 KB); wrangler 4.160.0 y miniflare 5.20261110.0-beta (npm audit: 0 vulnerabilidades); /mapa con h2 oculto para el orden de títulos (c543b89, deploy 45632589987). Sin tocar: guild-logo.png (2,4 MB, maestro de marca no usado por las páginas; la recompresión con sharp alteraba la transparencia), HSTS sin includeSubDomains y el bloqueo de Cloudflare a clientes automáticos genéricos. No medido: velocidad (PageSpeed sin cupo).
- 2026-11-25: Modernización de panel y perfil sin quitar funciones. (1) Panel → Botín abre con el reparto rápido (public/loot-distribute.js): convocatoria, jefe e icono de objeto del catálogo; candidatos sacados de las wishlists ordenados por BiS/Mejora mayor/Mejora menor, prioridad, asistencia del mes y botín recibido; un clic elige ganador y método, tipo de petición, motivo y consejo vienen rellenos; el formulario completo sigue en un desplegable (305b5aa). (2) Panel con menú lateral por áreas (Raid, Botín, Personas, Sistema; tira desplazable en móvil) e «Inicio» de pendientes: candidaturas nuevas, mensajes abiertos, peticiones de wishlist y raids sin pasar lista, más próxima convocatoria y roster por rol; la sección abierta queda en ?tab=. «Miembros» solo aparece si existe su código (sigue sin commitear, de Codex). (3) Asistencia: «Pasar lista» arriba, se abre sola la última raid de 14 días sin registros y, si no hay nada guardado y la lista sale de alineación o inscritos, todos empiezan como presentes (banquillo como Reserva) en borrador hasta «Guardar lista». (4) Perfil: nueva sección «Inicio» (próxima raid y tu estado, wishlist, asistencia del mes, medallas, pendientes y accesos), cabecera compacta fuera de Inicio, pestañas en grupos y barra inferior en móvil (Inicio, Armería, Wishlist, Convocatorias, Más). La animación de entrada ya no deja translate en <main> (rompía position: fixed) (656a76d). (5) Buscador Ctrl+K/⌘K//: personajes, secciones y páginas; vacíos, tablas, filtros (se aplican al cambiar) y fechas renovados; textos «loot» → «botín» en el panel (735809d, deploy 45636549233).
- 2026-11-25: Inicio del perfil: los accesos rápidos pasan a tres bloques (Tu personaje, Raid, Comunidad) con icono en placa, nombre y una línea de para qué sirve cada sección; sin cortes de texto. Commit 2565362, deploy 45642936381.
- 2026-11-25: Candidaturas separadas en «Pendientes» (Nuevo, Contactado, Prueba; las nuevas arriba, marcadas «Nuevo · sin tratar») y «Archivadas» (Aceptado, Rechazado); al guardar una revisión la tarjeta cambia de lista y se avisa. Cada estado con su color. Inicio del panel: «candidaturas sin tratar» con cuántas están en curso y la lista de cada pendiente (clase, rol, fecha, estado). Sin cambios en el servidor ni en los datos. Commit 99bfe9d, deploy 45645054483.
- 2026-11-27: Progreso: las raids de WoW Forever que faltaban, con su nombre oficial en castellano (Blizzard, artículo 24303009): «Cavernas del Túmulo» (Normal · 10 jugadores, 8 jefes) y «Cima Hyjal» (Normal · 20 jugadores, 13 jefes), abren el 9 de diciembre. Jefes en inglés: no hay nombres oficiales en castellano; lista y orden de Warcraft Tavern y Warcraft Wiki (Cima Hyjal: Method y ExpCarry usan otro orden, el del desafío Legacy, con El Rey Salvaje al final). Creadas desde el panel. Nuevo «Editar raid» en Panel → Progreso (PATCH /api/progress/:id, src/progress-edit.mjs): renombrar raid y jefes, reordenar, añadir y quitar los no intentados sin perder progreso (commit bcf161e, deploy 46012345777).
- 2026-11-27: «Guarida de Onixya» renombrada a «Guarida de Onyxia» con «Editar raid» desde el panel; el jefe conserva su id y estado, y la ilustración y el logro de Onyxia la siguen reconociendo.
- 2026-11-27: Página /progreso rediseñada (public/guild-showcase.js): resumen de jefes derrotados, bandas completadas y progreso total; cada banda es una portada con su ilustración, etiquetas de dificultad y tamaño, estado (Sin empezar, En progreso, Completada), siguiente jefe y anillo de progreso; jefes numerados, los derrotados en dorado con fecha de primera victoria. Ilustraciones: capturas oficiales del artículo de Blizzard 24303009 para Cavernas del Túmulo y Cima Hyjal (public/assets/art/raid-*.webp); Wowhead Forever no tiene página de zona ni imágenes de estas bandas. Onyxia mantiene su ilustración. Commit d8f4eab, deploy 46013717946.
- 2026-11-27: Roster público rediseñado (public/roster-board.js): total y cuatro tarjetas de rol con su proporción (filtran al pulsarlas), barra de clases y chips de clase con su número (filtran), buscador y personajes como tarjetas del color de su clase agrupadas por rol, con enlace a su armería. Solo datos públicos (nombre, clase, rol). Fuera la tabla antigua y su CSS. Comprobado en producción con 171 personajes. Commit b6a9823, deploy 46015242963.
- 2026-11-27: Reclutamiento: se buscan tanques y ya no magos (Panel → Configuración). Prioridad alta para Guerrero protección, Paladín protección y Druida guardián (Druida reabierto solo para guardián; equilibrio, feral y restauración siguen cerradas). Mago cerrado como clase y sus tres ramas en cerrada. Clases buscadas: Guerrero, Paladín, Chamán y Druida. Roles buscados: Tanque, Sanador y DPS melee (sin DPS a distancia, que se quedaba sin clase abierta). En Reclutamiento salen 7 especializaciones, las tres de tanque primero.
- 2026-11-28: Reclutamiento: solo tanques y sanadores, sin Sacerdote (Panel → Configuración). Cerrados Guerrero armas y furia; abierto Druida restauración en alta; Sacerdote sigue cerrado. Roles buscados: Tanque y Sanador. En Reclutamiento salen 6 especializaciones: Druida guardián, Guerrero protección, Paladín protección, Chamán restauración, Druida restauración y Paladín sagrado.
- 2026-11-28: Textos públicos al día con las Normas de raid del 22/11 (public-layout.js, public-views.js, recruitment-faq.js). Calendario: martes lo pendiente, miércoles raid de 20, jueves raid de 40 y después grupos de 10; 22:45 en el grupo; día extra a votar entre lunes o viernes. Loot: Soft Reserve en las de 10 (2 reservas, −1 si ya te llevaste algo) y Loot Council en 20 y 40 (RCLootCouncil, consejo de tres oficiales de loot, wishlist previa), requisitos para recibir botín y orden de prioridad. Quitado todo lo de «criterios que definiremos juntos» y «dos rosters potenciales». FAQ de reclutamiento: puntualidad, consumibles y addons obligatorios. Commit 25b37ab, deploy 46166210991.
- 2026-11-28: Panel → Inicio: la tarjeta del roster cuenta solo los mains de raiders y oficiales (fuera visitantes y miembros sociales), con el título «Roster de raid · mains de raiders y oficiales». Queda en 3/5 tanques, 11/12 sanadores y 29/23 DPS (antes 3, 19 y 37). Commit 76dfb0b.
- 2026-12-04: Panel → Raid → «Simulador de rosters», solo para el GM (permiso planner.manage, rango leader). A la izquierda los mains de los miembros (sin alters ni visitantes) con buscador y filtros de rol y clase; a la derecha dos rosters de 20 con el nombre editable, recuento de tanques, sanadores, melee y distancia, clases y bufos de raid. Se rellenan arrastrando o con +1/+2, ⇄ (pasar al otro) y ✕. La misma persona puede estar en los dos rosters y su tarjeta lo avisa. Es un borrador que se guarda solo (migración 030, tabla roster_plans de una fila): no manda mensajes ni crea convocatorias. No entra en las copias de seguridad. Commits 4f1135b y 0584ecb, deploy 47333353939.
- 2026-12-04: Reclutamiento: además de tanques y sanadores, 1 mago y 1 druida Equilibrio (Panel → Configuración). Mago abierto con Arcano, Fuego y Escarcha en alta; Druida Equilibrio en alta; clases buscadas Guerrero, Paladín, Chamán, Mago y Druida; roles Tanque, Sanador y DPS distancia. Hilos del foro 81117 (título y plazas) y 80146 (lista y nota del 04/12) actualizados.
- 2026-12-05: Simulador de rosters rediseñado para que se lea de un vistazo. Jugadores y rosters agrupados por rol (Tanques, Sanadores, Melee, Distancia); cada roster con barra de llenado, recuento por rol en bloques de color, todas las clases (las que faltan en gris) y solo los bufos de raid que faltan. En la lista de jugadores, botones R1/R2 que añaden o quitan; en los rosters, ⇄ y ✕ al pasar el ratón (siempre visibles en móvil). Los dos rosters lado a lado en escritorio. Clases CSS rp-*. Commit 708d01d, deploy 47496313517.
- 2026-12-07: El GM cambia el rol y la rama de cualquier personaje (permiso character.role, rango leader; PATCH /api/roster/:id/role, valida que la rama sea de la clase y deja registro «Cambió el rol de un personaje» en Auditoría). Ventana con las ramas de la clase (al elegir una se pone su rol) y el rol; se abre con el lápiz ✎ de las tarjetas del Simulador de rosters y con «Cambiar rol» en la ficha desplegable de Panel → Roster. El jugador puede volver a cambiarlo desde su perfil. Tanki (Paladín, de Markus) pasado a Protección / Tanque. Commit d30fd01, deploy 47791822836.
- 2026-12-07: Simulador de rosters con banquillo: cada roster guarda hasta 10 suplentes debajo de sus 20 titulares (campo bench en roster_plans; los planes antiguos cargan con el banquillo vacío). Una persona está una sola vez por roster, titular o suplente, pero puede ser titular en uno y suplente en el otro. Se arrastra al banquillo o se usan ⤓ (bajar) y ⤒ (subir); en la lista de jugadores R1/R2 pasa a B1/B2 en ámbar si está en ese banquillo. Los recuentos y bufos son solo de titulares. Commit 1cb4853, deploy 47804005576.
- 2026-12-08: Roster solo con la «Lista de Raiders»: el roster público y Panel → Roster muestran a quien respondió a esa convocatoria (salvo «Ausente»), una tarjeta por jugador con su main y los alters plegados (src/raider-list.mjs; si no existe la convocatoria, salen todos). En el panel, «Jugadores: Todos» y «Tipo: Todos sueltos» siguen enseñándolo todo. Limpieza diaria de quien sale del Discord (src/discord-departures.mjs, paso «departures» de la alarma): el bot lee la lista de miembros y a las cuentas que ya no están les archiva los personajes (recuperables), las baja a visitante, cierra sus sesiones y cancela sus inscripciones abiertas como «system»; si Discord falla, hay menos de 10 miembros o se irían demasiados a la vez, no toca a nadie. Primera pasada: 114 miembros en Discord, 10 cuentas archivadas (EduIglesiias, también fuera de la Lista de Raiders). Roster público: 44 jugadores. Commit baa7a3b, deploy 48117711959.
- 2026-12-08: Simulador de rosters con acceso dado por el GM: en el propio simulador, «Quién más puede abrirlo» (solo el GM lo ve) deja entrar a miembros concretos, que ven y editan el mismo plan; cambiar roles sigue siendo solo del GM. La lista se guarda con el plan (roster_plans.data.access), /api/me les da planner.manage y queda en Auditoría («Cambió quién abre el simulador de rosters»). Primer acceso: Eternal (cuenta Colhados). Commit f92459f, deploy 48150248728.
- 2026-12-13: Wishlist con las raids de WoW Forever en vez de las de Classic: Guarida de Onyxia (40, 26 objetos), Cima Hyjal (20, sus 13 jefes) y Cavernas del Túmulo (10, los 5 jefes abiertos; los 3 tras la puerta de los Vigías aún no tienen botín publicado), más los bichos de cada raid. Botín por jefe de las tablas de la fase 1 de Method, contrastadas con las guías de Wowhead Forever (coinciden; se añade un objeto de bichos que solo da Wowhead). Los objetos que Forever recupera de Classic van en español y los nuevos en inglés (Wowhead aún no tiene nombre en español), igual que los jefes. Orden de Progreso. Script scripts/build-forever-raids.mjs → public/catalog/raids.json; el de Classic escribe ahora raids-classic.json. Los objetos nuevos también enlazan a Wowhead (public/wowhead.js). Nadie tenía objetos de Classic en la wishlist. Ojo: Blizzard cambia el botín de las raids el 14 de diciembre; volver a ejecutar el script. Commit 9921bda, deploy 49143081288.
- 2026-12-13: Panel → Roster → «Añadir o editar personajes del roster» → «Añadir desde el armory» (permiso roster.manage, POST /api/roster/armory): ID de Discord + enlace del armory de Forever (o nombre-apellido). La web lee el personaje en la API de Blizzard con su propio token (la ficha trae character_class y race) y lo guarda en esa cuenta de Discord; si la persona nunca ha entrado, crea la cuenta como visitante y será suya al entrar con Discord. Queda vinculado como los de Battle.net y entra en la actualización de cada hora (equipo, profesiones, retrato). Rechaza duplicados; queda en Auditoría («Añadió un personaje desde el armory»). Primer uso: Maka Forever (Mäkä, sacerdote Sombras, nivel 60), apuntada como Sacerdote/Sombras en la Lista de Raiders del 16/12 con la API de inscripción para oficiales (el panel no tiene botón para apuntar a alguien que no está inscrito). Commits 554e65b y ae2ff01, deploys 49159910288 y 49160231195.
- 2026-12-13: Simulador de rosters → «📣 Crear convocatoria» (raid leaders, oficiales y Líder con acceso al simulador; POST /api/roster-planner/callup, src/planner-callup.mjs): nombre, día y horas (por defecto el próximo martes/miércoles/jueves 23:00–01:00, hora de Madrid) y el bot publica la convocatoria normal en el canal de raids (categoría Oficial, capacidad 20, límites de tanques y sanadores según el roster). En cuanto existe el mensaje, el paso «planner-callups» de la alarma apunta a los titulares con la clase y la rama de su main (la de la plantilla; si no casa, la primera de su rol) y al banquillo como «Suplente», enlaza sus personajes y deja un privado para 30 minutos antes en la cola raid_reminders (kind 'planner'; los de «no estás apuntado» son 'signup' y solo esos salen en su lista). El privado se salta si ya no está en la convocatoria o se marcó Ausente; a los suplentes les dice que van de suplente. Si el mensaje no llega a Discord en 30 min, se da por fallida. Migración 031 (planner_callups y raid_reminders.kind). Commit 964742e, deploy 49163783585.
- 2026-12-13: Simulador de rosters con pestañas «Simulador» y «Guardados»: «💾 Guardar» bajo cada roster guarda una copia con nombre (titulares y banquillo; hasta 30) que luego se carga en R1 o R2 o se archiva (se oculta, no se borra). Se guardan con el plan (roster_plans.data.saved) y sobreviven a los cambios del plan y del acceso; quedan en Auditoría. Commit 44410d3, deploy 49164341176.
- 2026-12-13: Simulador de rosters: también salen los visitantes que están en la Lista de Raiders (quien un oficial añadió desde el armory y aún no ha entrado en la web, que sigue de visitante hasta entrar con Discord). Así aparece Maka (Sacerdote Sombras). Commit 6b73d40, deploy 49164695471.
- 2026-12-14: Simulador de rosters: nueva pestaña «Raid de 40» con un tercer roster de 40 y banquillo de 10, con las mismas funciones que los de 20 (arrastrar, botón 40 en las tarjetas, recuentos, clases y bufos, 💾 Guardar, 📣 Crear convocatoria de 40 plazas y Vaciar). Va en el mismo plan (roster_plans) como roster 3; una página abierta antes del cambio que guarde solo los dos de 20 no lo borra. Los guardados llevan su tamaño y solo se cargan en un roster del mismo tamaño. Commit 6a7e835, deploy 49369474197.
- 2026-12-14: Wishlist: botín de Forever regenerado tras la actualización de Wowhead del 14 dic (scripts/build-forever-raids.mjs, Method + Wowhead). Cima Hyjal gana 16 objetos: The Wild King 6→12, Council of Thorns 7→12, Elder Minderel 15→17, Sylvestris 18→19, Anara 17→18 y Nythus 8→9; Onyxia y Cavernas del Túmulo sin cambios; no se quitó ninguno. Commit 89e54cc, deploy 49375607212.
- 2026-12-14: Wishlist y reparto de botín: retrato de los 18 jefes de Forever (13 de Cima Hyjal y 5 de Cavernas del Túmulo; Council of Thorns con Lady Starsong). Sale del modelo 3D de cada NPC en Wowhead Forever (webthumbs de zamimg), recortado a cabeza y hombros en public/assets/bosses/<npc>.webp; Bandalar, Kathris y Gharalis llevan un encuadre fijo. Los ID de NPC y de modelo están en foreverModels de scripts/build-forever-raids.mjs, que los regenera con --portraits (o en cada ejecución completa). Commit eafa68d, deploy 49377978743.
- 2026-12-14: Guías de raid en /guias, solo para raiders y más (permiso guides.read; también oficiales de loot y de reclutamiento); el enlace «Guías» sale en el menú a quien puede verlas. Formato copiado de imperivm.es (no su texto): resumen «En 30 segundos» por rol con filtro «Voy de», mapa SVG paso a paso con reproducción, ficha por habilidad con qué hace cada rol y «Copiar para #raids», «Antes del pull» y fuentes. 14 guías basadas en Method (Onyxia; Cima Hyjal: Bandalar, Time-Lost Battalion, Old Gloomlurker, Kathris, Ancient of Decay, Sylvestris, Gharalis, Anara; Cavernas del Túmulo: los 5), cada una con audio de 24-49 s con la voz clonada del líder (ElevenLabs, aviso de IA en la guía). Elder Minderel, Council of Thorns, The Wild King, Tracker Stillwind y Nythus salen como «Guía en preparación» (Method no las tiene). El repositorio es público, así que ni el texto ni el audio están en él: viven solo en la base de datos (tabla raid_guides, migración 032, audio en base64) y el líder los sube con «Subir guías» en /guias (permiso guides.manage, PUT /api/raid-guides/:id, validación estricta, Auditoría). El original está en «Documentos/Guias Darkness (privado)» (guias.mjs, audio/ y crear-archivo.mjs, que valida y genera los .json de subida). No entra en las copias de seguridad. Sin sesión, la API y el audio dan 401. Wishlist: buscador de objetos por nombre o tipo (anillo, capa, espada…) que abre el jefe con el objeto listo para marcar. Commit 25707a1, deploy 49394185891; guías subidas y comprobadas en producción.
- 2026-12-15: Guías de raid rediseñadas (public/guides-view.js y bloque .gd-* de theme.css). Índice con portada sobre el arte de Cima Hyjal y una tarjeta alta por jefe con su modelo, número, resumen y si tiene audio; los que no tienen guía salen apagados con candado. Cada guía abre con una portada a todo lo ancho: arte de su banda, el jefe de cuerpo entero, título grande, datos clave y «Escúchala». Barra fija «Voy de» (rol con icono) con «Escuchar» y una línea de progreso del audio. Mapa sobre un suelo de piedra dibujado en el SVG, fichas con icono de rol, el rol elegido resaltado y los demás atenuados, fases como barras de progreso al reproducir, «Qué hacer · rol», escala y leyenda. Habilidades con icono y color por tipo; «Antes del pull» numerado. Títulos en Cinzel (licencia OFL, alojada en public/fonts). Modelos de cuerpo entero de Wowhead en public/assets/bosses/full/<npc>.webp (los 18 de Forever y Onyxia), generados por scripts/build-forever-raids.mjs junto a los retratos; lista en public/boss-bodies.js. Sin cambios en el servidor ni en las guías guardadas. Commit 657b6ef, deploy 49431469351.
- 2026-12-15: Guías, segunda vuelta. Portada del índice centrada (las reglas globales de <header> ya no afectan a las guías) con un carrusel de los 19 jefes en 3D que gira solo, con flechas, el del centro iluminado y su nombre debajo (los que no tienen guía, en gris). Tarjetas con foco de luz oscuro del color de su banda en vez del cielo rosa. Audio guiado: cada guía guarda su «narración» (cuándo empieza cada frase del audio y qué paso del mapa explica; campo narration, validado en src/raid-guides.mjs); «Escúchala» baja al mapa, cambia de paso al ritmo de la voz, enseña la frase como subtítulo con su barra de progreso y, si eliges otra fase mientras suena, salta el audio ahí. Los tiempos los calcula crear-archivo.mjs de la carpeta privada (reparto por longitud del texto ajustado a las pausas reales del mp3 con ffmpeg; qué paso explica cada bloque está en voiceSteps). Las 14 guías se volvieron a subir con su narración. Commit a5aee27, deploy 49435162050.
- 2026-12-15: Primeras victorias de Forever en Progreso y sus logros. Fuente: armería de Forever, logros de banda de los 39 personajes que fueron a esas raids (Raider.IO pide verificación anti-bots; la página de hermandad no da progreso; no hay botín registrado). Onyxia: «Conquistador de la guarida» a las 23:02 UTC del 14/12, en todos los asistentes de la «Raid de 40» con el perfil actualizado después. Cima Hyjal: Bandalar y Ancient of Decay (Anciano de la Descomposición), en los dos grupos de 20 del 13/12 («Raid 20 Infusiones» y «Raid de 20 Tryt»); hora aproximada (inicio de la raid), la armería no la da. Ningún otro jefe de Hyjal. Código: el jefe guarda en qué raids cayó (killRaidIds, PUT /api/progress/:id/bosses/:bossId/raids, permiso progress.manage, Auditoría), y los logros de primera victoria van solo a quien asistió a esas raids; sin ese dato se sigue usando la noche. Hacía falta porque la noche del 14/12 la LBRS y la UBRS se solapan con la muerte de Onyxia y los dos grupos de 20 empezaron a la vez. Logros: Matadragones y Conquistador para los 33 asistentes de la Raid de 40 más Maka (Reserva; el banquillo cuenta), no para Atthan, Calvus ni Sychros (ausentes); Testigo de la historia para los dos grupos de 20 (Loki en reserva) y en plata para quien estuvo en las tres muertes. Cada miembro recibe los suyos al abrir sus logros. Imparables pasa a contar noches de raid y no raids (dos grupos la misma noche son una noche); se concedió por error a la hermandad antes de la corrección y sigue guardado. Sin interfaz aún para elegir las raids al marcar un jefe en el panel. Commits 30db56c y f207eb1, deploys 49435327209 y 49435763407.
- 2026-12-15: Panel rediseñado tras una mini auditoría. Convocatorias: ya no salen todas mezcladas en una rejilla de la más vieja a la más nueva; «Próximas» separa las raids de la hermandad (oficiales y extraordinarias) de los grupos voluntarios, «Historial» es una lista compacta de la más nueva a la más vieja (12 y «Ver más»), chips por tipo con su número, el resto de filtros plegado en «Más filtros», tarjetas con bloque de fecha, color por tipo y barra de apuntados, y «+ Nueva convocatoria» abre el formulario. Portada del panel: solo lo pendiente sale en tarjetas grandes, lo que está al día va en una línea, accesos rápidos a convocatorias, pasar lista, botín, roster y candidaturas; «raids sin pasar lista» cuenta solo las oficiales/extraordinarias y las creadas a mano (antes salían 34 por los grupos voluntarios). Cabecera del panel compacta. Commit 611bdd1, deploy 49436546973. Además, el audio de las guías acepta rangos de bytes (206/416) para que elegir una fase mientras suena salte ahí de verdad: commit 86e01f0, deploy 49439252978. Vídeo con la voz clonada de los cambios en C:\Users\mrbor\Videos\Proyecto TikTok\cambios-web-15dic\.
- 2026-12-15: Wishlist / BiS con vista «Mi lista por ranura» (lo pidió Aka en Discord): junto a «Por jefe», enseña todo lo marcado del personaje agrupado por hueco de equipo en el orden del muñeco (cabeza, cuello… armas, a distancia y «Fichas, libros y otros»), con un resumen de marcados, conseguidos y por conseguir y X/Y por hueco. Dentro de cada hueco, primero lo que falta, BiS antes que mejoras y por prioridad; lo conseguido va al final y atenuado. Cada fila tiene el check «Conseguido» (el mismo campo obtained del editor) y «Ver», que abre el objeto en su jefe. Las fichas de tier no traen hueco en las tablas de botín y se colocan por su icono (yelmo, hombreras, pechera, botas); las armas arrojadizas van a distancia. Solo public/wishlist-ui.js y theme.css. Commit f9e4cc4, deploy 49593469481.
- 2026-12-15: Guías con recorrido en 3D narrado (piloto: Bandalar). Una guía puede traer un campo «walk» que public/guide-walk.js pinta con three.js 0.187 (MIT; solo las piezas usadas, empaquetadas por scripts/build-three.mjs en public/vendor/three-lite.js): la sala del jefe, la raid en fichas de rol, la imagen del jefe y la cámara y las animaciones (conos, círculos, raíces, marcas con cuenta atrás, rayos, caminos) siguiendo el reloj del audio. Subtítulos, «Paso N de M», barra para saltar, botones por paso y pantalla completa; «Voy de» resalta el rol. Sin WebGL se abre el mapa 2D, que sigue debajo. El servidor valida el walk campo a campo (validateWalk en src/raid-guides.mjs). El guion, la coreografía y la voz están solo en la carpeta privada (recorridos/*.mjs) y entran en la web con «Subir guías». Commit 358285d. El despliegue falló tres veces: Cloudflare dio el error 10013 al activar la versión y después los pasos `wrangler secret bulk` se negaban mientras la versión subida no estaba activa. Con el visto bueno del propietario, los pasos del token de copias y de la clave de notificaciones pasan a continue-on-error, como los demás pasos de secretos (todos siguen instalados). Deploy 49618577517.
- 2026-12-15: Recorrido 3D en la sala real del jefe (primero, el Batallón perdido en el tiempo). La sala (terreno, edificios y objetos sacados del cliente del juego con wow.export y compactados por un script de la carpeta privada) no va en la guía, sino en su propia tabla, raid_rooms (migración 033). La sube el líder con «Subir guías» (PUT /api/raid-guides/<id>/room, comprobada por validateRoom) y solo la leen los raiders (GET …/room). La guía indica si tiene sala; si la tiene, guide-walk.js la dibuja y pone a la raid sobre el terreno, y si no, sigue la arena dibujada. El walk admite varios jefes con nombre (name), render (npc) o forma (shape), y adds con forma de soldado. Bandalar se queda con su arena. Commit 171110b, deploy 49634041586.
- 2026-12-16: Recorridos 3D: el 3D volvía a fallar en las guías con adds de treant (Bandalar incluida) desde el deploy 49634041586, porque el material de la corteza se quedó dentro de la arena dibujada. Corregido en el commit fd8d3e2, deploy 49689133145. Old Gloomlurker y Kathris ya tienen su recorrido en la sala real, subidos y comprobados en producción. La sala de Kathris es la sala «ritual» de un edificio grande de la raid (WMO 19600, que ocupa varias casillas); el script de salas de la carpeta privada lo admite con INDOOR (el suelo sale del propio edificio) y CEIL (quita la bóveda que tapaba la cámara). Al crecer el archivo de subida, Kathris pasó a guias-darkness-2.json.
- 2026-12-16: Los oficiales abren el simulador de rosters por su rango (nuevo permiso planner.use, de oficial hacia arriba) para hacer las alineaciones y mandarlas como convocatoria. La asistencia y las convocatorias ya eran suyas por rango (attendance.manage). La lista de acceso del Líder sigue sirviendo para dárselo a alguien más y ya no ofrece a los oficiales; planner.manage queda solo para cambiar esa lista. Commit a0452f0, deploy 49802803125.
- 2026-12-16: Los oficiales de botín (loot_officer) y de reclutamiento (recruitment_officer) también ven la asistencia de todos y pasan lista (attendance.manage), y hacen alineaciones en el simulador de rosters y las mandan como convocatoria (planner.use). Antes solo veían su propia asistencia. Lo pidió el líder para Adrios (reclutamiento) e Infusiones (botín). Commit cf6b748, deploy 49903491891.
- 2026-12-17: Wishlist: botín de Forever regenerado (scripts/build-forever-raids.mjs, Method del 14/12 + Wowhead), 51 objetos nuevos. Cima Hyjal +30: Elder Minderel 17→19, Council of Thorns 12→20, The Wild King 12→20, Anara 18→19, Tracker Stillwind 12→13, Nythus 9→14, bichos 6→7. Dreamless Sky Epaulets pasa de Gharalis a Nythus, como en Method; 4 wishlists (Zalgo, Adrios, Kalavin y Calvus) la tenían apuntada en Gharalis y siguen así. Cavernas del Túmulo +21: Del'lynar Songwood (3), Ravus y Darlissa (11), Sonya Darkhallow (7), Umbrinoth (3) y Ancient Verdict en los bichos; ya son 10 entradas. Ninguno quitado. Commits 99d3ebb y 2dd6f63 (el primer deploy, 50136108326, falló porque la prueba del catálogo contaba 6 entradas en el Túmulo), deploy 50136363422.
- 2026-12-17: Wishlist: los 4 deseos de Dreamless Sky Epaulets (Zalgo, Adrios, Kalavin y Calvus) pasan de Gharalis the Abyssal a Nythus the Dreambound, con el visto bueno del GM. Migración 034_wishlist_boss_moves.sql: solo ese objeto con ese jefe; cada cambio queda en la auditoría como wishlist.boss_moved (actor system). Commits del cambio y de las pruebas (ya son 34 migraciones). El primer deploy, 50149373771, falló por esas dos pruebas; el bueno es 50149628310. Comprobado en producción.
- 2026-12-17: Wishlist: 18 objetos de los cuatro últimos jefes de Cavernas del Túmulo que ya caen (noticia 384265 de Wowhead, 16/12) pero sin jefe publicado en Method ni Wowhead. Van en la entrada «Últimos jefes (jefe por confirmar)» (lista unplaced de scripts/build-forever-raids.mjs), que se salta los que ya tengan jefe. Entre ellos están Buriza-Do Kyanon (la ballesta que pidió Mishuko) y Edge of Obsession (daga, por la consulta de Zeríze). Cuando se sepa el jefe: quitar el id de unplaced, regenerar y mover los deseos guardados con una migración como la 034. Deploy 50159435965.
- 2026-12-18: Retratos de Del'lynar Songwood (259911), Ravus (259905, también para «Ravus and Darlissa») y Sonya Darkhallow (259912), sacados del render de Wowhead Forever (display 142070, 105317 y 142071) con scripts/build-forever-raids.mjs; añadidos a boss-portraits.js y boss-bodies.js. Los usan las guías nuevas del Túmulo. Deploy 50200206946.

## Wishlists de los raiders y RCLootCouncil — 18 de diciembre de 2026

- Panel → Wishlists rediseñado (`public/wishlist-board.js`): vista por raider (tarjeta con
  tira de iconos de lo pendiente; abierta ocupa toda la fila con los jefes en columnas) y por
  objeto (quién lo quiere, BiS primero). Iconos del catálogo con el borde de su calidad.
- Permiso nuevo `wishlists.read` (raid_leader+), también para `loot_officer` y
  `recruitment_officer` (Infusiones, Adrios, Colhados): solo lectura.
- Aviso de raiders sin wishlist y botón para mandarles un privado del bot con el enlace
  (`/api/wishlist-reminders`, auditado como `wishlist.reminded`). El líder pidió no usarlo aún.
- Repartir botín → «Subir el historial del RCLootCouncil»: se pega el CSV del historial
  (`/api/loot/rc-import`, loot.manage). Sin duplicados por id del RC; desencantar/banco no
  se suben; marca como conseguido en la wishlist. El reparto manual también lo marca.
- Primera carga hecha con el historial del líder: 18 entregas, 13 wishlists marcadas.
- Commits 65ee9e8, 6a92de2, cf75427, e478536; despliegues backend correctos.

## Botín de la wishlist actualizado — 19 de diciembre de 2026

- Catálogo regenerado (`scripts/build-forever-raids.mjs`): 19 objetos nuevos (17 de Umbrinoth,
  2 de Nythus the Dreambound). Umbrinoth aún sin retrato (sin NPC publicado).
- 15 objetos de «Últimos jefes (jefe por confirmar)» pasan a Del'lynar, Ravus y Darlissa,
  Sonya y Umbrinoth; la migración 036 movió las wishlists guardadas (auditado como
  `wishlist.boss_moved`). Quedan 3 objetos por confirmar, entre ellos Buriza-Do Kyanon.
- Ojo: una migración nueva va en `src/db.mjs`, `src/cloudflare-worker.mjs` **y** en la lista
  de `durableDatabase` (`src/cloudflare-database.mjs`).
- Commits 93fe0f7 y f3c22f6; comprobado en la web.

## Guías 3D: jefes con su modelo animado — 20 de diciembre de 2026

- Prueba con Ancient of Decay: modelo `creature/ancientofwar` (piel diseased) exportado con
  wow.export en **glTF con «Export animations»** (en GLB no exporta animaciones) y empaquetado
  con `modelos/empaquetar-modelo.mjs` de la carpeta privada (8 animaciones, 447 KB).
- Migración 037 `raid_models`; `PUT/GET /api/raid-guides/<id>/model/<nombre>`; «Subir guías»
  acepta elementos `{ id, models }` sin guía. La CSP permite `blob:` (texturas del modelo).
- En el recorrido el modelo camina al moverse, golpea al tanque, lanza en conos/explosiones y
  mira hacia donde va. Pendiente: canalizar Putrefaction (8 s) y modelos de adds.
- Commit df06a5e; desplegado y comprobado en la web.
- Todos los jefes con modelo propio (18 modelos, 300–950 KB): exportados por número de
  archivo en la pestaña Models de wow.export, empaquetados con meshopt (la CSP admite
  `'wasm-unsafe-eval'` para el decodificador). Lista guía → modelo y altura en
  `modelos/jefes.json`; subidos con `subir-jefes-1..3.json`.
- En combates de varios jefes cada uno busca su modelo por su nombre
  (`modelName`: «Broodweaver Arrax» → `broodweaver-arrax`).
- Sin modelo (personajes humanoides, wow.export no los exporta como criatura): Vaelorian,
  Sylvestris, Anara, Minderel, Stillwind, Del'lynar y el Consejo de las Espinas.
- Commit 3eebd2c; desplegado y comprobado en la web. Pendiente: salas reales de las guías
  que aún usan la arena genérica.
- 2026-12-20 · Salas reales de todas las guías 3D (fuera del repo, subidas desde /guias). Cada arena se localizó comparando su geometría con la de wowfguides (85-100 % de coincidencia): Hyjal sobre el terreno de los ADT (las anteriores estaban desviadas 35-85 m; Council y Nythus están en la cámara bajo el Árbol del Mundo, WMO 19601), Cavernas del Túmulo dentro del WMO 20443 con sus 1.198 objetos, Onyxia en kl_onyxiaslair_b y Wild King en el WMO 19721. Bandalar, Gharalis y Kathris se quedan como estaban. Scripts nuevos en salas/: juntar-wmo.mjs (WMO + objetos a un OBJ) y gltf-a-obj.mjs.
- 2026-12-20 · Guías 3D: los adds pueden llevar su modelo animado (el que nombra `model` o el que se llama como el add), andan, atacan, miran al jugador más cercano y hacen su animación de muerte al irse (salvo `leaves: true`). Modelos subidos (fuera del repo): crías y Lair Guards de Onyxia, treants del Consejo, retoños, dríade y oso del Batallón, oso y búho de Minderel, el viento de Stillwind y Silken Tomb de Wild King. Siguen como figura los elfos (arqueros, cazadora, Aelandra, Sylandris).
- 2026-12-20 · Motor de las guías 3D (commit 4ed4738, backend 50653571213): el jefe mira a su tanque; su forma provisional se oculta al cargar el modelo aunque no tenga retrato; y la primera textura de cada sala ya se repite (antes se estiraba en manchas marrones en todas las salas). Guía de Umbrinoth (jefe oculto de Cavernas) preparada fuera del repo, pendiente de subir desde /guias.
- 2026-12-20 · Retrato de Umbrinoth (npc 259913, display 144614) en el catálogo; la lista de guías empareja cada guía con su jefe también por el NPC (Ravus y Darlissa salía dos veces); format:check vuelve a pasar. Subidas desde /guias (fuera del repo): Umbrinoth con sus 5 modelos, 7 adds más y el recorrido nuevo de The Wild King (34 figuras).
- 2026-12-20 · Subidas desde /guias (fuera del repo) las 11 guías 3D rehechas el 18 de diciembre para copiar 1:1 los pasos de wowfguides, con su voz nueva: Anara, Ancient of Decay, Council of Thorns, Elder Minderel, Gharalis, Kathris, Nythus, Old Gloomlurker, Sylvestris, Time-Lost Battalion y Tracker Stillwind. Todas las guías siguen ya los pasos de wowfguides salvo Bandalar, que se deja como estaba.
- 2026-12-20 · Guías 3D (commit 1793bc1, backend 50663893659): el recorrido es un reproductor como el de wowfguides (pasos al lado con su hora y el guion del paso que suena, línea de tiempo partida por pasos, paso anterior/siguiente, subtítulos, velocidad, volumen, pantalla completa y teclado: espacio, flechas, M, C, F). Las tarjetas de habilidades ya no se salen cuando la etiqueta de momento es larga (22 tarjetas en 10 guías; comprobado en las 23 guías a 4 anchos).
- 2026-12-20 · Guías 3D (subidas desde /guias, sin cambios de código): Bandalar rehecho 1:1 con wowfguides (9 pasos, sus posiciones y movimientos) sobre su sala real (terreno del juego en 4870, -5050; el sitio del combate, 9,3 m al este del centro de la plataforma). La voz de las 23 guías dice las habilidades en castellano: nombre oficial del cliente español cuando existe (Wowhead en español) y traducción nuestra para las nuevas de Forever, que el juego aún muestra en inglés; las tarjetas siguen con el nombre del juego. Comprobado en producción: 23 guías con sus pasos nuevos, audio 200 y sala 200.
- 2026-12-20 · Guías: las tarjetas de habilidades de las 23 guías llevan el nombre en castellano (el mismo que dice la voz) y el del juego entre paréntesis; la página pone el castellano como título y el del juego debajo en pequeño, y la etiqueta de tiempo baja de línea si no cabe. Desplegado (run 50670247719) y comprobado en producción sin tarjetas desbordadas.
- 2026-12-20 · Guías 3D: cámara libre en vivo (arrastrar para girar, rueda o pellizco para el zoom, botones y teclas + − Q E R, «Cámara de la guía» para volver) y, en pantallas verticales, la cámara se aleja un 30 %. En las guías (privadas, subidas desde /guias) cada plano se abre al construirlas si deja fuera más del 15 % de la raid: se aleja hasta el doble y, si no basta, apunta un poco hacia la raid. Arregla Khalith, Amethrax, Well of Sorrow, Chillhowl y Elder Tangleclaw, que iban demasiado cerca. Desplegado (run 50680170485) y comprobado en producción.

- 21 dic 2026: el panel deja reabrir una convocatoria terminada del bot desde «Modificar convocatoria» (botón «Guardar y reabrir en Discord» con una fecha futura). Reabierta así «Raid de 10 · Barrow Deeps» para el martes 16 feb 2027, 22:00-00:00, con sus 6 inscritos.
- 22 dic 2026: la wishlist deja marcar un arma de una mano para la mano principal y la secundaria por separado, también la misma repetida (Guerrero, Pícaro, Cazador, Chamán): una fila por mano, con `slot` main_hand/off_hand. Cada copia recibida marca una mano; el addon y el reparto la muestran una vez, con las manos en la nota. Commit edc207d.

- 23 dic 2026: al enviar una alineación, el bot la publica en el canal (o hilo) de su convocatoria y, al reenviarla, edita el mismo mensaje. Módulo `src/lineup-post.mjs`, tabla `raid_lineup_posts` (migración 039). No publica raids terminadas ni borra el mensaje si se cancela la raid. Commit e7c6296, backend 51311642551. Sin comprobar aún con un envío real.
- 23 dic 2026: el historial de Botín enseña los votos del ganador y, si quien reparte activa «Send Session Responses» en el RCLootCouncil, lo que marcó cada uno (`rcVotes` y `rcAnswers` en `loot`; solo rangos con `loot.manage`). Lo sube el programa DotFSync 1.6.0. Quién votó a quién no se guarda. Commit 675b403, backend 51314115995. Comprobados en producción los votos de 21 entregas; las respuestas de los demás, solo con datos de prueba.
- 23 dic 2026: el banquillo (Reserva) deja de contar en el porcentaje de asistencia, igual que las ausencias justificadas; quien solo tenga banquillo ese mes sale sin porcentaje en vez de con 0 %. Commit da05ad3, backend 51321239711.
- 24 dic 2026: «Pasar lista» solo ofrece raids de categoría Oficial (o creadas a mano) ya acabadas y no canceladas, sin la «Lista de Raiders» (`rollCallRaids` en `public/attendance-sheet.js`); el aviso «raids sin pasar lista» del panel usa la misma regla. El historial y la corrección individual siguen con todas. Commit b8ef20d, backend 51478221106.
- 24 dic 2026: addon DotFSync 1.8.0. Ventana rediseñada (letra más pequeña, negro, plata y carmesí) y recomendación de BiS de Wowhead por especialización: la elige cada uno en Ajustes o sale de la web; nunca marca nada. Quien ve todas las wishlists la ve también de los demás («Según Wowhead» en Por objeto, «Wowhead» en Por jugador). Datos en `addons/DotFSync/Bis.lua`, generados con `scripts/build-dotfsync-bis.mjs`; Supervivencia y Disciplina, sin botín de raid en su guía ese día. La exportación lleva ahora la especialización (`c.spec`). Commit 0e438e1, backend 51485194667. Probado en simulación, no dentro del juego.
- 24 dic 2026: wishlist con 7 objetos nuevos de la raid (Umbrinoth 4, Sonya Darkhallow, Nythus y The Wild King) y jefes corregidos según Method y Wowhead. La migración 040 mueve los deseos guardados a su jefe nuevo (25 en producción) y lo deja en auditoría (`wishlist.boss_moved`). Sin jefe confirmado: Hood of Fractured Halls. No añadidos por no tener jefe: 278948, 278974, 284716 y 286014. Addon DotFSync 1.8.1 subido a CurseForge con el mismo botín, sin probar dentro del juego. Commit 02a4b47, backend 51569080613.
- 24 dic 2026: DotFSync 1.9.0. La pestaña «Botín» sustituye a «Por jefe» y «Por objeto»: raids y jefes desplegables, objetos con el recuento y, al elegir uno, todos los que lo piden uno por línea con su nota. Los botones de raid, que a veces salían en blanco en el juego, desaparecen; la causa no se confirmó. Comprobado en simulación, no dentro del juego.
- 25 dic 2026: DotFSync 1.9.1, con los siete puntos de la auditoría: solo se fía de rangos de oficial, anuncios de menos de 255 caracteres, no se abre si todos tienen ya el objeto, buscador sin tildes, la banda se lee una vez por fotograma, cada objeto repinta una sola vez y la wishlist sobrevive a una actualización. Comprobado en simulación, no dentro del juego.
- 2026-12-26: Botín de Gargul: DotFSync 1.10.0 apunta lo que Gargul anuncia en el chat, el programa 1.9.0 lo sube y la web lo guarda una sola vez (importAwards, `source: gargul`).
- 2026-12-27: DotFSync 1.11.0. Ventana rediseñada en las cinco pestañas (fotos de raid, retratos redondos, recuento por colores, barras de asistencia y de reparto, tarjetas en Sincronización y Ajustes) y arreglados los objetos que salían sin nombre. Imágenes: `scripts/build-dotfsync-arte.py`. Probado en simulación, no dentro del juego.
- 30 dic 2026: jefes de Cima Hyjal en orden (Method, Warcraft Tavern y PlayHub): Bandalar, Ancient of Decay, Time-Lost Battalion, Sylvestris, Old Gloomlurker, Gharalis, Kathris, Anara, Elder Minderel, Tracker Stillwind, Council of Thorns, Nythus y The Wild King. Catálogo, tablero de wishlists (antes alfabético), Progreso y guías (migración 043) y addon DotFSync 1.15.1. Entre el primero y los últimos hay tres alas que se pueden hacer en cualquier orden. El primer despliegue lo paró una prueba: `json_group_array` en una subconsulta llegaba como texto en otra versión de SQLite; va envuelto en `json()` y se prueba en workerd. Commits e1d91ef y siguiente, backend 52763870169.
- 30 dic 2026: Panel → Miembros → «Cambiar de Discord» (`members.manage`, POST /api/members/:id/transfer, `src/member-transfer.mjs`): pasa personajes, wishlist, asistencia, botín, logros e inscripciones del bot a la cuenta nueva, que antes tiene que haber entrado una vez. Une los personajes que la nueva ya había importado (archiva la copia) y deja la vieja de Visitante. Las convocatorias abiertas de Raid-Helper no se pueden pasar: avisa de cuáles. Backend 52764436844.
