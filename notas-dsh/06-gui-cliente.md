# 06 — GUI web, cliente, hosts y API (DeepSeek Harness)

Notas de referencia en español tomadas de los `README.md` oficiales (en inglés) de los paquetes de este grupo. Fuente: `C:\Users\User\AppData\Roaming\npm\node_modules\@deepseek-ai\dsh\node_modules\@deepseek-ai\<paquete>\README.md`. Regla: **todo dato sale del README**; cuando no aparece se escribe «no consta en el README». Lo poco que viene de otra fuente va marcado como **[fuera de los README]**.

---

## 1. Cómo se sirve la GUI web

Tres piezas independientes; ninguna conoce a las otras.

1. **`dsh-host-webserver`** — transporte HTTP (`node:http`). Registro de rutas sin vocabulario del harness: «It knows no harness concepts and serves no files». Tres tablas (exactas, prefijo, upgrade) más un único asiento *fallback*. Matching fijo: **exacto sobre toda la tabla → prefijo más largo → fallback**; los upgrades casan exacto y las conexiones no casadas se cierran. Un path duplicado en una tabla lanza; un segundo `registerFallback` también.
2. **`dsh-host-frontend-static`** — servidor del dist SPA; reclama el asiento fallback y sirve `index.html` en el root y en el «configured index path». Único propietario: una segunda activación falla; si su fiber se dispone, las peticiones no casadas vuelven a `404`.
3. **`dsh-web-frontend`** — entry Vite. **Esta carpeta NO tiene README.md** (solo `LICENSE`, `package.json`, `dist/`). Su `package.json`: «Web application entry: vite build over the @deepseek-ai/dsh-client-web shell library; dist/ served by apps/cli's dsh web».

```yaml
- name: '@deepseek-ai/dsh-host-webserver'
  config: { host: 127.0.0.1, port: 3000 }
- name: '@deepseek-ai/dsh-host-frontend-static'
  config: { distIndex: /absolute/path/to/dist/index.html }
```

- `host` acepta **exactamente** `127.0.0.1` (loopback, por defecto) o `0.0.0.0` (exposición deliberada). El servidor **no** lleva TLS, autenticación ni política de origen: las imponen los dueños de ruta (`dsh-client-connection`). `dsh web --host 0.0.0.0` sigue **no soportado**.
- `port` 0 pide puerto al SO; `ctx.webServer.port` lee el puerto de escucha. Compresión opcional: `compression: 'gzip'` + `compressionThresholdBytes` (el bundle Web shipped usa nivel 1 y 1024 bytes).
- `distIndex` es un hecho de ensamblado que resuelve el bundle `dsh-web-app`; un despliegue nunca lo codifica. El webserver solo sirve navegadores: «Electron loads dist over `file://` and carries fetch over an IPC bridge».
- **Puerto/URL en ejecución: no consta en el README.** El único puerto concreto de este grupo es `3000`; ningún README menciona `3080`. **[fuera de los README]** la sesión declara la GUI en `http://127.0.0.1:3080`, y `dsh-cmdline/lib/index.js` documenta `ctx.webStartup.port ?? 3080`.

### Inyección del arranque en el navegador

El webserver no conoce `window.__DSH_BOOT__`; su contrato son **filas de inyección de índice**: `collectIndexInjections()` (un emit `webserver/index-inject` por llamada; cada suscriptor empuja sus filas), `renderIndex(html)` (vuelca las filas y **después** aplica los `tapIndex(transform)` crudos en orden de registro) y `applyIndexTaps(html)` (solo los taps). Las filas `script-preload` renderizan un `preload` de script clásico. `frontend-static` llama a `renderIndex` en **cada** índice, así que «the boot manifest reaches the page on `/` and on the configured index path».

El arranque real lo nombra **`dsh-client-modules`**: el boot graph se inyecta como `window.__DSH_BOOT__`, con `<` escapado para que cadenas de un plugin no rompan el `<script>`. El host inyecta en `<head>`, en orden: fachada de cola `window.__ModuleLoader__`, preloads advisory de cada combo de aplicación, scripts bloqueantes de parser del combo bootstrap, y el boot graph antes de que el shell lo lea.

### Autorización de la página

`frontend-static` llama a `ctx.connection.authorizeIndex` **antes** de leer el HTML: token de proceso válido → `303` + cookie persistente; cookie válida → sirve el índice; resto → `401` de Connection. Los assets no-índice son públicos. Códigos del servidor estático: traversal `403`; target ausente o no-fichero dentro del dist root `404` vacío (fallo explícito, nunca fallback SPA silencioso); métodos no GET/HEAD sin ruta nombrada `405`.

---

## 2. Sistema de módulos cliente y HMR

**`dsh-client-modules`** — dos caras: node compone y sirve (`ctx.clientModules`, `ClientModuleRegistry`), navegador carga (`ctx.modules`, `ClientModuleSystem`). El cable es el boot graph (`WebBootEntry` → `window.__DSH_BOOT__`).

- Un plugin de navegador declara `dsh.client` con `platform: 'web'` en `package.json`, exporta un bundle `./client` y lista módulos no-baseline en `dsh.client.external`. Cada declaración se sirve como bundle **bajo `/plugins`**, ordenado para que los providers dinámicos carguen antes que sus consumidores. `<id>/client` y el id desnudo resuelven a los mismos exports.
- Modelo **lazy-CJS**: ejecutar un bundle **solo registra una factory**; todo efecto de módulo (inyección de CSS incluida) vive en el closure y corre al materializar (`factory(require)` → exports, memoizado en `loadCache`). Los ciclos de `require` lanzan. Orden de resolución: tabla semilla → memoizados → filas del boot graph → factories; cualquier otra cosa lanza.
- Tabla congelada `PLATFORM_MODULES` (React, Cordis, librerías UI estáticas): el baseline contra el que **todo** bundle dinámico resuelve externals. Los imports type-only se borran y no crean petición. La composición rechaza peticiones malformadas, proveedores ausentes, self-requests y ciclos síncronos.
- Bundles agrupados en URLs combo `/plugins/??...&rev=...`, una partición por fase antes de que una URL exceda **3 KiB**; mapas Indexed Source Map v3; respuestas inmutables; combinación o revisión desconocida → `404`.
- **Requisito de build**: el host sirve bundles ya construidos; `pnpm run build` debe haber producido cada `lib/client.js` antes de lanzar. Si falta, la activación falla ruidosamente con una instrucción de build y una lista paquete/ruta.

**`dsh-client-hmr`** — recarga en caliente **solo de desarrollo**. La cadena queda inactiva sin watcher de rebuild: solo un proceso tipo **`pnpm run dev:web`** (o cualquier tsdown watch que escriba `lib/client.js`) genera los rebuilds. Config: única clave `pollIntervalMs` (**500** ms de stat-poll). La mitad node sirve **`/plugins/events`**, un canal **SSE** con frames `graph` y `rebuilt`.

- Swap: en `rebuilt`, la revisión hace que `invalidate` seleccione la URL combo one-resource inmutable del plugin en vez de su URL multi-resource inicial; `prefetch` carga y registra la factory nueva mientras el fiber viejo sirve. Luego teardown registry-first (`registry.delete` antes de que el disposer emita `internal/plugin`), drenar el unload, borrar `entry.fiber`, eliminar las etiquetas `<style data-plugin>`, `entry.refresh()` y `fiber.await()`.
- Cada reload re-ejecuta el bundle y remonta con estado fresco: **el estado React del plugin se pierde**; session, workspace y conexión sobreviven. Los dependientes se recargan con él.
- **Sin rollback**: un import fallido deja la entrada sin fiber (el siguiente frame reintenta desde cero); un apply fallido deja un fiber `FAILED` visible en la proyección de estado del shell.

---

## 3. Sistema de slots

API canónica en `@deepseek-ai/dsh-client-ui-slots` (**fuera de este grupo**), igual que el estándar `2026-07-22-slot-type-chain-implementation.md` al que apuntan casi todos los README.

| Símbolo | Uso exacto |
|---|---|
| `ctx.slots.register({ name, key? }, C)` | Registro directo; devuelve disposer. |
| `ctx.slots.register({ name, select }, C)` | Forma chain: el selector puro decide el takeover. |
| `ctx.slots.inject(name, () => ctx.slots.register(...))` | Registro *declaration-aware*: espera a que otro paquete declare el slot y se retira con la declaración. |
| `ctx.slots.provideRoot(...)` | Contribuye un hook con scope **root** a todo componente de slot, sea cual sea su scope. |
| `ctx.slots.installLocale(...)` | Asiento `LocaleFace` que respalda el `t` inyectado. |
| `PropsRuntime<'<slot>'>`, `ChainSelect<Owner, Matched>` | Props estándar del ocupante y tipo del selector chain. |
| `useTabInfo`, `usePanelInfo`, `useStore`, `useResource`, `useProjection`, `useSessions`, `useAnchoredPosition` | Hooks inyectados por el framework en las props. |

**Tipos y scopes confirmados:**

- **single** — `sidebar.brand.mark`, `sidebar.brand.name`, `conversation.input.plan`, y los child holes `conversation.hero.workspace.directoryFlow` / `sidebar.workspaces.directoryFlow`.
- **list** — `sidebar.panellist`, `settings.plugins.tab` («a root list slot whose labels become ordered tabs»), `settings.models.footer`, `settings.general.item`, `settings.section`, `settings.onboarding`, `conversation.session.header.actions`, `sidebar.right.tab.menu.item`, `conversation.input.overlay` (kind `list`, scope de sesión).
- **keyed** — `main` root-scoped (clave reservada `conversation`), `tool.call.toolview` (clave = nombre de wire), `conversation.chat.node`, `sidebar.right.pane.tab` y `.title` (clave = id del tipo), `sidebar.right.tab.document` (**scope de sesión**), `settings.plugin.item` (clave = namespace de settings), `settings.models.provider-card` (`entryKey = settingsNs`).
- **chain** — gana el primero por `priority` ascendente y luego orden de registro: `conversation.composer`, `sidebar.right.tab.guide`.
- **holes** rellenados por otro paquete — `conversation.chat.turnTail`, `conversation.view` (anillo de vistas), `sidebar.workspaces`, `sidebar.settings`, `rightbar.session` (scope de sesión), `main.conversation`.

Los README no etiquetan todos los slots con su tipo; los que no lo dicen van como «no consta en el README» en §12.

**Chain `conversation.composer`** (verbatim, `dsh-client-ui-conversation`). Moneda del owner: `sessionId`, `session` (`SessionSnapshot`), `pendingInteraction`.

```tsx
import type { ChainSelect, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

const select: ChainSelect<ComposerChainProps, Request> = owner =>
  owner.sessionId === request.sessionId ? request : null

const dispose = ctx.slots.register(
  { name: 'conversation.composer', select },
  RequestComposer,
)
try { return await request.result } finally { dispose() }
```

El retorno no nulo del selector llega al componente como `matched`; el shell mantiene el composer por defecto montado **debajo** del takeover.

**Keyed `tool.call.toolview`** (verbatim, `dsh-client-ui-tool`):

```text
ctx.slots.inject('tool.call.toolview', () =>
  ctx.slots.register({ name: 'tool.call.toolview', key: '<wire tool name>' }, BusinessToolRow))
```

**Cuerpo de pestaña del Sidebar derecho** (verbatim, `dsh-client-ui-sidebar-right`): `ctx.slots.register({ name: 'sidebar.right.pane.tab', key: definition.id }, Body)` — el cuerpo lee `{ sidebar, panel, tab }` por el `useTabInfo()` inyectado. Los *bands* que resuelven recursos son literales de cadena: `extension` (el más alto, por defecto) > `builtin` > `fallback`; luego el patrón más largo, luego orden de registro.

---

## 4. Cómo se escribe un plugin de UI

- **Cliente**: `dsh.client` con `platform: 'web'` + bundle `./client`; las exportaciones `/client` son **solo el cuerpo del plugin** (`apply`/`inject`) y los tipos de contrato — los componentes quedan internos tras el registro del slot.
- **Host**: puede ser real (rutas, servicios) o un **`apply` vacío** que solo mantiene el plugin en el roster: «The node half is an empty `apply` that keeps the plugin on the host roster» (`ui-open-in-app`, `ui-plan`, los directory-picker de navegador).
- **Activación**: `export const inject = ['...']` y todo el registro dentro de `ctx.effect(() => ..., 'label')`, de modo que el registro vive lo que vive el plugin (práctica de `dsh-client-locale`, `dsh-client-resources`, `ui-sidebar-right`).
- **Montaje**: `dsh-client-ui-renderer` espera a que **todo** el roster asiente y el boot kernel llama `ctx.uiRenderer.mount(container)`, que hidrata el DOM de boot (`BootHandoff`, buscando `[data-dsh-boot]`) y cambia a React antes del siguiente paint. Hace la **única** llamada `renderSlot('root')` a nivel de contexto: el ocupante del root posee layout y metadatos.
- Los plugins de negocio son componentes React planos: reciben sesión y workspace por props tipadas y **nunca cablean suscripciones**; el renderer ata las fuentes observables a hooks selectores en el outlet mediante `useSyncExternalStore`.
- **Identidad**: React, React DOM, Cordis, ui-slots y ui-primitives conservan **una** identidad de navegador vía la tabla estática del shell; los paquetes llegan como bundles dinámicos.

---

## 5. Stores y hooks

- **Por registro**: `ui-sidebar-right` declara un `SurfaceState` por session id (layout, secuencia registrada, contador de ids). Toda acción: emitir ids → preguntar a un planner del kit qué operaciones la llevan a cabo → registrarlas → reasignar la superficie completa. **Ninguna acción edita un layout in situ.**
- **Layout**: un store root separa `panelInfo` (selección) de `layoutInfo` (medidas, preferencias de ancho, reportes). `usePanelInfo` se suscribe al objeto de selección; `AppFrame` al de layout.
- **`useResource<P>(address)`** (`dsh-client-resources`) devuelve `{ status, value, failure }` con `status ∈ none | loading | live | failed`; suscribirse mantiene abierto el recurso y `ctx.resources.pin(address, signal)` lo mantiene sin suscribirse. Los fallos son frames (`{ ok: false, error }`), no throws; un protocolo tiene **exactamente un** provider.
- Cachés/mirrors citados: `jobsBySession`, `CommandDirectory` (por sesión), `subagentsByParent`, `ModelDirectory` por sesión, y la caché durable de URLs de imagen por sesión (`ctx.uiConversation.imageUrl(sessionId, attachment)` → **una** lectura `session.attachment` por adjunto, compartida por Chat y Trajectory).
- La mayoría de stores de superficie son **solo memoria**: recargar devuelve el layout por defecto y el Sidebar derecho colapsado.

---

## 6. Temas y tokens

`dsh-client-ui-theme` es la autoridad de color:

- El usuario elige `light` / `dark` / `system` y un tamaño de contenido de **12 a 17 px** (por defecto **14 px**) desde dos filas de Settings → General. Se guardan en el namespace **`ui-theme`**; en loopback el provider los persiste en **`$DSH_HOME/settings.yaml`**. En páginas non-loopback quedan solo en el proceso. `system` se resuelve con `prefers-color-scheme`; se publican `ThemeSnapshot` inmutables.
- **Tokens `--dsw-*`**: las hojas son la **única autoridad de color**; lo ausente del design system no se añade («the nearest semantic token wins»). Seis hojas en orden: `base.css`, `corner-shape.css`, `design-platform.css`, `scrollbar.css`, `gradient-shadow-text.css`, `shiki.css`; se compilan e inyectan como estilos globales del plugin, así que unload y HMR las retiran con él.
- `scrollbar.css` es el único consumidor de `--dsw-alias-scrollbar-*` y **debe ir después** de `design-platform.css`, que los declara.
- `gradient-shadow-text.css` deriva `--dsh-content-font-delta` de `--dsh-content-font-size` y el tier secundario `--dsh-content-font-size-secondary` (setting −1 a ≤14, −2 por encima; 13 px por defecto); también posee `--dsw-shadow-lv*` y las elevaciones `--dsw-elevation-stroke`, `-panel`, `-prominent`, `-soft`.
- `corner-shape.css` suaviza esquinas dentro de `@supports (corner-shape: superellipse(1.5))`.
- **Presentación**: `ui-layout` proyecta los snapshots con escrituras DOM puras (sin ruta React): `html { color-scheme }`, `body[data-ds-dark-theme]`, los alias tokens y `--dsh-content-font-size` como variables inline en `body`, y un `<meta name="theme-color">` propio que sigue el fondo computado.
- **Bootstrap pre-plugin**: si la composición host tiene servidor HTTP, embebe los settings de `ui-theme` (o los defaults del esquema) en **cada** respuesta de índice y el navegador fija `color-scheme`, `body[data-ds-dark-theme]` y `--dsh-content-font-size` antes del primer paint.
- **Temas de terceros**: `ctx.theme` registra un id con overrides de alias tokens; la capa se pliega en orden de registro. No hay validación de que el override esté completo.
- Otros tokens: `--dsh-scrollbar-thumb` / `-hover` se atan en `body` a los tokens de superficie l1; una superficie elevada los reata a los l2 en su contenedor, y el otro destino legal es `transparent`. `--dsh-scrollbar-width` refleja el ancho de layout de la barra WebKit.

---

## 7. Locales e idiomas

`dsh-client-locale`: idiomas shipped **`zh` y `en`**; se eligen en Settings → General, se aplican de inmediato y `<html lang>` apunta al id externo o al tag incorporado. En loopback se persiste en `$DSH_HOME/settings.yaml` (namespace `locale`, schema `locale.preference`); en non-loopback es solo del proceso. Sin preferencia Host, se elige el primer idioma registrado que case con `navigator` por tag completo y luego por subtag primario, con inglés de fallback.

- `ctx.locale.register(ns, { zh, en })` con el namespace mergeado en `LocaleNamespaceMap`: el compilador comprueba cada clave contra la unión tipada y **exige ambos idiomas**. Los consumidores traducen por `ctx.locale.bind(ns)` o el asiento `t` inyectado. Un diccionario registrado después del montaje se recoge sin remontar.
- **Language pack** (verbatim):

```js
export const inject = ['locale']
export function apply(ctx) {
  ctx.effect(() => ctx.locale.addLanguage({ id: 'ja', label: '日本語', fallback: 'en' }),
    'my-locale: language')
  ctx.effect(() => ctx.locale.register('common', 'ja', { cancel: 'キャンセル', close: '閉じる' }),
    'my-locale: common dictionary')
}
```

- Un id externo es un tag ASCII no vacío estilo BCP 47; su `fallback` debe estar ya registrado y la cadena debe terminar en `en`. Ids desconocidos, duplicados y ciclos fallan en el registro.
- Búsqueda: cadena de fallback en el namespace pedido, repetida en **`common`**, y si no la clave misma.
- Una sola `LocaleRuntime` posee preferencia y diccionarios y es el `LocaleFace` del sistema de slots (`getSnapshot`/`subscribe` vía `ctx.slots.installLocale`). Solo un **cambio de idioma** emite `locale/change`; registrar diccionarios avanza la revisión sin emitir.
- Límites: el texto retenido en un registro (p. ej. la descripción del comando `/model`) lee su traducción **una vez**; el copy renderizado por slots sigue los cambios en vivo. El registro no añade plurales ni layout bidireccional. `verify-client-ui-i18n` exige que todo texto de UI del producto entre por estos diccionarios o por una prop ya localizada.

---

## 8. Conexión, autenticación y API gateway

### `dsh-client-connection`

- El navegador usa **HTTP POST** para llamadas Remote unarias. **API Gateway** posee el WebSocket **`/api/remote.mux`** y sus streams lógicos; composiciones shell-owned ofrecen streams equivalentes por `connection.rpc.open` sin abrir WebSocket. Con carrier Web, Connection posee la **única** ruta `/api`, el puente Fetch, la autenticación y los checks Host/Origin. Cada ruta exacta declara manejo del body *buffered* o *streaming* **antes** de que el puente lea bytes. Unclaimed → `404`.
- **Autenticación**: cada proceso emite un launch token aleatorio; `dsh-web-app` imprime y abre la URL raíz con `?token=...`; `frontend-static` delega root e índice a `ctx.connection.authorizeIndex`, que acepta el token **solo en `GET /`**, escribe una cookie firmada ligada a la autoridad y redirige a `/`. Cookie ausente, expirada, malformada o de autoridad errónea → **`401`** antes del dispatch RPC. El secreto de firma es el grant `client-connection/browser-session` en `ctx.credentials`; el provider local lo persiste en `$DSH_HOME/.credentials.yaml`. La cookie dura **30 días** por defecto (`cookieMaxAgeDays`), se liga a hostname+puerto, es host-only, `Path=/`, `HttpOnly`, `SameSite=Strict` y **omite `Secure`** (el transporte shipped es HTTP loopback).
- **Trust fence** (`src/api-request-trust.ts`), antes de autenticar: el `Host` debe ser loopback o casar con `trustedHosts` (exacto en `host:port`, cualquier puerto en entradas sin puerto, WHATWG); un `Origin` adjunto debe igualar ese Host y `sec-fetch-site: cross-site` se rechaza. Fallo → **`403`**; trusted pero no autenticado → **`401`**. Defiende DNS rebinding; nunca establece identidad.
- **Generaciones**: API Gateway Client registra el stream lógico **`$events`** como única fuente de generación, exista o no un listener `$on`. El host envía `{ type: 'ready', clientId, host: { home } }` antes de los eventos. Warning de host lento a los **3 s**; timeout/abort de readiness a los **15 s**. Reintentos con jitter 50–100 % y topes **500 ms, 1 s, 2 s, 4 s, 8 s, 10 s**. `reconnect()` interrumpe, resetea la secuencia y arranca el reintento 1; `offline` aborta y publica `disconnected`, y el siguiente `online` reinicia en el tier de 500 ms. **Solo un item ready publica `connected`.** Override por `config.recovery` en la fila Host Connection; hay que recargar la página tras cambiarlo.
- Límites: las rutas buffered retienen cada body en memoria (`maxRequestBodyBytes`, **300 MiB**). **No hay logout**: limpiar la cookie termina una sesión; borrar el registro de credencial y reiniciar `dsh` revoca todas.

### `dsh-api-gateway`

Dos caras Typert: Host `ctx.typertGateway` (`invoke()`, `stream()`, `registerRemoteEvents()`), Client `ctx.remote` (`$mount()`, `$host`, `$stream()`, `$on()`). Los servicios de negocio extienden `TypertRemoteService` y marcan métodos con `@Remote` / `@RemoteScope` (de `dsh-typert-protocol`); `bindTypertRemote()` si otra clase base posee la herencia. El modo estricto lee descriptores de `ctx.typert.local`; los lookups viven en `ctx.typert.lookups`; SRC es un fallback de desarrollo. La cancelación se declara con `signal: AbortSignal` como **último parámetro Host** (metadato del descriptor, no wire). El host envía Ping cada `websocketHeartbeatIntervalMs` (**2 s**); un socket que no respondió el Ping previo se termina. Toda llamada unaria resuelve `RemoteResult<T>` = `{ ok: true, value } | { ok: false, error }` y **nunca rechaza por carrier**; `isRemoteFailure(value)` es el único predicado. `TypertGatewayError` es subclase de `RemoteError` con códigos `gateway/*`. Los eventos reenviados llegan a `$on()` **sin proyección ni redacción**, y las notificaciones ordinarias no se reproducen.

### `dsh-api-remotes`

BFF de dos caras. Host: allowlist `API_REMOTE_FORWARDED_EVENTS` (`src/remote-events.ts`) registrada con `ctx.typertGateway.registerRemoteEvents()`. Client: importa los artefactos `/remote` generados como valores runtime y los monta con `ctx.remote.$mount()`. Monta Commands, credentials, settings, Goal, Cordis dinámico, referencias de fichero y Session, inventario read-only de plugins Host, feedback, Session Controller y Workspace Controller. El conjunto se fija en **build time**: el cliente no descubre en runtime los servicios ni las definiciones Remote del host.

### Endpoints exactos citados en los README de este grupo

| Ruta | Paquete | Notas |
|---|---|---|
| `/api` | `dsh-client-connection`, `dsh-api-gateway` | FetchHandler compartido; trusted-host interceptor; unclaimed → 404. |
| `/api/remote.mux` | `dsh-api-gateway` | WebSocket de Gateway para streams lógicos multiplexados. |
| `GET\|HEAD /api/file?path=<absolute path>` | `dsh-api-session-controller` | En el canal autenticado `connection.fetch` cuando `connection`, `fs` y `attachments` están compuestos. GET usa `readBytes`; HEAD solo metadatos. Límite `ctx.attachments.imageLimits.maxImageBytes` (normalmente **20 MiB**) → **413**. Ignora Range; cabeceras `private, no-store`, `nosniff` y CSP sandbox. |
| `/plugins` | `dsh-client-modules` | Bundles cliente. |
| `/plugins/??...&rev=...` | `dsh-client-modules` | URLs combo; partición por fase antes de 3 KiB. |
| `/plugins/events` | `dsh-client-hmr` | SSE con frames `graph` y `rebuilt`. |
| `GET /open-in-app/apps` | `dsh-host-open-in-app` | Claves del mapa de resolución. |
| `GET /open-in-app/icon/<id>` | `dsh-host-open-in-app` | Icono cacheado en memoria por proceso; ausente → 404. |
| `POST /open-in-app/open` | `dsh-host-open-in-app` | Lanza el launcher verificado. Exige rechazo de `connection`, `application/json`, techo **64 KiB**, catalog id resuelto y path absoluto a directorio existente. |
| evento `webserver/index-inject` | `dsh-host-webserver` | Recolección de filas de inyección de índice. |

**Remotes citados por nombre:** `command.list`, `command.execute`, `commands.execute`, `session.models`, `session.selectModel`, `session.beginSubmission`, `session.attachment`, `skills/list`, `llm/discoverModels`, `pluginInventory/list`, `directoryPicker/pick|list|createDirectory`, `agentPresets/list|read|copy|deletePreset`, `settings/openSettingsDocument`, `settings/openAgentPresetDirectory`, `goals/get|edit|pause|resume|clear`, `subagents/prompt|interruptByParent`, `workspaceFiles.read|stat|readBytes|readAll|readRelated|list|changes`.

**Eventos/frames:** `connection/reset`, `locale/change`, `theme/change`, `commands/change`, `command/executed`, `settings/document-updated`, `settings/changed`, `credentials/reference-updated`, `llm/adapters-updated`, `agent-preset/selected`, `session/jobs`, `session/projection`, `goal/activation-changed`, `fs/observed`, `cordis/dynamic-package|dynamic-retract|request-run|request-run-resolved`.

### `dsh-api-workspace-files` — tabla de métodos (verbatim)

| Method | Returns | Purpose |
|---|---|---|
| `stat(path)` | `WorkspaceFileStat { absolutePath, version, bytes? }` | Identity, version, and size of one regular file, without content |
| `read(path, { offset?, limit? })` | `WorkspaceFileText` = stat + `{ offset, text, lines, eof }` | One window of lines from a UTF-8 text file |
| `readBytes(path, { offset?, length? })` | `WorkspaceFileBytes` = stat + `{ offset, data, eof }` | One window of raw bytes from any regular file, base64-encoded |
| `readAll(path)` | `WorkspaceFileBytes` with `offset: 0`, `eof: true` | Complete raw bytes under `maxFileBytes`; oversized files fail instead of being truncated |
| `readRelated(path, relativePath)` | `WorkspaceFileBytes` | Complete bytes of a file resolved from the base file's directory on the Host |
| `list(path)` | `WorkspaceDirectoryListing { path, entries, truncated }` | Direct children of one directory |
| `changes()` | stream of `WorkspaceFileWatchFrame` | Subscription readiness, then filesystem observations inside the workspace root |

Config: `maxBytes` **2 MiB**, `maxFileBytes` **32 MiB**, `maxLines` **5000**, `maxEntries` **2000**. **Las lecturas pueden apuntar fuera del workspace**; la contención al workspace solo la imponen el listado de directorio y la observación de cambios. Códigos: `workspace-file/not-found`, `outside-workspace`, `too-large`, `not-text`, `not-regular-file`, `not-directory`, `unknown-workspace`, `unsupported-address`, `gateway/bad-request`, `gateway/lookup-not-found`.

---

## 9. Adjuntos y subida de archivos

`dsh-client-file-upload`. Montar antes de un consumidor que inyecte `fileUpload`, luego `ctx.fileUpload.upload(sessionId, body, name, signal, onProgress)`. La identidad de Session direcciona **la ruta cruda y el fallback Remote generado**; el llamador no ensambla ninguna petición. El paquete **no tiene campos de configuración Cordis** (fila: `- id: file-upload` / `name: '@deepseek-ai/dsh-client-file-upload'`).

- Un `Blob` usa `XMLHttpRequest` dentro de un **Worker dedicado** para reportar progreso (con total cuando el navegador lo da). Un `ReadableStream<Uint8Array>` se transfiere a ese Worker y alimenta Fetch incrementalmente (progreso = bytes consumidos, sin total). Un `AbortSignal` termina el Worker o alcanza el carrier de la página. Bytes exactos y Blob de fixture usan el Remote generado.
- Hook pre-Cordis opcional **`__DSH_FILE_UPLOAD__`**: con él el body va por el carrier Fetch de la página; sin él, cada petición cruda no-fixture posee un Worker de vida corta.
- Host `ctx.fileUploads`: ruta de streaming autenticada, fallback Remote codificado, resolver de recibos de comando y ciclo de vida de recibos *staged*; la admisión codificada, el reconocimiento de errores y el almacenamiento quedan tras `ctx.attachments`. Las tablas de recibos usan el objeto Session del Agent receptor como clave.
- Límites: **no reanudable** (un reintento empieza en el primer byte); `ReadableStream` de un solo uso; el progreso de stream no tiene total.
- En el composer de `ui-conversation`: cola FIFO de subida en background con `maxConcurrentFileUploads` por defecto **2** transportes Worker; quitar un borrador salta la transferencia encolada o aborta la activa.
- `dsh-client-ui-attachment` espera `conversation.input.attachments`, `conversation.message.images`, `conversation.trajectory.images` y `tool.call.images` por `ctx.slots.inject`; sus componentes son **props puros** (el dueño del slot aporta datos, estado de subida, carga de imágenes, callbacks y el traductor de locale) y la entrada del paquete no exporta componentes.

---

## 10. Slots de UI más útiles para extender la interfaz

| Slot | Tipo | Scope | Para qué |
|---|---|---|---|
| `tool.call.toolview` | keyed (wire name) | sesión | Render propio de una tool. El más limpio. |
| `conversation.input.overlay` | list | sesión | Popups y menús del composer (`/model`, `@`, feedback). |
| `conversation.composer` | chain | sesión | Takeover temporal del composer (aprobación, preguntas, plan review). |
| `settings.general.item` | list | root | Filas de General. La sección **no tiene filas integradas**. |
| `settings.section` | list | root | Página de Settings propia con navegación. |
| `settings.plugins.tab` | list | root | Pestaña en la sección Plugins. |
| `settings.plugin.item` | keyed (namespace) | root | Tarjeta de configuración de un plugin. |
| `settings.models.provider-card` | keyed (`entryKey = settingsNs`) | root | UI extra en cada tarjeta de proveedor. |
| `sidebar.brand.mark` / `sidebar.brand.name` | single | root | Sustituir la marca del sidebar. |
| `conversation.hero.brand.mark` | single | root | Marca del hero de la conversación. |
| `sidebar.panellist` + `main` | list + keyed | root | Panel global navegable (la misma `id` direcciona ambos). |
| `sidebar.footer.action` | — | root | Acción con badge en el pie del sidebar. |
| `sidebar.settings` | seat (bottom-pinned) | root | Control de Settings. |
| `sidebar.workspaces` | hole | root | Navegador de Workspaces/Sessions. |
| `conversation.hero.workspace.directoryFlow` / `sidebar.workspaces.directoryFlow` | single child hole | sesión / root | Interacción de elección de directorio. |
| `conversation.session.header.actions` | list (con `order`) | sesión | Acciones de cabecera (jobs, schedule, subagentes). |
| `conversation.session.header.utilities` | — | sesión | Utilidades a la derecha de la cabecera. |
| `conversation.session.header.corner` | — | sesión | Esquina de cabecera (expandir Sidebar derecho). |
| `conversation.input.plan` | single | sesión | Chip de plan mode. |
| `conversation.input.model` | seat nombrado | sesión | Selector de modelo del composer. |
| `conversation.input.dock` | — | sesión | Stack de composer-context (Goal, Queue). |
| `conversation.chat.node` | keyed | sesión | Nodo propio en el transcript. |
| `conversation.chat.turnTail` | hole | sesión | Contenido al cierre del turno (entregables). |
| `conversation.view` | anillo de vistas | sesión | Vista alternativa de la conversación. |
| `sidebar.right.pane.tab` / `.title` | keyed (id del tipo) | sesión | Cuerpo y título de una pestaña del Sidebar derecho. |
| `sidebar.right.tab.document` | keyed | sesión | Renderer de documento por extensión. |
| `sidebar.right.tab.guide` | chain | sesión | Sustituir el cuerpo de la pestaña guía. |
| `sidebar.right.tab.menu.item` | list | sesión | Acciones de contenido en el menú de una pestaña. |
| `conversation.message.images` / `conversation.trajectory.images` / `tool.call.images` | — | sesión | Imágenes durables. |
| `conversation.input.attachments` | — | sesión | Riel de adjuntos del borrador. |

Para **añadir un tipo de pestaña** al Sidebar derecho: registrar las dos etapas dentro del mismo `ctx.effect` — `ctx.sidebarRightTabs.register({ id, kind, patterns?, priority?, canOpen?, title, guide? })` y el cuerpo en `sidebar.right.pane.tab` con `key: definition.id`.

---

## 11. Hosts auxiliares y utilidades

**Directory pickers (seam + 3 paquetes).** `dsh-host-directory-picker` es solo el **seam**: servicio abstracto `DirectoryPicker` con un único `capability()`; vocabulario `DirectoryPickerCapability` (`native` | `browse`), `DirectoryEntry` (con flag `hidden`) y `DirectoryListing.crumbs` (ancestros raíz→target); error tipado `DirectoryPickerError` con códigos cerrados `directory-unreadable`, `directory-exists`, `directory-create-failed`. **No monta backend**: sin uno no se puede elegir directorio, y una segunda implementación lanza. `-native` expone `pick(signal)` sobre un chooser del SO (`osascript`; Zenity con fallback KDialog; `IFileOpenDialog` en proceso hijo vía koffi en Windows) y devuelve path absoluto o **`null` al cancelar**. `-browse` expone `list(path?)` y `createDirectory(path, name)` sobre la stdlib de Node, sin render en la pantalla del host (sirve clientes remotos); config `maxEntries` por defecto **1 000**; la creación es no recursiva y un hijo existente da `directory-exists`. `-auto` **no es un backend**: resuelve en boot y monta uno de los dos como entry real del Loader; montar auto + un backend explícito falla ruidosamente.

| Condition | Backend |
|---|---|
| Bind host is not `127.0.0.1` | `browse` |
| `SSH_CONNECTION` or `SSH_TTY` present | `browse` |
| darwin or win32 | `native` |
| linux with a chooser binary and a display | `native` |
| anything else | `browse` |

**Otros hosts.** `dsh-host-plugin-inventory`: proyección **read-only** del Loader (`pluginInventory/list`) que relee `ctx.loader.entries()` en cada llamada (sin caché); fases `pending`, `loading`, `active`, `failed`, `unloading`, `null`; no muta ni guarda histórico. `dsh-host-open-in-app`: catálogo fijo de editores/GUIs de Git/terminales/gestores resuelto a **launchers verificados** (tres rutas en §8); config `probeTimeoutMs`, `iconTimeoutMs`, `launchWatchMs`, las tres **required**; con `SSH_CONNECTION` o `SSH_TTY` no vacías la lista queda vacía y el header oculta Open In; resolución lazy, una vez por proceso. `dsh-plugin-package-inventory-deepseek`: campo de wire `dsh_plugin_packages` (v1, pares `{name, version}`) como **provider metadata** — no entra en mensajes, system prompt ni esquemas, así que **no consume tokens de entrada**. `dsh-chunked-list`: `appendChunkedList`, `iterateChunkedList`, `chunkedListSchema`; lista vacía = `undefined`, chunks de hasta **64** valores, iteración O(N). `dsh-deque`: `Deque<T>` con `size`, `pushBack`, `pushFront`, `popFront`; cero dependencias, sin política de capacidad. `dsh-brand`: `brandString<T>()` / `brandNumber<T>()` con `Branded<B>` / `BrandedNumber<B>`; solo cambian el tipo estático y **no validan en runtime**.

---

## 12. Notas por paquete de UI (resumen operativo)

- **ui-layout** — `AppFrame` de tres columnas. Sidebar 264–420 px (280 por defecto, carril de 56 px); por debajo de 1024 px colapsa solo. Panel derecho: abre al 45 % del viewport, retiene píxeles con tope 70 %; para proteger 400 px al centro lo reduce a 300 px y luego reporta falta de espacio para que su ocupante lo cierre. `ctx.layout`: `selectPanel(id)`, `toggleSidebar`, `openRightbar(track, fullscreen)`, `closeRightbar`. Un registro declara **cuatro slots hijos**. La geometría es transitoria: recargar restaura sidebar por defecto y panel derecho oculto.
- **ui-sidebar** — asientos `sidebar.brand.mark`, `sidebar.brand.name`, `sidebar.workspaces`, `sidebar.panellist`, `sidebar.settings`. Badge de build `version[-commit][-dirty]` con `DSH_CLIENT_VERSION`, `DSH_CLIENT_COMMIT_HASH` (7 chars) y `DSH_CLIENT_GIT_DIRTY=true`.
- **ui-sidebar-right** — una superficie de docking por sesión, presentaciones `push` (defecto) y `fullscreen`. `ctx.sidebarRight` (`openResource`, `openTab`, `close`, `active`, `isExpanded`, `toggleExpanded`, `focus`, `split`, `float`, `dock`; `_undo`/`_redo` son `@internal`) y `ctx.sidebarRightTabs`. Estado **solo memoria**; apertura por debajo de 768 px usa fullscreen; máximo dos paneles con divisores 20–80 %.
- **ui-sidebar-files** — id `@deepseek-ai/dsh-client-ui-sidebar-files`, kind `files`, band `builtin`, sin `patterns`. Solo listado: sin búsqueda, filtro, drag-and-drop, rename, menú contextual ni watching; una raíz, sin navegar por encima.
- **ui-sidebar-documentpreview** — id `…-sidebar-documentpreview`, kind `text`, pattern `dsh-resource://file/**`, band `fallback`. HTML en iframe Blob con exactamente `sandbox="allow-scripts"` (**sin** `allow-same-origin`); assets locales: 4 MiB por asset, 32 MiB total, 64 assets. «Preview, not editing».
- **ui-conversation** — registros `UiConversation.events` (Definitions) y `UiConversation.views` (builders); ambos rechazan claves duplicadas, preservan orden, devuelven disposers idempotentes y reconstruyen bindings. Selección de vista determinista: gana la persistida, si no `chat`, si no nada (nunca la primera registrada). Ocupa `main`/`conversation`; provee `ctx.uiConversation`, `ctx.uiSession.provide()` y las props `useConversation`, `useInput`, `inputActions`.
- **ui-chat** — target Chat. Fila de system prompt colapsada por `system/message` no vacío; fila de uso solo con contabilidad exacta; footer de acciones 20 px bajo el contenido previo. Preferencia `Normal`/`Compact` en el namespace **`ui-chat`** (`Compact` por defecto).
- **ui-tool** — views built-in: fallback genérico, shell/pwsh, read, read_image, write/edit, `str_replace_editor` `create`/`str_replace` en running, grep/glob, web, todo, question y Code Dispatch. Contrato DOM: `data-chat-anchor-key="call:<id>"` y `data-chat-call-id`.
- **ui-renderer** — `mount(container)` instala el slot renderer, hidrata el DOM de boot, renderiza antes del siguiente paint y devuelve un disposer. El primer frame **espera a todas las entradas**; sin Suspense ni lazy loading por entrada.
- **ui-settings / -general** — `ctx.settingsScope.bind(spec)` con `set`, `unset` y `mutate` (operaciones ordenadas atómicas), cada escritura cercada por `expectedRevision`. General **no tiene filas integradas**. En páginas non-loopback el scope arranca `unavailable`.
- **ui-settings-models** — `settings.models.provider-card` (keyed) y `settings.models.footer` (list); API key write-only vía `credentials.set`; `llm/discoverModels` para «Fetch available models»; solo rutas pi-ai son declarables a mano; reasoning effort deliberadamente no editable.
- **ui-settings-plugins / -plugin-inventory** — `settings.plugins.tab` (root list) y el keyed `settings.plugin.item`; las pestañas siguen `order`, las tarjetas el orden de registro; el inventario es **read-only** y lee `pluginInventory/list` perezosamente en la primera selección.
- **ui-theme** — ver §6. **ui-trajectory** — ledger turn-aware en el anillo `conversation.view`; virtualiza 50 target Nodes iniciales; los registros en vuelo no inventan tiempo. **ui-jobs** — popover read-only, **sin RPC**, sobre el mirror `jobsBySession`; badge = `running` + `stopping`. **ui-goal** — `GoalBar` en `conversation.input.dock`; mutaciones `goals/*` con CAS. **ui-plan** — chip en el asiento **single** `conversation.input.plan`; el verbo `exitPlanMode` ejecuta `/plan off` por `ctx.remote.commands.execute`. **ui-skill** — registra el wire name `skill` en `tool.call.toolview` y la fuente `/`; «Text is the truth».
- **ui-subagent** — catálogo de conversaciones, continuación y fuente `@`; dirección exacta `{parentSessionId, childSessionId, mode}`; el sidebar ordinario omite los subagentes. **ui-workflow-run** — nodo durable en `conversation.chat.node` por replay de `tool-workflow/run-start`; solo llamadas top-level de `dsh-tool-workflow`. **ui-deliverables** — fila «Files changed» y `conversation.chat.turnTail`; apertura nativa por POST autenticado (sin mapeo proceso/ruta → **422**).
- **ui-approval** — solo `allow-once` y `reject`; la política persistente es host-side. **ui-permission-presets** — fila de default en General y picker `/permission` (decoración `popupSelect` con `ctx.commandUi.decorate`); shipped `workspace-write` y `danger-full-access`; `custom` es estado de display. **ui-user-questions** — reclama `conversation.composer`; cancelación `ASK_CANCELLED`. **ui-model-selection** — dos entradas sobre un directorio por sesión (`ctx.modelDirectories`). **ui-agent-preset** — el preset se fija al crear la sesión; solo se crea copiando. **ui-schedule** — read-only en `conversation.session.header.actions` (orden 10); fila deshabilitada en el bundle shipped; `dsh web --patch apps/cli/config/examples/schedule/cordis.yml`.
- **ui-workspace** — huecos `single` `conversation.hero.workspace.directoryFlow` y `sidebar.workspaces.directoryFlow`; 5 Sessions visibles por defecto; búsqueda con debounce **250 ms** y tope **20**; añadir Workspace exige un picker compuesto. **ui-commands** — `CommandUiContract.register(name, spec)` y `decorate(name, spec)`; una command line nunca se degrada a prompt plano; con adjuntos solo procede un comando que declare `input.attachments`, el resto lanza `attachmentsUnsupported`. **ui-input-trigger** — pipeline `/` y `@`; `MenuView` en `conversation.input.overlay` (kind `list`, scope de sesión); core puro en `src/core/`; fuentes solo globales. **ui-attachment** / **ui-open-in-app** (`dsh.open-in-app.choice`) / **ui-cordis** (`sidebar.footer.action`, `tool.view.cordis`) — ver §9 y §11. **ui-brand-official** — solo bajo `DSH_CLIENT_BUILD_PROFILE=official`; el título es `DSH_CLIENT_TITLE`, build-time y **fuera** de slots.

---

## Datos duros

- **Paquetes en el grupo:** 61. **READMEs leídos: 60** (formato `kind: package-reference` con frontmatter `description`; casi todos enlazan `English | [中文](README.zh.md)`).
- **Sin README: 1** — `dsh-web-frontend`. La carpeta existe con `LICENSE`, `package.json` y `dist/`, pero **no** tiene `README.md`; es la única pieza del grupo cuyo contrato no está documentado en el propio paquete. Su `package.json` la describe como entry Vite sobre la librería shell `@deepseek-ai/dsh-client-web`.
- **Ningún README de este grupo contiene:** el puerto `3080`, un listado OpenAPI de endpoints, ni variables de entorno `DSH_*` fuera de hechos de build (`DSH_CLIENT_VERSION`, `DSH_CLIENT_COMMIT_HASH`, `DSH_CLIENT_GIT_DIRTY`, `DSH_CLIENT_BUILD_PROFILE`, `DSH_CLIENT_TITLE`).
- **Bloques de código aportados por los README:** `ui-conversation` (chain `conversation.composer`), `ui-tool` (keyed `tool.call.toolview`), `client-locale` (language pack), `client-resources` (provider de protocolo), `client-file-upload` (YAML + llamada), `host-webserver` y `host-frontend-static` (YAML), `host-open-in-app` (YAML + tabla), `host-directory-picker-auto` (tabla), `host-directory-picker-browse` (tabla), `api-workspace-files` (métodos + config), `chunked-list` y `deque` (TS), `ui-schedule` (`dsh web --patch …`).
- **Slots más útiles para extender la interfaz** (orden recomendado): `tool.call.toolview`, `conversation.input.overlay`, `conversation.composer`, `settings.general.item`, `settings.section`, `settings.plugins.tab`, `settings.plugin.item`, `settings.models.provider-card`, `sidebar.brand.mark` / `sidebar.brand.name`, `conversation.hero.brand.mark`, `sidebar.panellist` + `main`, `sidebar.footer.action`, `conversation.session.header.actions`, `conversation.chat.node`, `conversation.chat.turnTail`, `conversation.view`, `conversation.input.dock`, `conversation.input.plan`, `conversation.input.model`, `sidebar.right.pane.tab` + `.title`, `sidebar.right.tab.document`, `sidebar.workspaces` y los dos huecos `directoryFlow`.
- **Endpoints exactos:** `/api`, `/api/remote.mux`, `GET|HEAD /api/file?path=<absolute path>`, `/plugins`, `/plugins/??...&rev=...`, `/plugins/events`, `GET /open-in-app/apps`, `GET /open-in-app/icon/<id>`, `POST /open-in-app/open`, evento `webserver/index-inject`.
- **Comandos exactos:** `pnpm run dev:web`, `pnpm run build` (requisito de bundles cliente), `dsh web --patch apps/cli/config/examples/schedule/cordis.yml`.
