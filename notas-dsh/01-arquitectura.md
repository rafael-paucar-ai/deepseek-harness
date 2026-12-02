# Notas de referencia — DSH: arquitectura, arranque, perfiles y CLI

Grupo: 32 READMEs (31 paquetes del árbol anidado + el README del CLI). Fuente exclusiva: los `README.md` oficiales en inglés. Lo ausente se marca **no consta en el README**.
Rutas: `C:\Users\User\AppData\Roaming\npm\node_modules\@deepseek-ai\dsh\README.md` (CLI) y `C:\Users\User\AppData\Roaming\npm\node_modules\@deepseek-ai\dsh\node_modules\@deepseek-ai\` (239 paquetes).

## 1. `dsh` — el launcher

`dsh` es **el único lanzador de aplicación Node soportado**: "profiles are ordered stacks of plugin-bundle patch layers under the user's own overrides. SDK and ACP are profiles, not separate public bins." No hay bins públicos separados para SDK/ACP. `src/args.ts` posee la gramática de comandos; `src/bin.ts` carga **solo** el runner seleccionado. Comandos inválidos, opciones de otro modo, errores de config y fallos de arranque **salen con código ≠ 0**.

| Comando | Propósito |
|---|---|
| `dsh --profile <name>` | Arranca el perfil bajo `$DSH_HOME/profiles/<name>`. |
| `dsh --profile <name> --from-default-profile <template>` | Crea un perfil propio desde una plantilla enviada y lo arranca. |
| `dsh --profile acp` | Sirve clientes de automatización por ACP stdio hasta desconexión. |
| `dsh --profile headless "job"` | Una sesión persistida nueva, imprime la respuesta final y sale. |
| `dsh --profile sdk` | Sirve clientes SDK por JSON-RPC stdio hasta apagado/desconexión. |
| `dsh --profile sdk-minimal` | Igual, con el árbol de agente mínimo independiente. |
| `dsh web` | Alias de `--profile web`. |
| `dsh plugin --profile <name> <pnpm args>` | Gestiona plugins del perfil reenviando a pnpm en el directorio del perfil. |

- El directorio de invocación es la **raíz de workspace por defecto**. Los perfiles `web`, `headless`, `sdk`, `sdk-minimal` y `acp` **se auto-inicializan en el primer uso**.
- **`desktop` NO es un modo de entrada**: está reservado al perfil propiedad de Electron y "the CLI rejects boot, config-dump, and plugin-management requests for it". El README **no documenta** ningún `dsh --profile desktop`.
- Split launcher/app: **el primer token que el launcher no reconoce inicia los argumentos de la app**. Por eso "`--patch` placed after an app flag belongs to the app", y "the launcher's parser consumes one `--`, so an app argument that must survive as a literal `--` needs `-- --`".
- Flags del launcher que **sí constan**: `--profile <name>`, `--from-default-profile <template>`, `--patch <file>`, `--dump-default-config`, `--dump-config`, `--help`. Los `--dump-*` inspeccionan el árbol compuesto **sin arrancarlo**, con expresiones `!!js` verbatim y comentarios de procedencia por archivo fuente, como un único YAML cargable; **no se promete estabilidad byte a byte** entre versiones.

```sh
dsh --profile web --port 8080       # --port belongs to the web app
dsh --profile tui --resume <id>     # example, assuming the tui profile is installed
dsh --profile headless "run the tests"
dsh --profile web --help            # the web app's flags, not the launcher's
dsh --help                          # the launcher's own help
```

### Precedencia de capas de parche (el dato mejor corroborado del grupo)

El árbol se compone **sobre una raíz vacía**, en este orden exacto:

```
1. el parche de cada bundle, en el orden de `dsh.profile.bundles`
2. el `cordis.patch.yml` del propio perfil
3. el `cordis.patch.yml` de nivel home:  $DSH_HOME/cordis.patch.yml
4. los overlays `--patch`
```

- Un parche **reemplaza el `config` completo** de la fila objetivo; **no hace deep-merge**: "your override must restate every setting you want to keep; nothing merges automatically." Capas posteriores y el patch de usuario sobrescriben filas **por `id`**, *last write wins* por fila.
- Un parche que nombra una entrada inexistente **avisa por stderr**; un archivo **vacío o solo con comentarios hace fallar el arranque** — se desactiva con `[]`.
- En filas `insert` (y grupos anidados) los nombres aceptan rutas absolutas, URLs `file:` o especificadores de paquete; rutas absolutas y `./`/`../` relativas al parche se convierten a URLs `file:`. Las aserciones sobre entradas existentes y los `config` de reemplazo **quedan literales**.
- Bundles: se resuelven **primero desde la instalación de dsh** (`@deepseek-ai/dsh-base`, `dsh-web-app`, `dsh-headless`, `dsh-sdk-app`, `dsh-sdk-minimal`, `dsh-acp-app`) y **después desde el `node_modules` del perfil**, donde pnpm instala plugins fuera de árbol. Un bundle ausente o sin declaración de parche **falla el arranque de forma ruidosa**.
- Overlays opcionales (webhooks GitHub, Schedule local de sesión, MCP de memoria, herramientas Cordis runtime) viven en `config/examples/` y **nunca forman parte de un perfil por defecto**. Desarrollo: `pnpm run build`, luego `pnpm dsh <args...>`.

## 2. Perfiles y bundles

### `dsh-app-boot` — librería de arranque compartida

Carga capas de entorno, compone bundles y parches, arranca cada plugin y devuelve la app viva **o identifica el plugin fallido y la causa**. En **modo replay** arranca el `cordis.snapshot.yml` hermano. El fallo **nunca es silencioso**: una línea etiquetada nombra plugin y etapa, el contexto se desmonta **antes** de reportar, y las etapas se distinguen (`host preparation failed` si `prepare` lanzó antes de montar nada, frente a `plugin tree failed to load`).

```text
installFailLoud('dsh')
const ctx = await boot('dsh', resolveConfigPath(argv[2], process.env.DSH_SNAPSHOT))
```

Un perfil vive en **`$DSH_HOME/profiles/<name>`** y combina bundles, su `cordis.patch.yml` y `patchReload: live | startup`:

- Política omitida ⇒ **`live` histórico** para perfiles personalizados. La plantilla **`web` usa live reload**; las **demás plantillas solo aplican parches al arranque**. `sdk-minimal` nombra **solo su bundle independiente**.
- Perfil `live`: vigila **ambos** patches de usuario; una edición válida recompone sin reinicio, una rechazada deja viva la última app buena. Un perfil `startup` **no instala esos watchers ni el fallback HMR de solo-observación del launcher**.
- Proyectos npm propiedad de la aplicación (p. ej. el perfil reservado Desktop) usan `loadProfileDirectory` para cargar un directorio ya inicializado sin exponerlo al lookup del CLI.
- Preferencias de máquina en el Harness home: **`.env`** (el del directorio de invocación **supera** al del Harness home; ambos **por debajo** del entorno heredado). Variables que deciden el arranque (`PATH`, `DSH_*`, `XDG_*` y similares) **se rechazan desde archivos**: hay que exportarlas. Los cuatro proxies (`HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY`) **solo desde el archivo del Harness home**. Y **`cordis.patch.yml`**, aplicado tras cada capa de bundle (primero el del perfil, luego el de home, que por tanto lo supera).
- Limitaciones: los especificadores de paquete desnudos dependen de interioridades del Loader; el replay es **específico del basename** (solo `cordis.yml`/`cordis.yaml` mapea al `cordis.snapshot.yml` hermano); el descubrimiento de entorno es **de alcance de lanzamiento** (no busca padres ni sigue un workspace elegido después).

### `dsh-base` — el núcleo compartido

Toda superficie `dsh --profile` respaldada por base corre sobre `dsh-base`: **comparten conexión de modelo, conjunto completo de herramientas, historial durable y defaults de seguridad de workspace**. `sdk-minimal` **deliberadamente NO lo usa**.

```json
{ "name": "my-profile", "private": true,
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base"] } } }
```

```sh
dsh --profile my-profile "your task"
dsh plugin --profile <name> add <package>
```

- Entrega: conexión a modelo DeepSeek, herramientas completas (edición, shell, búsqueda web, fetch HTTP(S) público, subagentes, tareas y objetivos), sesiones durables que sobreviven reinicios, y la política por defecto que **confina escrituras al workspace** y pregunta antes de acciones riesgosas. El web fetch corre **sin aprobación por llamada** y su proveedor rechaza destinos no públicos.
- Edición por defecto: `read`, `write`, `edit`; `str_replace_editor` es opt-in:

```yaml
- insert:
    - id: tool-str-replace-editor
      name: '@deepseek-ai/dsh-tool-str-replace-editor'
      config: { maxOutputChars: 16000 }
```

- **Shell por plataforma**: macOS/Linux obtienen bash, Windows los gemelos PowerShell, de modo que **exactamente un stack de shell está disponible por máquina**. Gating por fila: `bash-sandbox` y `tool-bash` llevan `disabled: !!js process.platform === 'win32'`; `pwsh-sandbox` y `tool-pwsh` montan solo en win32. Un host Windows que prefiera PowerShell sin confinar puede cambiar las filas, pero **debe desactivar ambas filas PowerShell y reactivar ambas bash, o el perfil falla al cargar**.
- **Montar `dsh-fs-local` junto a `fs-sandbox` dobla el registro de `ctx.fs` y falla el perfil.** OTel de sesión por defecto `FEEDBACK_ONLY` para todos, incluido `deepseek-official`; `DISABLED` impide la captura.
- Windows: grants temporales son **subdirectorios privados por sesión** (`<temp>\dsh-<hash>`, con TMP/TEMP reescritos para hijos confinados); `read-only` no concede nada.

## 3. Modos de entrada en detalle

### `dsh-web-app` — GUI de navegador

```sh
dsh --profile web
dsh --profile web --no-open --port 8080
```

- Al arrancar se ve una línea **`dsh web:`** cuya URL raíz lleva un **token de proceso fresco**; salvo `--no-open` o SSH, el navegador abre esa URL, recibe una **cookie firmada** y redirige a la raíz limpia. Si el frontend no está construido el arranque se detiene con pista de build (`pnpm run build` en un checkout); si el navegador no abre, se imprime un diagnóstico **sin credenciales** en stderr y el servidor sigue.
- Flags del app: `--host`, `--port`, `--trusted-host`, `--no-open`, `--help`.
- Campos: `openBrowser` (`true`), `printUrl` (`true`), `surfaceContext` (`true` — contexto de orientación GUI al agente y `DSH_WEB_URL` para sus comandos de shell), `trustedHosts` (`[]`).
- **`--host 0.0.0.0` se rechaza al arrancar por seguridad**; por defecto la GUI acepta conexiones **solo desde esta máquina**. Las direcciones LAN se muestrean **una vez al arrancar** (un cambio de red no se re-anuncia).
- En SSH la URL se imprime pero el navegador no se abre. Cada sesión de navegador **compone su propio agente** desde los presets enviados (por defecto `standard`); se añaden presets propios bajo `$DSH_HOME/.agent-presets`. `BROWSER` **solo puede venir del entorno**; un `.env` descubierto no puede fijarlo.
- Puerto por defecto del servidor web, según el ejemplo de `dsh-cmdline`:

```yaml
- id: webserver
  name: '@deepseek-ai/dsh-host-webserver'
  inject: [webStartup]
  config:
    host: !!js ctx.webStartup.host ?? '127.0.0.1'
    port: !!js ctx.webStartup.port ?? 3080
```

### `dsh-headless` — una tarea, sin GUI

Abre **ningún puerto**, no deja nada corriendo, **una tarea por invocación**, sin seguimiento interactivo. **Salida 0** si la tarea se completó, **1** si abortó o falló; un `turn/end` final completado sale 0 y cualquier otro desenlace sale 1. Streamea deltas no vacías de razonamiento a **stderr** bajo `dsh: reasoning:`; un fallo imprime `dsh: <code>: <message>` en stderr. Tarea ausente o en blanco es **error de uso** (no corre nada, sale 1); ajuste único `task` (requerido). Flujo: espera la app completa (`ctx.get('loader')?.await()`), lee `agentDefaultModel`, crea **un Agent persistido nuevo** y envía la tarea como mensaje de usuario ordinario. Un run sin mensaje de asistente imprime stdout vacío y sale 1. **Debe lanzarse vía `dsh`**: arrancarlo de otra forma falla, porque solo el launcher puede pedir la salida del proceso. Sin heartbeat pre-token; el razonamiento entra en logs de stderr (posible salida sensible).

### `dsh-sdk-app` / `dsh-sdk-minimal`

`dsh-sdk-app` es el bundle sobre `dsh-base`; monta un proveedor de comandos **de cero opciones** y arranca `dsh-sdk-jsonrpc-server` **solo tras aceptar la invocación**, por lo que `dsh --profile sdk --help` **escribe ayuda y sale sin reclamar stdin/stdout**. Config `profile` (por defecto `sdk`). `DSH_MAX_TOKENS_AS_SUCCESS`: sin definir o `true` reporta la finalización por límite de tokens de un subagente como aceptada, `false` como error. **stdout reservado a frames JSON-RPC delimitados por salto de línea.** Desactiva títulos de sesión generados por modelo (el SDK no expone superficie de título); quedan títulos de reserva deterministas. El perfil enviado usa `patchReload: startup` ⇒ **cambios de config requieren reinicio**.

`dsh-sdk-minimal` es un **árbol Cordis completo e independiente** que excluye `dsh-base`, Web, settings, credenciales gestionadas, telemetría, compactación, herramientas de filesystem, instrucciones de workspace, skills, jobs y subagentes.

```sh
export DSH_HOME=/absolute/path/to/example-dsh-home
dsh --profile sdk-minimal
dsh plugin --profile sdk-minimal
```

- Variables: `DSH_HOME`, `DSH_CONTEXT_WINDOW` (capacidad de reserva para un modelo ausente del catálogo asesor), `DSH_SYSTEM_PROMPT` (reemplaza la persona), `DEEPSEEK_API_KEY`. La **petición de inicialización del SDK es la única selección de modelo** y supera los defaults de entorno.
- Persiste sesiones como **JSONL sin comprimir bajo `$DSH_HOME/sessions`**.
- Monta **exactamente un stack de shell persistente**: Bash en Linux/macOS, PowerShell en Windows, con **timeout de 300 segundos** y **un terminal con propietario de alcance**; las filas de la otra plataforma quedan desactivadas.
- **Política `danger-full-access`**: el shell puede modificar cualquier ruta disponible al proceso. Solo con workspace aislado. Herramienta anunciada: solo `bash`/`pwsh`. Persona: `DSH_SYSTEM_PROMPT` o `You are a helpful software engineer assistant.`

### ACP — `dsh-acp` + `dsh-acp-app`

`dsh-acp-app` es el bundle sobre `dsh-base`; su parche fija persona de agente de código y **ruta de modelo por defecto**, y arranca `dsh-acp` solo tras aceptar la invocación (`dsh --profile acp --help` escribe ayuda y sale sin reclamar stdin/stdout). Arranque: `pnpm dsh --profile acp`.

```yaml
- name: '@deepseek-ai/dsh-acp'
  config:
    provider: deepseek-official
    model: deepseek-v4-pro
```

- **La fila enviada crea sesiones con `deepseek-official` y `deepseek-v4-flash`**; un parche posterior puede reemplazar el `config` completo de esa fila. Config: `provider`, `model`, `sessionListPageSize` (por defecto `100`, máximo de resúmenes en una página de `session/list`).
- **stdout reservado a frames JSON-RPC de ACP.** Desactiva títulos generados por modelo (ACP no expone superficie de título). Perfil enviado con `patchReload: startup`. El cierre de conexión ACP, SIGINT y SIGTERM drenan agentes del puente y árbol raíz antes de salir.
- Superficie ACP v1: `initialize`, `authenticate` (éxito inmediato; **el servidor no exige autenticación**), `session/new`, `session/list`, `session/resume`, `session/close`, `session/set_config_option`, `session/prompt`, `session/cancel` / `$/cancel_request`, `session/update`, `session/request_permission`.
- **No soportado**: `session/load`, borrado, fork, directorios adicionales, MCP por SSE o transporte ACP, modos, comandos, planes, terminales, operaciones de filesystem del cliente, elicitación. Imágenes de prompt: solo PNG/JPEG/WebP/GIF, con almacén durable de adjuntos y ruta capaz de imagen. Solo herramientas MCP.
- Flujo: inicializar, crear sesión con `cwd` absoluto y MCP stdio/HTTP opcionales, elegir `model` o `reasoning_effort` anunciado, prompt, `session/close`. Otro proceso puede usar `session/list` y `session/resume` contra la misma raíz de persistencia; resume **reconecta las declaraciones MCP de esa petición y no reproduce historial**.

### `dsh-cmdline` — el traspaso launcher→app

El launcher expone `ctx.cmdlineArgs` (argumentos internos; **instantánea inmutable** que **nunca se consume ni cambia** — `dsh --profile tui --resume abc` da `['--resume', 'abc']`), `ctx.appExit` (pide salir tras apagarse el árbol, cableado al controlador de apagado) y `ctx.appReady` (señal de arranque exitoso, confirmada solo tras el árbol Loader y la configuración del launcher). `exitOnStdinEnd(ctx, label)` liga el EOF de una app stdio arrancada con éxito a `ctx.appExit(0)`; nunca lee ni reanuda stdin.
**Los flags ganan a los valores de config**: el valor escrito junto a una expresión `!!js` es el *fallback*. La resolución ocurre **una vez al arranque**, después del parser, así que un flag nunca se reajusta por una recarga posterior. Un parche que reemplaza el `config` completo de una fila **pierde sus expresiones** — conservar la expresión es lo que mantiene ganando al flag.

```yaml
- id: web-startup
  name: '@deepseek-ai/dsh-web-app/startup'
```

## 4. Protocolo SDK (host/cliente)

`dsh-sdk-protocol` es el cable: un mensaje JSON-RPC 2.0 por línea terminada en `\n`. Un frame con `id` **y** `method` es petición; `id` solo es respuesta; `method` solo es notificación; **las líneas malformadas se ignoran**. Peticiones sin handler responden `-32601`, fallos del handler `-32603`, y las respuestas de error rechazan la pendiente con `JsonRpcResponseError`, preservando `code` y `data`. `start()` adjunta listeners; `close()` los separa y rechaza pendientes **sin destruir los flujos**.

| Dirección | Método | Payload |
|---|---|---|
| client→server | `initialize` | `InitializeParams` → `InitializeResult` |
| client→server | `session/prompt` | `SessionPromptParams` → `SessionPromptResult` (recibo de encolado) |
| client→server | `shutdown` | sin params → `{}` |
| server→client | `session.event` | `SessionEventNotification` (cada sesión, sin filtrar) |
| server→client | `session.status` | `SessionStatusNotification` (`running`/`idle` de todo el agente) |
| server→client | `subagent.started` | `SubagentStartedNotification` |
| server→client | `subagent.finished` | `SubagentFinishedNotification` (solo runs in-process) |

- `SessionPromptResult.messageId` identifica el **mensaje de usuario encolado**; **no** un mensaje de asistente posterior, el fin de turno ni un resultado de prompt. `SdkEncodedImageBlock { type: "image", data, mimeType }` se convierte en referencias durables antes de encolar. `InitializeParams.maxTokens` es un entero seguro positivo opcional que limita la salida de cada modelo de conversación para agentes creados por SDK y sus descendientes in-process.
- `serverInfo.name` es **estable en cable**: `deepseek-harness-sdk-runtime`. **Sin negociación de versión**: el handshake solo lleva `serverInfo.version` (`0.0.1`, **no validado por los clientes**); postura pre-release, sin promesa de compatibilidad. **Sin cancelación ni cierre de sesión**: un cliente abandona un turno cerrando el proceso. Las peticiones servidor→cliente son **capacidad muerta**: el transporte las soporta, el servidor nunca envía una.
- `dsh-sdk-jsonrpc-server` sirve el protocolo sobre stdio: **una sesión por `sessionId`**, encola prompts y hace streaming de cada evento de sesión y transición de estado. Montado como plugin `jsonrpc`; necesita el servicio `agents`. Config: `maxTokensAsSuccess` (por defecto `false`).
- **stdout es el protocolo**: solo frames JSON-RPC, así que el despliegue **no debe componer un logger de stdout**. Un adaptador registrado gana la ruta; una ruta `deepseek-official` sin propietario monta el adaptador DeepSeek; **cualquier otro proveedor sin propietario falla la inicialización**.
- `initialize` es la **frontera de readiness** (espera a que el árbol se asiente antes de responder) y `session/prompt` **rechaza hasta que un `initialize` haya completado con éxito**. `shutdown` vacía la respuesta, desmonta el contexto raíz y **sale 0**; EOF y señales pertenecen al bin de la app. Descargar solo este plugin detiene el servicio **sin salir del proceso**. Limitaciones: sin cierre por sesión ni cancelación de prompt, sin resultado por prompt; la pureza de stdout la impone el despliegue.

## 5. Modelo de plugins Cordis

**`cordis`** es un framework TypeScript de plugins con inyección explícita, servicios con alcance, limpieza gestionada por ciclo de vida y carga opcional guiada por config. **ESM-first**; el scaffolder requiere **Node 22+**. `new Context()` crea el contenedor raíz; `ctx.plugin()` arranca un plugin y devuelve un `Fiber`; `inject` declara servicios requeridos; **efectos, listeners y servicios se eliminan al disponerse su fiber propietario**.

```ts
const root = new Context()
await root.plugin(Counter)
await root.plugin(greeter)
root.emit('app/ready', 'started')
await root.fiber.dispose()
```

Paquetes oficiales: `cordis`, `create-cordis`, `@cordisjs/plugin-loader`, `-include`, `-group`, `-hmr`, `-logger-console`, `-timer`, `@cordisjs/utils`.

- **`cordis-plugin-loader`** posee un `EntryTree`, importa módulos por nombre, aplica config y mantiene el grafo sincronizado. Opciones de entrada: `id` (estable), `name` (especificador de módulo), `config`, `group` (el `config` es lista de entradas hijas), `disabled` (detiene e impide arrancar), `inject`. API: `loader.create`, `loader.update`, `loader.remove`, `loader.resolve` (ids anidados `a:b`), `loader.resolveGroup`, `loader.await`, `loader.locate(fiber?)`.

```ts
await root.plugin(Loader, { baseUrl: import.meta.url })
const id = await root.loader.create({ name: './plugins/example', config: { enabled: true } })
await root.loader.await()
root.loader.update(id, { config: { enabled: false } })
```

- **`cordis-plugin-include`** es el árbol respaldado por archivo: lee YAML o JSON, lo vuelve entradas del loader y **escribe las actualizaciones de vuelta** si el archivo es escribible. Config: `path` (resuelto desde `ctx.baseUrl`), `initial` (lista escrita cuando el archivo falta), `patches` (parches de runtime aplicados tras leer), `enableLogs`. **Los parches pueden insertar entradas o sobrescribir campos en entradas con `id` coincidente.**
- **`cordis-plugin-group`**: los grupos **siempre se consideran habilitados**, pero **deshabilitar un grupo impide que corran sus hijos**. Ids anidados con separador `:` (`tools:logger`). Re-exporta el `Group` de `@cordisjs/plugin-loader`. Nota de `dsh-app-boot`: `mountRootInclude` registra `cordis:include` y `cordis:group` como builtins del Loader; **una fila de grupo da un único realm `isolate` a un proveedor y sus consumidores juntos**, y un preset de agente fuera de este workspace **no puede resolver `@deepseek-ai/cordis-plugin-group` por nombre**.

```yaml
- id: tools
  name: '@cordisjs/plugin-group'
  group: true
  config:
    - id: logger
      name: '@cordisjs/plugin-logger-console'
```

- **`cordis-plugin-hmr`** vigila fuentes, traza el grafo de módulos de Node, limpia cachés afectadas y **recarga solo las entradas que dependen de archivos de aplicación cambiados**; cambios en dependencias de framework caen a `loader.exit()`. Requiere `@cordisjs/plugin-loader`, `@cordisjs/plugin-timer` y un runtime con el module loader interno de Node (**lanza si el servicio loader no lo tiene**). Config: `base` (desde `ctx.baseUrl`), `root` (raíces Chokidar, por defecto `['.']`), `ignored` (patrones picomatch), `debounce` (ms). Eventos: `hmr/change` y `hmr/reload`. En Windows los watches canonicalizan el directorio base existente antes de abrir Chokidar, para que el backend nativo reciba **una sola grafía de filesystem** aunque Windows dé un alias 8.3.
- **`cordis-plugin-timer`**: handles registrados en la fiber actual, limpiados al disponerse el plugin creador. `ctx.timeout(callback, delay)` / `ctx.timeout(delay)` (promesa), `ctx.interval(callback, delay)` / `ctx.interval(delay)` (async iterator), `ctx.throttle(callback, delay, noTrailing?)` y `ctx.debounce(callback, delay)` (ambos con `.dispose()`). `ctx.setTimeout()` y `ctx.setInterval()` son **alias deprecados**.

## 6. `cosmokit` y `schemastery`

- **`cosmokit`** — "A collection of common utilities." `npm install cosmokit` / `import cosmokit from 'cosmokit'`; en Deno `npm:cosmokit@latest`. **No documenta la lista de utilidades.**
- **`schemastery`** — "Type Driven Schema Validator", el validador que usa `dsh-settings`. Tipos: `any`, `never`, `const`, `number`, `string`, `boolean`, `is`, `array`, `dict`, `tuple`, `object`, `union`, `intersect`, `transform`. Métodos: `required()`, `default(value)`, `description(text)`, `simplify(value)`. **`default` y `required` son mutuamente excluyentes.** Opciones de validación (2.º argumento): `autofix`, `ignore`, `path`. Shorthands: `undefined`→`any()`, `String`→`string()`, `Number`→`number()`, `Boolean`→`boolean()`, `1`→`const(1)`, `Date`→`is(Date)`; `Schema.from()` infiere. Extensible con `Schema.extend(type, resolve)`; serializable (`new Schema(JSON.parse(JSON.stringify(s)))`); expone la propiedad Standard Schema `~standard`.

## 7. Typert: reflexión de tipos y RPC host/cliente

- **`dsh-typert-protocol`** permite a paquetes de negocio **exponer métodos Host a clientes Remote**: `@Remote` (o `@RemoteScope` para receptores con alcance), binding del servicio a un namespace de cable, y asociación de objetos Host y Contexts con identidades de cable vía mapas extensibles por merge. **No registra servicio Cordis ni ejecuta análisis TypeScript**; solo declara tipos y marcadores. Cancelación cooperativa: `signal: AbortSignal` como **último parámetro**, inyectado, nunca parámetro JSON ni campo de lookup.

```text
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'

export class GoalService extends TypertRemoteService {
  @Remote
  async create(agentId: string, objective: string): Promise<GoalResult> { ... }
}
```

- **Errores**: una sola clase `RemoteError` con código estable `<domain>/<reason>` y detalles tipados; códigos universales `gateway/bad-request`, `gateway/cancelled`, `gateway/internal`. El llamador discrimina **por `code`, nunca por `instanceof`**; `remoteErrorOf(value)` lee un marcador estructural, no la cadena de prototipos.
- El ensamblado Host extiende `TypertRemoteEventSelection`, lo que **estrecha el conjunto de claves de `ctx.remote.$on`**; `TypertClientRemote` expone solo `$mount()` y `$on()`. Limitaciones: los marcadores solo guardan nombre de método y modo de invocación; los decoradores aceptan solo métodos de instancia públicos no estáticos con nombre string, y el modo fuente no representa firmas sobrecargadas, desestructuradas, con default o rest.
- **`dsh-typert-registry`** hace consultables los artefactos generados: reflexión por paquete, esquemas Zod vivos y descriptores de invocación Remote. **Sin configuración** (`- name: '@deepseek-ai/dsh-typert-registry'`). Claves: `<package>#<face>` (reflexión), `<package>#<name>` (esquemas), `<namespace>/<method>` (endpoints). Lectura: `get(key)`, `resolve(key)`, `list(filter?)`, `getPackage(name, face?)`, `listPackages(filter?)`, `toJSONSchema(key)` (**sin caché**); `resolve()` distingue clave malformada, paquete ausente y paquete sin esquema bajo ese nombre. **Duplicados de identidad paquete-cara, clave de esquema, id de invocación o endpoint rechazan el lote completo antes de comprometer nada.** Sub-registros: `ctx.typert.local` (con historial `hasSeen()` para el fallback en modo fuente), `.remotes`, `.lookups`, `.contexts` (`registerHost()`, `configureHost()`, `registerClient()`), cada uno publicando `TypertRegistryChange`. Limitación: **las claves de esquema omiten la cara**, así que esquemas homónimos de ambas caras en un mismo contexto se rechazan como duplicados.
- **`dsh-typert-loader`**: con este plugin montado, **cada paquete que monta en una composición Loader contribuye automáticamente su reflexión Typert generada y sus esquemas**, y los retira al desmontarse; los paquetes sin la exportación generada **se omiten en silencio**. Config `packages` (por defecto `[]`) para plugins anidados tras otra entrada Loader, cada uno resoluble desde el árbol de config y con export `./typert`. Es **solo Node** y necesita el ancla de resolución del árbol de config. `validateTypertManifest()` exige que el manifiesto nombre el paquete que lo exporta, lleve cara `host`, contenga instancias **zod v4** y registros bien formados; los descriptores de invocación deben usar **codecs estrictos**. **Los veredictos y manifiestos se cachean de por vida del proceso**: añadir un `./typert` exige reinicio. Solo cara host.

```yaml
- name: '@deepseek-ai/dsh-typert-registry'
- name: '@deepseek-ai/dsh-typert-loader'
```

## 8. `dsh-scope` — registro con alcance por agente/grupo

Da a cada agente o grupo un conjunto de contribuciones aislado con tiempo de vida compartido. Los hijos heredan contribuciones de ancestros, **ganando la definición más cercana**; los ancestros pueden observar actividad de descendientes; **ninguna relación funciona a la inversa**. Disponer un alcance elimina todo lo que posee.

```text
const scope = createScope(ctx, agent)
scope.ctx.on('agent/status', ({ agent, status }) => track(agent, status))
await scope.dispose()   // unwinds every registration made through scope.ctx
```

- `scopeTarget(base, key)` construye el portador opaco de despacho: **listeners sin etiqueta siguen globales**, uno etiquetado con `key` recibe eventos de esa clave y sus descendientes. Para autores de registros: `ScopedLayers`, `NamedEntries`, `AnonymousEntries` (una capa global *eager* más capas de alcance exacto perezosas; **las lecturas nunca crean capas**).
- **Una relación gobierna ambas direcciones**: la vista hereda hacia ABAJO, la admisión de eventos hacia ARRIBA. El binding es **único** (clave con padre ya asignado lanza) y **rechaza ciclos**; `scopeChainOf` devuelve `[key, parent, …]`, más cercano primero.
- **No es sandbox ni frontera de autoridad**: es para plugins confiables del mismo proceso, y entregar un contexto con alcance entrega también la API de resolución de servicios del plugin que lo acuñó. **Solo las APIs conscientes del alcance aíslan estado**: un servicio Cordis arbitrario sigue siendo global al contexto solo por llamarse desde un contexto con alcance.

## 9. `dsh-invariants` — invariantes en runtime

Cualquier paquete puede enviar un compañero `./invariant` que verifica sus **propias relaciones durables** (streams de eventos autoritativos y snapshots mutables). **Cargar el servicio solo no instala ninguna comprobación.** Campos: `enabled` (`true`), `package_allowlist` (`[]`), `package_blocklist` (`[]`). Patrones = **fuentes de regex JavaScript sensibles a mayúsculas**, sin anclar salvo `^`/`$`; una entrada inválida, en blanco o duplicada **falla el arranque del servicio**; un match de blocklist **supera** a uno de allowlist. Una violación lanza `InvariantError` con **código estable `INVARIANT`**, el `packageName` npm completo del propietario y mensaje `invariant violated by "<package>": …`.
**`dsh-base` omite deliberadamente el diagnóstico en runtime**; `dsh-sdk-minimal` monta el registro con cuatro compañeros núcleo (`dsh-session`, `dsh-agent`, `dsh-scope`, `dsh-agent-loop`). Limitaciones: los filtros se compilan una vez al arranque (cambiarlos exige recarga del plugin); los compañeros *solo-live* no reconstruyen operaciones previas a su recarga; la reconstrucción de peticiones cubre **solo las construidas por el loop**.

## 10. Dónde vive el estado y el entorno

**`dsh-home-paths`**: **precedencia ruta explícita > `$DSH_HOME` > `~/.dsh`, ignorando valores en blanco**. Un `$DSH_HOME` vacío o solo con espacios se trata como **no definido**, así que un override en blanco nunca resuelve el home al cwd. La raíz se muestra **simbólicamente** (home por defecto `~/.dsh`, home configurado `$DSH_HOME`) y **nunca filtra una ruta absoluta de máquina**. `expandHomePath` expande solo `~`, `~/` o `~\` inicial; formas con usuario nombrado como `~alice/...` **pasan sin cambios**. `canonicalizeWatchPath` resuelve por `realpath` el ancestro existente más profundo y restaura el sufijo faltante, permitiendo vigilar algo **antes de que exista** y evitando que Windows trate un ancestro de archivo regular como ausencia o mezcle alias 8.3 con rutas largas.

```ts
import { resolveDshHome, dshHomePath } from '@deepseek-ai/dsh-home-paths'
const home = resolveDshHome()                // configured path, else $DSH_HOME, else ~/.dsh
const settings = dshHomePath('settings')     // join one child onto the resolved home
```

Rutas de estado concretas: **`$DSH_HOME/profiles/<name>`**, **`$DSH_HOME/cordis.patch.yml`**, **`$DSH_HOME/.env`**, **`$DSH_HOME/sessions`** (JSONL), **`$DSH_HOME/.agent-presets`**, **`<harness home>/settings.yaml`**.

**`dsh-launch-environment`** congela valores heredados del proceso, el `.env` del directorio de invocación y el `.env` del Harness home, y devuelve **el valor ganador y su fuente** en orden de confianza fijo. Es inmutable y **se importa como librería, no se monta desde `cordis.yml`**. Orden de confianza (el heredado gana): **entorno de proceso heredado** (lo que pasó el shell lanzador, job de CI o contenedor) → **`<invocation cwd>/.env`** (el proyecto en el que se lanzó el harness) → **`$DSH_HOME/.env`** (defaults de máquina del usuario).

```ts
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment'
const endpoint = launchEnvironmentOf(ctx).get('DEEPSEEK_BASE_URL')?.value
```

`getFrom(name, sources)` busca solo en las capas nombradas **sin cambiar ese orden** — omitir una capa es un **rechazo**: el valor queda inalcanzable por esa llamada. **Los nombres coinciden como los trata la plataforma**: exacto en POSIX, **insensible a mayúsculas en Windows**. `launchedThroughSsh(snapshot)` devuelve true solo para un `SSH_CONNECTION` o `SSH_TTY` **no vacío en la capa heredada**; los `.env` de proyecto y usuario nunca establecen sesión SSH. **No es frontera de subproceso**: cada capa también se materializa en `process.env`. **No hay capa por workspace**: la capa de proyecto es el directorio de invocación, fijado al lanzar.

## 11. `dsh-package-manifest`

Declaraciones TypeScript para la metadata `package.json.dsh`. **Solo tipado estático: no valida JSON, no comprueba existencia de archivos ni aporta defaults.** `DshManifest` describe `bundle`, `profile`, `client`, `configTrees`, `sessionFormatMigration` y `moduleFallback` — **no** el manifiesto npm circundante. `moduleFallback` es metadata generada por el launcher y **no una entrada de configuración de autor**; `configTrees` sirve al empaquetador de imágenes experimental; `sessionFormatMigration` solo se descubre para paquetes de migración de workspace.

```ts
import type { DshClientManifest, DshManifest } from '@deepseek-ai/dsh-package-manifest'
const dsh: DshManifest = { bundle: { patch: './cordis.patch.yml' }, client: { platform: 'web' } }
```

## 12. Settings

**`dsh-settings`** (servicio): cada namespace combina **defaults del esquema, config de despliegue y overrides del usuario**; los lectores reciben una instantánea resuelta **deep-frozen**. Las escrituras afectan **solo a los overrides de usuario**, se serializan por namespace y pueden rechazar revisiones obsoletas. **Sin almacenamiento configurado, el plugin sigue con su configuración compuesta.** Orden de resolución: **defaults del esquema → `base` de composición → sección del documento de usuario**; escribir toca solo la capa de usuario, así que `replace({})` es un reset real. Gramática del namespace: **letras minúsculas, dígitos y guion** (TypeScript en literales, runtime para strings dinámicos). `get(ns)` devuelve deep-frozen o `undefined` si no está registrado; `watch(callback)` invoca con `(next, prev)` tras cada commit, **de una en una en orden de commit**, con fallos contenidos. `update(ns, patch)` hace deep-merge **solo en la sección de usuario**, nunca en `base`; `replace(ns, section)` fija la sección entera; `mutate(ns, ops)` aplica `{ op: 'set' | 'unset', path }` ordenados sobre la sección tal como está al llegar al frente de la cola. Toda escritura **rechaza datos no compatibles con JSON** (`Date`, `Map`, `BigInt`, número no finito, referencia circular) con su ruta anclada en `$` antes de persistir, rechaza en proveedor de solo lectura y acepta `expectedRevision` opcional que, si el namespace avanzó, rechaza con **`SettingsConflictError`**.

```text
const scope = ctx.settings.register('ui-theme', ThemeSchema, { base: config })
const theme = scope.get()              // deep-frozen resolved snapshot
scope.update({ density: 'compact' })   // merges into the user section and persists
```

`describe()` da un descriptor por namespace: esquema serializado, valor resuelto, capas `base` y `user` separadas (**presencia en `user` marca sobrescrito por el usuario**), timing de efecto y revisión; `redactSecrets: true` elimina campos `role('secret')` y los enumera como `{ path, set }`. Eventos: `settings/updated (ns, next, prev, source)` con origen `'update'` (escritura in-process) o `'provider'` (edición observada), **nunca si el valor resuelto es deep-equal**; y `settings/document-updated (ns, revision)` siempre que la sección cruda cambió, **aunque el valor resuelto no**. **Limitación de seguridad declarada**: `redactSecrets` **no es una frontera de cable probada** — el walker sigue contenedores `object`/`dict`/`array`, así que un `role('secret')` alcanzable solo por unión, intersección o transformación **se devuelve verbatim con `secrets` vacío**, y el esquema serializado lleva el default de un campo secreto a cada cliente; un `describeForWire()` fail-closed está diferido.

**`dsh-settings-file`** (proveedor YAML/JSON) mantiene los ajustes de usuario de cada namespace en **un solo documento**, por defecto `settings.yaml` bajo el harness home. Campos: `path` (`<harness home>/settings.yaml`; la extensión elige formato `.yaml`/`.yml`/`.json`), `dshHome` (`$DSH_HOME` o `~/.dsh`), `watch` (`true`), `debounceMs` (`100`). El documento es un **mapeo namespace → sección de usuario**; los cambios toman efecto automáticamente y **borrar el archivo resetea todo namespace a defaults y `base`**. **Un documento existente pero inválido hace fallar la carga del plugin al arrancar** (el proveedor nunca lo ignora ni lo sobrescribe en silencio); ya en vivo, una edición ilegible **avisa y conserva las últimas secciones buenas**. Escrituras: **read-modify-write** con lock entre procesos (`<file>.lock` creado con `wx`, backoff exponencial, **deadline de adquisición de 2 segundos**); un contendiente que expira **deja el lock existente**, y la recuperación de locks huérfanos es **acción de operador**. El documento se crea `0600` bajo directorio `0700` del propietario y se reemplaza atómicamente mediante un hermano temporal de sufijo aleatorio que **nunca sigue un symlink plantado**. En YAML las ediciones son **diffs a nivel de hoja** (solo valores cambiados y claves eliminadas), así que comentarios, anclas y formato sobreviven en cada nodo no tocado; un array cambiado u otro valor no-map **se reemplaza entero**; JSON re-serializa sin comentarios; si el documento en disco se volvió inválido, **la escritura falla en voz alta**. Limitaciones: conflictos en el mismo namespace son **last-write-wins** (sin merge por valor ni chequeo de revisión); un evento de watcher perdido **no se ve hasta la siguiente señal** (las lecturas nunca re-`stat`ean); **sin indirección de valores** (`${env:VAR}` está diferido).

## 13. Paquetes Cordis dinámicos (contrato host/cliente)

**`dsh-cordis-host-runner`** (mitad host) hace ejecutables paquetes dinámicos: las definiciones que el modelo registra con `cordis_define` se quedan aquí, las mitades host corren en un **sandbox `node:vm`**, un paquete con mitad de navegador **espera a que una persona lo apruebe o rechace en una página**, y el modelo puede inspeccionar el runtime vivo. Config `vmTimeoutMs` (**por defecto `5000`**): milisegundos que la porción **sincrónica** de una mitad host puede correr antes de abortar. **Las definiciones viven solo en memoria del proceso**: un reinicio de DSH las limpia, **nada se escribe en disco** y son de alcance de sesión (otras sesiones las leen como ausentes). `mode: "run"` arranca o reinicia el paquete actual y `mode: "update"` cambia de versión; `cordis_stop` termina el run vivo (quita handlers y UI de navegador cargada) **manteniendo la definición ejecutable**, y `cordis_undefine` la detiene y la olvida. Eventos reenviados en el subcamino client-safe `./types`, **allowlisted para entrega por `@deepseek-ai/dsh-api-remotes`** (lo que permite al navegador alcanzarlos vía `ctx.remote.$on`): `cordis/request-run`, `cordis/request-run-resolved`, `cordis/dynamic-package`, `cordis/dynamic-retract`. **El sandbox aísla globales pero no es frontera de seguridad**: los globales de Node están ausentes o redirigen a servicios Cordis (`ctx.fs`, `ctx.web`, `ctx.bash`, helpers de timer) — "Treat a dynamic package like bash access." Limitaciones: un run exitoso **no significa que la UI renderizó**; un paquete con mitad de navegador **se suspende donde no hay página conectada** (headless y ACP retienen el run hasta cancelar el turno); **una petición de run suspendida no tiene timeout**; `vmTimeoutMs` limita solo evaluación sincrónica.

**`dsh-cordis-client-runner`** (mitad navegador) responde a las peticiones de run del host, carga el código de la mitad navegador como plugin vivo y lo elimina cuando el host retrae el run. **Nada se carga al activar y nada se restaura tras un refresh.** Una mitad de navegador se escribe en **JavaScript plano — sin JSX, sin TypeScript, sin imports de módulo — y corre como función async**; recibe **`React`, `console`, `styles` y `host`**, mientras globales como `fetch` y `setTimeout` **no están disponibles**. El plugin devuelto puede usar los verbos de ciclo de vida y **solo los servicios que declaró en su propio `inject`**; `host.call(method, args)` alcanza su propia mitad host. Fallos: `rejected` (el usuario rechazó), `host-half-failed`, `client-half-failed`; para la mitad navegador se añade la etapa (`evaluate`, `module-import` o `activate`) seguida del mensaje del closure, del guard o de la fiber. La carga es **idempotente** (una revisión ya activa no cambia nada, una más nueva reemplaza, la misma tras un retract **carga de nuevo**) y **un refresh empieza limpio por diseño**. Limitaciones: una resolución rechazada **no se reintenta** (el acuse de `resolveRequestRun` no se lee); el plugin **queda aparcado hasta que existe el namespace host** (declara `remote.dynamicCordisRunner`); la admisión de slot no tiene portador; los whitelists del guard son **gemelos espejados a mano** entre host y navegador.

## Datos duros

**Paquetes leídos: 32 READMEs** (31 paquetes del árbol anidado + el README del CLI). **Paquetes sin README: ninguno.** Los 32 tienen `README.md`: `dsh` (CLI), `dsh-base`, `dsh-app-boot`, `dsh-cmdline`, `dsh-web-app`, `dsh-headless`, `dsh-sdk-app`, `dsh-sdk-minimal`, `dsh-sdk-protocol`, `dsh-sdk-jsonrpc-server`, `dsh-acp`, `dsh-acp-app`, `cordis`, `cordis-plugin-loader`, `cordis-plugin-hmr`, `cordis-plugin-include`, `cordis-plugin-group`, `cordis-plugin-timer`, `cosmokit`, `schemastery`, `dsh-typert-loader`, `dsh-typert-protocol`, `dsh-typert-registry`, `dsh-invariants`, `dsh-home-paths`, `dsh-launch-environment`, `dsh-package-manifest`, `dsh-settings`, `dsh-settings-file`, `dsh-scope`, `dsh-cordis-host-runner`, `dsh-cordis-client-runner`.

### Discrepancias y observaciones

1. **`dsh` no existe como paquete anidado.** En `...\dsh\node_modules\@deepseek-ai\` hay 239 directorios y **`dsh` no está**: el "paquete" del grupo es el propio CLI en `C:\Users\User\AppData\Roaming\npm\node_modules\@deepseek-ai\dsh`. Tiene 56 líneas frente a las 74–182 de los bundles.
2. **`reference/README.md` no se distribuye.** El README del CLI declara que esa referencia "owns exact layer precedence, flags, shutdown behavior, deployment defaults, and source execution" y la enlaza tres veces, pero `reference/` **no existe** en el paquete npm (solo `lib`, `node_modules`, `package.json`, `LICENSE`, `README.md`, `README.zh.md`, `README.i18n.yaml`). Consecuencia: **el conjunto exacto de flags del launcher, el apagado y los defaults de despliegue NO constan en los READMEs distribuidos**; solo la tabla de modos de entrada y los flags citados aquí.
3. **`config/examples/` tampoco se distribuye.** El README del CLI dice que envía overlays para webhooks GitHub, Schedule, MCP de memoria y herramientas Cordis, pero `config/` no está en el paquete. Los ejemplos solo aparecen citados desde otros paquetes (`dsh web --patch apps/cli/config/examples/schedule/cordis.yml`), con una ruta que **tampoco existe** en la instalación.
4. **Los enlaces cruzados usan rutas del repositorio, no de la instalación.** Los READMEs enlazan `../../boot/cmdline/README.md`, `../../bundle/web-app/README.md`, `../../sdk/server/README.md`, `../../acp/acp/README.md`, etc., pero en el paquete npm todo está **aplanado** en `@deepseek-ai/<nombre>`, así que esas rutas no resuelven. Equivalencias: `bundle/web-app` → `dsh-web-app`, `bundle/sdk-app` → `dsh-sdk-app`, `boot/app-boot` → `dsh-app-boot`, `boot/cmdline` → `dsh-cmdline`, `util/home-paths` → `dsh-home-paths`, `util/package-manifest` → `dsh-package-manifest`, `sdk/server` → `dsh-sdk-jsonrpc-server`, `acp/acp` → `dsh-acp`.
5. **`dsh-sdk-protocol` enlaza un cliente TypeScript no instalado.** Menciona `../client/README.md` y "the clients are the TypeScript `dsh-sdk-client` and the Python SDK", pero en el árbol hay `dsh-sdk-app`, `dsh-sdk-jsonrpc-server`, `dsh-sdk-minimal` y `dsh-sdk-protocol`, y **ningún `dsh-sdk-client`**.
6. **Discrepancia de modelo por defecto en ACP.** `dsh-acp` documenta el ejemplo `model: deepseek-v4-pro`, pero `dsh-acp-app` afirma que "The shipped row creates sessions with `deepseek-official` and `deepseek-v4-flash`". El valor realmente enviado es **`deepseek-v4-flash`**; `deepseek-v4-pro` es el ejemplo del plugin, no el default del perfil.
7. **HMR en headless: dos lecturas del mismo hecho.** `dsh-headless` dice que su parche "disables the shared HMR row"; `dsh-app-boot` dice que un perfil `startup` "installs neither those watchers nor the launcher's watch-only HMR fallback", y que solo la plantilla `web` usa `live`. Son consistentes como dos capas distintas (fila HMR del árbol vs. watchers de parche de usuario), pero el README no lo explicita.
8. **`desktop` no es un modo de entrada.** La tabla del CLI lista 7 comandos y **`desktop` no aparece**; el README solo dice que el nombre está reservado al perfil de Electron y que el CLI **rechaza** boot, config-dump y gestión de plugins para él. Cualquier afirmación sobre `dsh --profile desktop` **no consta en el README**.
9. **`dsh-invariants` matiza la lista de exclusiones de `sdk-minimal`.** Este afirma excluir "settings, managed credentials, telemetry, compaction, filesystem tools, workspace instructions, skills, jobs, and subagents", pero `dsh-invariants` afirma que **`dsh-sdk-minimal` monta el registro con cuatro compañeros núcleo**. No es contradicción literal (invariants no está en la lista), pero un lector puede asumir que el perfil mínimo no lleva diagnóstico en runtime: **sí lo lleva**.
10. **El perfil "mínimo" está más instrumentado que el núcleo en un aspecto**: `dsh-base` no publica compañero de invariantes y omite el diagnóstico, mientras `dsh-sdk-minimal` monta el registro.
11. **El puerto web 3080 solo consta en un ejemplo ajeno.** `dsh-web-app` **no declara** el puerto por defecto; `3080` aparece únicamente en el ejemplo de `dsh-cmdline` (`port: !!js ctx.webStartup.port ?? 3080`) y en la fila `webserver` que ese README cita.
12. **El perfil `tui` no se distribuye.** Aparece en el README del CLI (dos veces) y en `dsh-cmdline`, siempre con la cautela "assuming the tui profile is installed", pero **no hay bundle `dsh-tui-app`** entre los 239 paquetes.
13. **Lo mejor corroborado del grupo**: el orden de precedencia de parches (bundles → patch de perfil → patch de home → `--patch`) y que **el parche reemplaza el `config` entero y no hace merge** aparecen idénticos en `dsh` (CLI), `dsh-app-boot`, `dsh-base` y `dsh-cmdline`.
