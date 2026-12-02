# Notas de referencia DSH — Grupo «bucle del agente, modelo, sesiones y contexto»

**Fuente:** los `README.md` oficiales en inglés de 45 paquetes bajo `C:\Users\User\AppData\Roaming\npm\node_modules\@deepseek-ai\dsh\node_modules\@deepseek-ai\<paquete>\README.md`.
**Regla:** todo consta en esos READMEs salvo lo marcado **[disco]**, verificado en archivos reales de esta instalación. Cuando un dato no aparece en el README se escribe **«no consta en el README»**.

---

## 1. Turn, step y el bucle

`dsh-agent-loop` implementa el bucle (driver `ReactLoopAgent`). `dsh-agent` sólo aporta el contrato `Agent`, el registro `AgentRegistry` y el vocabulario de eventos: **no crea peticiones de modelo**.

- **Turn**: en el límite de turno el driver abre el turno durable y reclama atómicamente la entrada pendiente de next-step **más un prompt encolado**.
- **Step**: envía el historial derivado de la sesión —último nodo `system/message` no vacío como prompt efectivo, o sin mensajes de sistema si el render está vacío— **y los esquemas de herramientas visibles**. Cada hecho aceptado se anexa al log **antes** de que el siguiente step derive de él.
- Entre steps se reclama **sólo** entrada de next-step. Una decisión rechazada o un primer batch vacío **no abre step**.
- `maxParallelToolCalls` (defecto `10`; `1` = serial) limita las llamadas parallel-safe en vuelo; las exclusivas corren solas como barreras de orden. La cancelación es cooperativa: un stream cancelado finaliza el texto ya entregado al usuario.
- La **request** es `header.config` + `deriveMessages()` + `header.tools`, y **no lleva campo `system`**: el prompt viaja como mensaje de rol system del historial derivado. Los reintentos reutilizan el mismo montaje renderizado sin repetir assembly, `agent/pre-step` ni admisión de usuarios.
- **Sin backend de persistencia las sesiones viven sólo en memoria.**

| Evento / API | Papel |
|---|---|
| `agent/pre-step` | `{ kind:'reject' }` \| `{ kind:'enter', messages, startsRequestSeries? }`; puede reemplazar mensajes. |
| `agent/request` + `prepareCall()` | Resuelven la ruta antes de comprometer prompt y batch de usuario. |
| `agent/request-error` | Un listener que devuelve `{ kind:'retry' }` reintenta sin llamar a `next()`. |
| `agent/turn-stopping` | Corre antes de cerrar un turno completado; puede hacer steer para mantenerlo abierto. |
| `agent/assistant-stream` | Frames `start`/`chunk`/`end`; índices densos desde 0, `end.index` = siguiente posición. |
| `agent/inbox/inserted` \| `claimed` \| `discarded` | Notificaciones por mensaje; toda mutación confirma `agent/inbox/spliced`. |
| `followup()` / `steer()` / `inject()` / `whenIdle()` | Siguiente turno / siguiente step / contexto sin despertar / espera de quiescencia. |

Sin `sessionId` en config se acuña `${id}-session-<uuid>` **en cada arranque**; `resumeSessionId` es mutuamente excluyente con `sessionId`. Los agentes de config **no tienen campo de persona por agente ni setup hook** y **no hay presupuesto de turno incorporado**.

> **Verificado [disco]:** el `README.md` de `dsh-agent-loop` está **truncado físicamente**: su línea 119 de 210 termina literalmente en `... policy, durable results... (line truncated to 2000 chars)`. El resto de esa frase no existe en el archivo.

---

## 2. Llamada al modelo: proveedores, credenciales y variables de entorno

`dsh-llm` es la **única vía soportada**: `ctx.llm.stream(options)` termina siempre con **exactamente un `finish`**. No incluye retry, caché ni rate limiting y **nunca re-ejecuta** una request; el estado de replay sólo viaja dentro de un mismo adaptador. Códigos estables que constan: `NO_ADAPTER`, `MISSING_CREDENTIAL`, `AUTH`, `RATE_LIMIT`, `CONTEXT_WINDOW_EXCEEDED`, `INVALID_CREDENTIAL`. Registrar dos veces la misma ruta falla con `DUPLICATE_ADAPTER`.

### `dsh-llm-deepseek` — ruta `deepseek-official`

```yaml
- name: '@deepseek-ai/dsh-llm-deepseek'
  config:
    apiKeyEnv: DEEPSEEK_API_KEY        # referencia resuelta POR PETICIÓN (seam de credenciales → entorno)
    baseURL: https://api.deepseek.com  # opcional; $DEEPSEEK_BASE_URL gana si está definida
    reasoningEffort: high              # off | low | high | max   (defecto: high)
    maxTokens: 256000
```

Defaults: `thinking` `enabled` (con `disabled` toda petición va a `off`), `defaultContextWindow` `1_000_000`, `streamIdleTimeoutMs` `300_000`, `maxRequestFilesBytes` `128 MiB`, `maxImagesPerRequest` `600`, `filesApiTimeoutMs` `60_000`, `fileExpiresAfterSeconds` `604_800`, `fileRefreshMarginSeconds` `3_600`, `fileQuotaCleanupBatch` `100`. Catálogo por defecto si se omite `models`: `deepseek-flash` y `deepseek-v4-flash-vision-exp` (texto e imagen) más `deepseek-v4-flash` y `deepseek-v4-pro` (sólo texto); `ctx.llm.listModels('deepseek-official')` los expone. La entrada `deepseek-flash` declara `systemPromptUpdate: in-history` → el loop **anexa** el prompt cambiado tras el historial cacheado en vez de reescribir el mensaje system inicial. La sección de settings `llm-deepseek:` sobrescribe cualquier campo sin reinicio. Una request con `purpose: 'session-title'` **fuerza thinking off**. Además: `DEEPSEEK_FLASH_E2E=1` habilita el check e2e, y un `reasoningEffort` no soportado falla con `UNSUPPORTED_REASONING_EFFORT` antes de E/S de red.

### `dsh-llm-pi-ai` — multi-proveedor

El diccionario `providers` es toda la superficie: cada clave es el nombre de ruta que selecciona `GenerateOptions.provider`. Sección de settings `llm-pi-ai:`. La credencial de un login propio se guarda en el almacén del harness bajo **`llm-pi-ai/<provider id>`**. Arranca **dormido con cero rutas** y se activa cuando los settings añaden perfiles. APIs citadas: `openai-completions`, `openai-responses`, `anthropic-messages`. Defaults: `defaultContextWindow` `262_144`, `defaultMaxTokens` `32_768`, `maxRequestImageBytes` `20 MiB`. Variables citadas **sólo como credenciales de proveedor**: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AZURE_OPENAI_API_KEY`, `AWS_PROFILE` (con `~/.aws/credentials`). `models` **reemplaza** el catálogo instalado. Errores: `MISSING_CREDENTIAL`, `INVALID_CREDENTIAL`, `UNKNOWN_MODEL`, `QUOTA` vs `RATE_LIMIT`, `INVALID_CONFIG`, `UNSUPPORTED_OPTION`, `UNSTORABLE_PROVIDER_ID`.

### `dsh-llm-retry` y extensiones de API

La política vive en la config de cada adaptador; este paquete sólo la ejecuta (**sin config propia**). Modo normal por defecto: **5 reintentos** para `EMPTY_RESPONSE`, `RATE_LIMIT`, `SERVER`, `TIMEOUT` y `TRANSPORT`, con backoff exponencial de `500 ms` a `10 s` y `10 %` de jitter. Modo `always`: reintenta toda falla sin límite. Se engancha en `agent/request-error`; **las llamadas directas a `ctx.llm.stream()` quedan de un solo intento**. Eventos `llm/retry` y `llm/retry-started`; cada reintento programado es durable antes de su espera.

`dsh-deepseek-llm-api-extensions` registra `ctx.deepseekLlmApiExtensions` para campos aditivos de nivel superior. Propietarios citados: **`dsh_session_log`** (en `dsh-session-log-deepseek`, `enabled: false` por defecto) y **`dsh_plugin_packages`** (activo por defecto). Ambos quedan **fuera del input del modelo** y no afectan a la KV cache. El seam neutral y `dsh-llm-pi-ai` **no** consumen este registro.

**[disco]** Variables `DSH_*` reales: `DSH_HOME=C:\Users\User\.dsh`, `DSH_SESSION_ID`, `DSH_SHELL=1`, `DSH_WEB_URL=http://127.0.0.1:3080`. En `.credentials.yaml` consta la referencia `DEEPSEEK_API_KEY`. **Ningún README de este grupo documenta `DSH_*`** salvo `dsh-session-telemetry-otel` (§8).

---

## 3. Modelo por defecto, presets, persona y system prompt

- **`dsh-agent-default-model`**: `provider` y `model` **requeridos**; `reasoningEffort` **no es campo de config a propósito** (vive en settings, para que una selección guardada pueda limpiar el esfuerzo). API: `ctx.agentDefaultModel.currentSelection()` y `saveSelection()`. Un único default por proceso.
- **`dsh-agent-presets`**: combina los presets shipped bajo `presets/` del paquete y los del usuario bajo **`<dshHome>/.agent-presets`**. `config.default` fija el default del despliegue. El id debe encajar en `[a-z0-9][a-z0-9-]*`; crear **copia** el directorio completo y **nunca sobrescribe**. Un **switch de preset sólo es posible mientras la sesión no ha producido nada** (ni mensajes ni tool calls); después la composición queda fija y el switch confirmado emite `agent-preset/selected` y `tools/change`. Otros campos: `roots` (defecto `[]`, con `path` y `trust` — defecto `user`), `includeShippedRoot` (`true`), `includeUserRoot` (`true`).
  [disco] Presets shipped presentes: `standard`, `ptc`, `cordis`, `minimal` (cada uno con `preset.yml` + `agent.cordis.yml`); en este build las etiquetas de `preset.yml` están en chino (`standard` → `标准模式`, `minimal` → `极简模式`).
- **`dsh-persona`**: fila **sólo para scope de preset** — montarla globalmente colisiona con `deployment:persona-prefix` y **falla loud**. `prefix` (requerido, orden `0`), `suffix` (defecto `''`, orden `10200`; **no hereda el sufijo global**), `complete` (defecto `false`: el prefijo pasa a ser el system prompt **completo**), `includeRuntimeContext` (defecto `true`; `false` suprime toda contribución de contexto, todo-o-nada). `prefix`/`suffix` son plantillas `{{…}}` resueltas **al renderizar**.
- **`dsh-system-prompt`**: registro `ctx.systemPrompt`. `includeHarnessIdentity` (`true`, orden `-1000`), `includeRuntimeContext` (`true`), `personaPrefix` (`''`, orden `0`), `personaSuffix` (`''`, orden `10200`), `toolOrder` (con **exactamente una** entrada resto `'<unlisted-tools>'`). Opener literal: `You are an AI agent powered by DeepSeek Harness.` Órdenes de primera parte: harness source `10000`, Web surface `10100`, persona suffix `10200`. Variables `{{name}}`; el loop aporta `model` y `cwd`. Una referencia desconocida o sin valor **lanza** (mejor fallo ruidoso que prompt malformado). Una sección `complete: true` se vuelve el prompt entero; dos completas efectivas hacen fallar el assembly. **No hay sintaxis de escape** para llaves literales.

Ejemplo real de preset [disco] (`presets/standard/agent.cordis.yml`):

```yaml
- id: persona
  name: '@deepseek-ai/dsh-persona'
  config:
    prefix: >-
      You are a coding agent powered by the {{model}} model.
    suffix: Your working directory is {{cwd}}.
```

---

## 4. Instrucciones del proyecto: AGENTS.md / CLAUDE.md (`dsh-agent-instructions`)

El **primer request** incluye **un mensaje baseline durable** con el `$DSH_HOME/AGENTS.md` user-global seguido de la cadena de proyecto —**cada candidato existente desde la raíz del proyecto hasta el directorio de trabajo de la sesión, en orden broad-to-specific**.

| Campo | Defecto | Significado |
|---|---|---|
| `maxBytes` | **requerido** | Tope del baseline renderizado completo (en base: `65536`) |
| `maxSourceBytes` | `1048576` | Tope por archivo fuente antes de renderizar |
| `projectRootMarkers` | `['.git']` | Nombres de directorio que marcan la raíz del proyecto |
| `instructionFileCandidates` | `['AGENTS.md', 'CLAUDE.md']` | Candidatos base por directorio |
| `localInstructionFileCandidates` | `['AGENTS.local.md', 'CLAUDE.local.md']` | Overlays locales |
| `dshHome` | `$DSH_HOME` o `~/.dsh` | Directorio del `AGENTS.md` user-global |

- **No hay watcher**: sólo un `read`/`write`/`edit` de primera parte con éxito hacia un directorio más profundo descubre archivos nuevos; el **resume** reconcilia el baseline. Un comando de shell que cambia de directorio **no** dispara descubrimiento.
- **Dedup por directorio basado en contenido (SHA-1)**: un `CLAUDE.md` byte-idéntico a su `AGENTS.md` tras recortar espacios no se repite.
- **Presupuesto**: se descartan archivos amplios completos **antes** de truncar el más específico; se emite un aviso visible `Workspace instruction budget ...` nombrando rutas omitidas y truncadas.
- Los mensajes van envueltos en `<system-reminder>`, y todo `</system-reminder>` literal del contenido se escapa.
- **No interpreta** nombres en minúsculas, `.claude/rules/` ni imports `@path`; el scope user-global no tiene overlay local. Los archivos simbólicos se siguen **cruzando el límite de confianza** (confinar `ctx.fs` si el repositorio no es de fiar).

---

## 5. Formato de sesión en disco, versiones y migraciones

Layout documentado por `dsh-session-persistence-jsonl` (backend JSONL, único de primera parte):

```text
<root>/
  --<normalized-cwd>--/          # directorio de proyecto legible (o _no-cwd/)
    <encoded-id>/                # directorio propiedad de la sesión
      session.jsonl.zstd         # v0 liberado, raíz comprimida
      session.v1.jsonl.zstd      # v1 liberado
      session.v2.jsonl.zstd      # v2 liberado
      session.vN.jsonl           # versiones posteriores (vN)
```

- `root` es **obligatorio y sin default** (un default `process.cwd()` dispersaría archivos). **No consta override por variable de entorno**; la composición base inyecta `root: !!js dshHomePath('sessions')`, que en esta máquina resuelve a `C:\Users\User\.dsh\sessions`.
- `compression` defecto `'zstd'`: concatenación de tramas Zstandard **con checksum**, una para la cabecera y una por lote de append durable. `'none'` da texto delimitado por saltos de línea legible externamente.
- **Una fila física por evento durable.** Cada generación empieza por una **cabecera física cuya versión iguala su nombre de archivo**; el runtime elige la generación canónica **numéricamente más alta**.
- `create(header)` **no escribe nada**: el primer `append` escribe y hace `fsync` con publicación sin sobrescritura. Una sesión creada y nunca usada no deja rastro salvo `handle.flush()`.
- **Escritor único**: lock de kernel `flock(2)` sobre **`session.lock`** (en Windows, semáforo de kernel con nombre derivado de esa ruta, sin huella en el filesystem). Los ids se **escapan inyectivamente** a un único segmento de ruta seguro.
- [disco] Archivo real: `…\.dsh\sessions\--C-Users-User-Downloads-dsh-testing--\b0b4293a-…\session.v3.jsonl.zstd` → confirma **formato v3 y compresión zstd** en uso.

**Migraciones**: cadena adyacente estática ensamblada en `dsh-session-format-catalog` (`sessionFormatCatalog`). **Ninguna se dispara desde un comando de usuario**: la persistencia las obtiene antes de exponer un handle.

| Arista | Qué cambia |
|---|---|
| `dsh-session-format-v0-to-v1` | Normalizaciones legacy finitas: `steering/message`→`user/message`, `compact/*`→`compaction/*`, elimina `turn/start.trigger` y `request/header.header.messagePrefix`. Rechaza `request/header-delta`, `mode/set` y la razón fallback de `request/header`. |
| `dsh-session-format-v1-to-v2` | **Incrusta el stream de Assistant** en `assistant/message`, registra `assistant/attempt` para intentos sin mensaje de superficie, remapea densamente secuencias y referencias. |
| `dsh-session-format-v2-to-v3` | **Promueve el system prompt a mensaje de superficie**: `header.system` desaparece de toda `request/header`; renombra el preset `code`→`ptc`, `tool/code-dispatch*`→`tool/ptc-dispatch*` y el plugin `tools-code-mode`→`tools-ptc`; canonicaliza envelopes (`start`/`end`→`startSeq`/`endSeq`) y omite `tools: []` y `adapterDefaults: {}`. |

`dsh-session-format` es una **biblioteca pura** (no plugin Cordis, sin fila de montaje): `createSessionFormatCatalog({ currentVersion, codecs, currentEncoder, migrations, restoreCurrent, … })`; `readHeader()` devuelve `current` | `migration-required` | `unsupported` | `malformed` **sin leer eventos**. Opciones: `recovery` `'recoverable'`|`'strict'` y `validation` `'current'`|`'transformed'`. Las lecturas históricas de producción usan `{ recovery: 'recoverable', validation: 'transformed' }`.

---

## 6. Persistencia, reparación de crash y checkpoints

`dsh-session-persistence` es la costura abstracta: `create(header)`, `open(id,'write'|'read')`, `stat(id)`, `list()`, `flush()`. Todo I/O pasa por el `SessionHandle` (`read(offset?, length?)` → `{ eventState, events }` con `detached` o `shared-frozen`; `append(events)`, `flush()`, `close()`). **`append` es best-effort; sólo un `flush` resuelto promete supervivencia a un crash.** Errores: `SessionAlreadyOwnedError`, `SessionAlreadyExistsError`, `SessionReadOnlyError`, `SessionHandleClosedError`, `SessionOwnershipLostError`, `SessionPersistenceCorruptionError`.

`dsh-session-checkpoint-policy` (composición **sólo-listener**, «No configuration fields exist») checkpointa tres barreras, **fail-closed**:

1. la petición al modelo se hace flush **antes** de construir el stream del adaptador;
2. una llamada de herramienta de nivel superior se hace flush **antes** de que corra su cuerpo;
3. en cada frontera `agent/pre-step`, la respuesta y resultados del paso precedente se hacen flush antes de derivar la siguiente petición.

Reparación de crash en frío, propiedad de `dsh-session`: **`TOOL_NOT_STARTED`** (petición de tool del assistant sin `tool/call` durable) y **`TOOL_OUTCOME_UNKNOWN`** (llamada durable sin resultado). El resume computa `interruptedTurnClosers` y los anexa por el mismo handle como lote ordinario. El checkpoint registra **intención de ejecución durable, no efectos exactly-once**: las herramientas con efectos laterales deberían reenviar `exec.callId` como clave de idempotencia.

---

## 7. Proyecciones, búsqueda, títulos y estadísticas

- **`dsh-session-projection`** — registro `ctx.sessionProjections`. Cada unidad declara `key`, `stateSchema`, `init`, `apply(state, event)`, `wire` opcional y `stateVersion`. `apply` debe ser **síncrono** y devolver la misma referencia para eventos que no le conciernen. `snapshot(session)` → `{ asOfSeq, values }`; también `onChanged(listener)` y `stateOf(session, key)`. Una unidad sin `wire` queda **host-only**.
- **`dsh-session-projection-cache`** — cache durable write-behind. **Ambos campos son obligatorios**: `writeEveryEvents` y `writeIntervalMs` (en base `200` y `5000`). Escribe en creación de sesión, en `turn/end` y en la disposición. Ruta documentada `<root>/session_projcache/sessions/<id>.json`, root = `dshHomePath('storages')`; un registro inválido se mueve a `<id>.json.bak.<stamp>`. [disco] Verificado en `…\.dsh\storages\session_projcache\sessions\<id>.json`: documento con `version: 7` y un `record` con `identity` (`formatVersion`, `createdAt`, `cwd`, `isSeeded`, `inheritedEventCount`) y `rows` con las claves reales **`title`, `titleInput`, `llmRetry`, `sandboxMode`, `goal`, `tokenUsage`, `contextPressure`, `contextBreakdown`, `turnBoundary`, `sessionStats`, `turnOutline`, `agentPreset`**, cada una como `@{ver=…; seq=…; val=…}`.
- **`dsh-session-query` / `dsh-session-query-sqlite`** — `ctx.sessionQuery`. La búsqueda rankeada es **opt-in**: en base se monta con `path: ':memory:'` y `openAt: never`, y entonces `searchSessions`/`searchEvents` fallan con `SESSION_QUERY_SEARCH_DISABLED` mientras lecturas exactas, filtros y trazas siguen funcionando. Defaults del backend: `path` **requerido**, `openAt` `startup` (`startup`|`first-search`|`never`), `journalMode` `wal`, `defaultLimit` `20`, `maxLimit` `100`, `snippetChars` `240`, `readWindowMax` `50`, `persistedReadConcurrency` `4`, `preparedSessionCacheSize` `5`. Tokenizer **`unicode61`** → casa **tokens y frases, no subcadenas** (`AI` no casa con `BRAID`); la sintaxis FTS5 (`OR`, `NEAR`, `*`, comillas) se trata **como datos**. Esquema con **schema version 8** y columna **`seed_length`**; presupuestos de 14/13 predicados y 32.766 bindings. Cursor obsoleto → `SESSION_QUERY_STALE_CURSOR`. Evitar apuntar `path` a la base de `session-persistence`.
- **`dsh-session-stats`** — clave `sessionStats` con ocho campos: `turns`, `steps`, `llmMs`, `toolMs`, `ttftMs`, `ttftSteps`, `decodeMs`, `decodeTokens`. Se pliega sobre el **log durable completo**, así que paginado y compactación no la alteran. Cuenta `step/end` porque el loop añade exactamente uno por step en un `finally`. **La unidad de tiempo no consta explícitamente.**
- **`dsh-session-turn-outline`** — clave `turnOutline`: `turn`, `seq`, `prompt`, `response`; vistas previas de **50** (prompt) y **120** (respuesta) caracteres; como máximo **tres pushes por turno**; el consumidor **reemplaza, nunca mergea**.
- **`dsh-session-title`** — claves `title` y `titleInput`. Tres fuentes y gana la más nueva: fallback determinista, provider registrado, o `rename()`. Los topes son **requeridos** (en base `fallbackMaxWords: 5`, `fallbackMaxBytes: 40`, `maxTitleBytes: 80`). El título es **sólo-log** (`session/title`) y nunca entra en la entrada del modelo. **`dsh-session-title-llm`** aporta la política compartida (`targetWords`, `targetCjkCharacters`, `maxInputBytes`, `maxOutputTokens`, `timeoutMs`, todos requeridos y **sin defaults de librería**) y emite `session/title-llm-request`; `purpose: 'session-title'` **fuerza thinking off**. **`dsh-session-title-first-prompt-llm`** registra la cadencia `first-prompt`: sólo sesiones frescas **sin padre** con **exactamente un** mensaje elegible; los forks **nunca** lo ejecutan automáticamente.

---

## 8. Referencias de sesión, telemetría y export

- **`dsh-session-reference`** — la mención **no es estilo `@ruta`**: es `@[label](dsh-session:<base64url-encoded-id>)`, o la URI desnuda `dsh-session:`. A un mensaje que cita sesiones le sigue inmediatamente un snapshot `## Referenced sessions` como **segundo mensaje de rol user**, marcado como **fondo no confiable**. Defaults: `maxReferences` `3`, `candidateLimit` `50`, `referenceContextFraction` `0.2`; `maxReferenceBytes` anula el presupuesto automático `max(65536, floor(contextWindow × 4 × referenceContextFraction))` bytes por fuente. Cada `<` se emite como `\u003c` para que los datos no puedan cerrar el encuadre `<referenced-sessions>`. No hay enlace vivo: las referencias son snapshots, no forks ni suscripciones.
- **`dsh-session-telemetry`** — seam `ctx.sessionTelemetry` con **exactamente un** backend. Modos `live` y `on-demand`; waterfall de redacción `sessionTelemetry/record` (**el README también lo escribe `session-telemetry/record`**). Política `sharing`: `full`, `feedback-only` o `disabled`. **El paquete no trae reglas de redacción**: sin listener los registros salen tal cual. Cursor de handoff en `WeakMap<Session, seq>`; los receptores deduplican por `(session.id, session.format_version, event.seq)`.
- **`dsh-session-telemetry-otel`** — exporta **logs OTLP/HTTP**, no spans ni métricas. Modos `FEEDBACK_ONLY` (defecto) y `DISABLED`; **`FULL` se rechaza**. Sólo el feedback nuevo del usuario autoriza la subida; las peticiones al modelo y el feedback heredado del padre **no**. Variables de entorno que sí constan: **`DSH_TELEMETRY_MODE`**, **`DSH_TELEMETRY_OTLP_URL`** y **`DSH_TELEMETRY_DISABLED`** (cualquier valor no vacío, incluido `'0'`/`'false'`, opta fuera). Identidad: `$DSH_HOME/.anonymous-user-id`. Defaults: `shutdownTimeoutMillis` `3000`, `exporter.timeoutMillis` `1000`. Las API keys del adaptador **están estructuralmente ausentes** de la telemetría (son parámetros de constructor, no eventos de sesión).
- **`dsh-session-log-deepseek`** — subida incremental del log canónico a la API oficial de DeepSeek. Config: **`enabled` = `false`** por defecto. Evento `session-log-deepseek/delivery-accepted`; el campo versión 1 lleva `sessionFormatVersion`, `afterSeq`, `throughSeq` y eventos con `surfaceOp`/`sourceEventSeqs`. Fallo **at-least-once**: la incertidumbre crea **duplicados, nunca secuencias saltadas**. Cero tokens de input.
- **`dsh-session-log-export`** — comando **`/export`** (y `/export <path>` es error) más el menú `Download session log`. Rutas exactas: `GET /api/session.export?sessionId=<id>&includeDescendants=true` con preflight `HEAD`; ZIP `dsh-session-<id>.zip`; dentro, `session.jsonl` (v0) o `session.vN.jsonl`, `media/<attachmentId>.<ext>` y `files/<digest-prefix>/<digest>/<name>`. Config: `compressionLevel` `6`.

---

## 9. Compactación, medidor de tokens y presupuestos

**`dsh-compaction`** es el **contrato**, no el motor: `compactIfNeeded`, `compactNow`, `compactRegion`; triggers `pressure` y `context-overflow`. Bracket durable en el log: `compaction/start` → `compaction/summary` + **un** `user/message` de reemplazo → `compaction/end`. Un `compaction/start` sin emparejar **es el lock durable**: uno anterior a un `session/end-seed` más nuevo es evidencia obsoleta de un proceso previo, uno posterior reporta `busy`. La superficie se muta **exactamente una vez**.

**`dsh-compaction-basic`** — el motor por defecto. **Cuándo se dispara:** al alcanzar el **`80 %`** de la ventana de contexto del modelo enrutado (`floor(routedContextWindow × ratio)`), conservando lo reciente equivalente al **`16 %`** de esa misma ventana. Corre como listener serie de `agent/pre-step` que tarifa la presión vía `ctx.tokenMeter`. Tras un `CONTEXT_WINDOW_EXCEEDED` confirmado por el proveedor, recupera con **una** reducción máxima de cabeza y reintenta. Todo rango empieza en el primer nodo de superficie que **no** sea `system/message`, así que un system prompt en el nodo 0 nunca queda ensombrecido. El reemplazo va en un `user/message` con etiquetas `<compacted-summary>`; la llamada fija `GenerateOptions.purpose` a `compaction`.

```yaml
# defaults documentados de dsh-compaction-basic
thresholdRatio: 0.8        # retainRatio 0.16 (mutuamente excluyente con retainTokens)
retainTokens: —            # sin default; debe quedar por debajo del umbral
summarizationProvider: ''  # summarizationModel: ''
maxTokens: 8192            # tope de salida del resumen
compactionRetries: 1
maxOverflowRetries: 1      # 0 desactiva sólo la recuperación
auto: true
modelPolicies: []          # override por { provider, model, ...partialPolicy }
```

**`dsh-compaction-tool-result-pruner`** — recorta resultados de texto de herramienta por **puntos de código**: `thresholdChars: 8192`, `headChars: 4096`, `tailChars: 1024`, unidos por el marcador exacto `\n\n[... tool result middle pruned ...]\n\n` (constante `PRUNE_MARKER`). **Sólo corre cuando un disparo de compactación cualifica**: «a below-pressure conversation is never touched». **No hace llamadas a modelo.**

**`dsh-token-meter`** — `ctx.tokenMeter.measure(session)` y `estimateMessage(message)`. **Heurística fija de cuatro caracteres por token** más overhead de bloque y rol; **no hay tokenizer exacto por proveedor** (declarado como no decidido). **No enforcea ningún presupuesto ni umbral**: sólo mide, y la compactación lee `measure()`. Unidades de proyección: `tokenUsage`, `contextPressure` (`pressureTokens`, `projectedTokens`, `contextWindow`) y `contextBreakdown` (`systemTokens`, `toolsTokens`, `messageTokens`). La heurística **subestima gravemente texto CJK y esquemas JSON**.

---

## 10. Contexto inyectado, retención de salida, spill y bucles

- **`dsh-time-context`** — **opt-in** (las composiciones por defecto lo dejan apagado). Inyecta **un** mensaje de rol usuario con tres líneas exactas: marca de tiempo ISO con offset y zona IANA, `Browser time zone for this request: …` y el tiempo transcurrido. Campos: `timeZone` (defecto: zona del proceso) y `refreshIntervalMs` (defecto `0` = cada paso elegible). Fuente: `{ kind: 'plugin', plugin: 'time-context', form: 'snapshot', sections: [{ name: 'time-context', text }] }`.
- **`dsh-output-retention`** — **librería**, no plugin: `ItemRetainer` (sólo `head`) y `TextRetainer` (`head`|`tail`|`headTail`). **Cuenta bytes, no caracteres ni líneas**; `finish()` recorta el punto de código parcial. `truncated` es un hecho de presupuesto, nunca «el origen venía incompleto». El paquete **no fija defaults** de `maxItems`/`headBytes`/`tailBytes`.
- **`dsh-spill` / `dsh-spill-local` / `dsh-spill-policy`** — `ctx.spillStore.saveText(...)` devuelve `SpillRef` con `locator`, `bytes` y `retrievalHint`. Para el backend local la pista es literalmente: `Use read with offset/limit, or grep this path to search within it.` Los consumidores **nunca parsean el localizador**. Archivos en `<root>/session-<hash>/<random>-<safeName>`, escritos con `open(path,'wx',0o600)` sobre raíz privada `0700`; `cleanupPeriodDays` `30`. La política se aplica a los resultados **finales** y usa `maxInlineBytes` (**sin default documentado**; en base `50000`); omitirlo **desactiva la política**. El brazo `tools/post-execute` **salta `read`** para evitar el bucle read → spill → read. Un fallo de spill conserva el resultado inline original: **nunca convierte una llamada exitosa en error**.
- **`dsh-repeat-tool-reminder`** — guardia **advisory** (nunca bloquea). `thresholds` `[3, 5, 8]`, `include` `[]`, `exclude` `[]`, `argumentsPreviewChars` `500`. Igualdad **exacta** por `(nombre de herramienta, argumentos canónicos con claves ordenadas)`; las herramientas excluidas son **transparentes** a la cadena; un prompt de usuario la reinicia y **la compactación no la reinicia**; sólo en memoria, así que una sesión reanudada arranca con cadena fresca. Los recordatorios se disparan sólo en conteos **exactamente** configurados, nunca más allá.

---

## 11. Composición realmente desplegada en esta máquina [disco]

`C:\Users\User\.dsh\profiles\web\cordis.yml` es una **lista vacía** y `…\web\cordis.patch.yml` también está vacío: el árbol se compone por parches desde `C:\Users\User\.dsh\profiles\node_modules\@deepseek-ai\dsh-base\cordis.patch.yml` (+ `dsh-web-app`, luego `--patch`). Filas de este grupo con sus valores efectivos:

```yaml
- id: agent-default-model       # provider: deepseek-official, model: deepseek-flash
- id: session-persistence-jsonl # root: dshHomePath('sessions')
- id: session-query-sqlite      # path: ':memory:', openAt: never
- id: session-projection-cache  # writeEveryEvents: 200, writeIntervalMs: 5000
- id: agent-instructions        # maxBytes: 65536
- id: spill-policy              # maxInlineBytes: 50000
- id: tool-result-pruner        # thresholdChars: 8192, headChars: 4096, tailChars: 1024
- id: repeat-tool-reminder      # thresholds: [3, 5, 8], argumentsPreviewChars: 500
- id: session-title             # fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80
- id: session-title-llm         # targetWords: 5, targetCjkCharacters: 10,
                                # maxInputBytes: 4096, maxOutputTokens: 64, timeoutMs: 60000
- id: agent-loop                # agents: []  (Web crea sesiones a petición del cliente)
```

Obsérvese que el default efectivo es `deepseek-official`/`deepseek-flash`, **no** el `deepseek`/`deepseek-chat` de los ejemplos de los READMEs. `C:\Users\User\.dsh\settings.yaml` sólo contiene `ui-onboarding` y `ui-theme`: **no hay sección `llm-deepseek:` ni `agent-default-model:` guardada** en este perfil. `dsh-persona` y `dsh-time-context` **no aparecen montados en ningún bundle** de esta instalación, coherente con su carácter opt-in (se montan desde presets y desde el overlay «Schedule Web», respectivamente).

---

## Datos duros

- **Paquetes del grupo leídos: 45 de 45.** **Paquetes sin `README.md`: 0.** Todos los directorios existen y todos tienen README (3.265–25.045 bytes; total ≈ 490 KB).
- **Anomalía de archivo:** `dsh-agent-loop\README.md` está **truncado físicamente** (línea 119 de 210 con el marcador literal `(line truncated to 2000 chars)`); el resto de esa frase no existe en el disco.
- **Variables de entorno por README:** casi ninguno las documenta. Sólo `dsh-session-telemetry-otel` documenta variables propias (`DSH_TELEMETRY_MODE`, `DSH_TELEMETRY_OTLP_URL`, `DSH_TELEMETRY_DISABLED`); `dsh-agent-instructions` menciona `$DSH_HOME`; `dsh-llm-deepseek` cita `DEEPSEEK_API_KEY`, `$DEEPSEEK_BASE_URL` y `DEEPSEEK_FLASH_E2E`; `dsh-llm-pi-ai` cita `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AZURE_OPENAI_API_KEY` y `AWS_PROFILE`.
- **Comandos citados:** ninguno de shell. Sólo de interfaz: **`/compact`** (`dsh-command-compact`), **`/export`** y `Download session log` (`dsh-session-log-export`), y **`/feedback`** (`dsh-session-telemetry`).
- **Rutas más relevantes para un usuario:**
  - `C:\Users\User\.dsh\` — raíz (`$DSH_HOME`).
  - `C:\Users\User\.dsh\sessions\<proyecto>\<session-id>\session.v3.jsonl.zstd` — log de sesión real en uso.
  - `C:\Users\User\.dsh\storages\session_projcache\sessions\<session-id>.json` — cache de proyecciones.
  - `C:\Users\User\.dsh\settings.yaml` — documento de settings del usuario (hot-reloaded).
  - `C:\Users\User\.dsh\.credentials.yaml` — credenciales gestionadas (p. ej. `DEEPSEEK_API_KEY`).
  - `C:\Users\User\.dsh\.anonymous-user-id` — identidad anónima usada como `user.id` en telemetría.
  - `C:\Users\User\.dsh\.agent-presets\` — presets propios del usuario (**aún no existe** en esta máquina).
  - `C:\Users\User\.dsh\profiles\web\cordis.patch.yml` — overlay editable del perfil Web.
  - `C:\Users\User\.dsh\profiles\node_modules\@deepseek-ai\dsh-base\cordis.patch.yml` — composición base real.
  - `…\@deepseek-ai\dsh-agent-presets\presets\{standard,ptc,cordis,minimal}\` — presets shipped.
  - `C:\Users\User\.dsh\llm-deepseek\files-v3.json` — estado del adaptador DeepSeek (Files API).
