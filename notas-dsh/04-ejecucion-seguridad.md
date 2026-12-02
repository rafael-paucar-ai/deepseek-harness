# DSH — Notas 04: ejecución, sandbox, permisos, archivos y almacenamiento

Grupo: 40 paquetes npm de DeepSeek Harness (DSH) en `C:\Users\User\AppData\Roaming\npm\node_modules\@deepseek-ai\dsh\node_modules\@deepseek-ai\`. Fuente única: los `README.md` oficiales (inglés) de cada paquete, leídos con la herramienta `read`. Todo lo ausente de esos READMEs se marca **"no consta en el README"**. Los nombres de modo, rutas, códigos y mensajes se reproducen literalmente entre comillas inversas.

## 1. Patrón general (capability seams)

Casi todos los paquetes del grupo son *seams* repartidos en tres roles: Service Definition (el contrato: `dsh-sandbox`, `dsh-fs`, `dsh-shell`, `dsh-subprocess`, `dsh-jobs`, `dsh-terminal`, `dsh-code-runtime`, `dsh-credentials`, `dsh-attachment`, `dsh-user-approval`, `dsh-authorization`, `dsh-file-reference`), Service Provider (la implementación, casi siempre con sufijo `-local` o `-worker-thread`) y Consumidor (los paquetes `dsh-tool-*`, **fuera** de este grupo, que poseen todo el renderizado cara al modelo).

Reglas transversales: cargar el contrato abstracto directamente lanza en el arranque en vez de registrar un servicio vacío (`dsh-jobs`); "One implementation registers per context; loading a second throws (cordis standard)" (`dsh-subprocess`); el *seam* nunca es el ejecutor.

## 2. Sandbox: modos exactos

Los nombres reales del vocabulario cerrado son `read-only`, `workspace-write` y `danger-full-access`.

| Modo | Efecto (cita del README de `dsh-sandbox`) |
|---|---|
| `read-only` | "Denies writes except required sinks such as `/dev/null`" |
| `workspace-write` | "Allows writes under the workspace root plus a backend-defined temp area" |
| `danger-full-access` | "Bypasses confinement; the consumer spawns its original argv" |

Matices por paquete:

- `read-only` (`dsh-bash-sandbox`): "No writes anywhere; of `/dev`, only the `/dev/null` node is writable, so `>/dev/null` keeps working".
- `workspace-write` (`dsh-bash-sandbox`): "only under the policy's workspace root plus `/tmp`" — efímero bajo bwrap, `/tmp` del host bajo Landlock, `/private/tmp` más el temp por usuario bajo Seatbelt.
- `danger-full-access`: el proveedor "is never consulted, and results carry `sandbox: { mode, denied: false }`"; es "an explicit unconfined mode, not a wider sandbox profile".
- Default del despliegue: `read-only` es "the fail-safe default" de `dsh-sandbox-policy`; un despliegue que quiera escritura opta explícitamente por `workspace-write`. Un modo inválido configurado se rechaza **al cargar el plugin** ("a typo fails loud instead of silently changing policy").
- Los modos gobiernan **solo efectos de archivo**: "File effects are the whole policy vocabulary — the seam expresses no network, process, syscall, device, or credential restrictions" (`dsh-sandbox`); "`SandboxMode` governs file effects; network and process policy are outside its vocabulary" (`dsh-sandbox-policy`).
- Completitud reportada por llamada: `full` = "the backend governs every promised file effect"; `partial` = "an active backend or older kernel ABI governs only a subset". Casos `partial` actuales: "the Windows ACL rung (Everyone and hard-link boundaries) and older Landlock ABIs".
- Escalera de escalada, cerrada y verificada en ejecución (nunca en el esquema de la herramienta): `read-only` → `workspace-write` o `danger-full-access`; `workspace-write` → solo `danger-full-access`. Debe ser "strictly wider than the call's effective mode" y "applies to that one call only".
- Modo de fallo: **fail-closed**. Si ningún backend puede aplicar el modo pedido, la llamada no corre sin confinar: falla con `SANDBOX_UNAVAILABLE`. Texto exacto del error:

```markdown
sandbox mode "<mode>" is requested but no sandbox backend is usable on this host; refusing to run the command unconfined. Install bubblewrap or run a Landlock-enforcing kernel (Linux), ensure sandbox-exec is usable (macOS), or ensure the ACL restricted-token runner can start (Windows) — otherwise switch the consumer to danger-full-access.
```

Un fallo de ejecución posterior al arranque añade ` Runner failure: <detail>`.

## 3. Marcadores y códigos exactos del sandbox

El vocabulario de denegación y escalada vive en un solo sitio (`src/escalation.ts` de `dsh-sandbox`), por lo que la redacción es idéntica en la familia de shell y en la de archivos:

- Denegación: `[sandbox: file access denied under <mode> mode]`.
- Escalada (general): `[sandbox: escalation available — retry this exact <subject> once with sandbox_permissions (the narrowest wider mode that suffices) + justification; the approval prompt asks the user]`.
- Escalada (herramienta bash, "command" en lugar de `<subject>`): `[sandbox: escalation available — retry this exact command once with sandbox_permissions (the narrowest wider mode that suffices) + justification; the approval prompt asks the user]`.
- Fallo del runner en segundo plano: `[sandbox: the sandbox runner itself failed under <mode> mode — the command did not run; this is a sandbox problem, not a command failure]`.
- Runner de Windows: imprime `windows-acl-run: <detail>` en stderr y sale con **código 127**; el seam lo clasifica como sandbox roto, no como denegación.
- `dsh-fs-sandbox` lanza el `FsError` estructurado `FS_SANDBOX_DENIED` "carrying the effective mode", que la herramienta rinde como el mismo marcador más la pista de escalada.
- Clasificación: las denegaciones de shell se **infieren del stderr** del comando fallido; en `fs-sandbox` son error estructurado en proceso ("A denial is a structured `FsError`, not stderr inference").
- Campos que envía el modelo al escalar: `sandbox_permissions` (enum `workspace-write` | `danger-full-access`) y `justification`. Resultados de la aprobación: `allowed-once` / `rejected` / `cancelled`.

## 4. Backends por plataforma (`dsh-sandbox-local`)

Selección por plataforma y luego por sondas funcionales; la elección se cachea para toda la vida del proveedor, así que instalar o reparar un runner exige recargar el plugin.

- `linux`: `bwrap` y después Landlock. Perfil bwrap: "a read-only host root, a fresh `/dev`, and `/proc` from a private PID namespace"; `workspace-write` añade "an ephemeral `/tmp` and a writable workspace bind".
- `darwin`: Seatbelt. Perfil "allow-default with `(deny file-write*)` plus write allow-lists derived from the shared `writableRoots` helper"; todos los roots se canonicalizan porque "Seatbelt matches resolved paths (`/tmp` IS `/private/tmp`)".
- `win32`: "the ACL restricted-token runner".

| Campo | Default | Significado |
|---|---|---|
| `runnerCommand` | `[]` | argv propio; **se saltan las sondas** y se asume el perfil compatible con bwrap |
| `runnerFailureSignatures` | `[]` | subcadenas de stderr (case-insensitive) del dialecto de fallo propio; obligatorio con `runnerCommand` |
| `probeTimeoutMs` | `5,000` | timeout de cada sonda funcional |

Las cadenas literales de `denialSignatures` y `runnerFailureRules` por runner **no constan en el README** (remite a `src/index.ts`).

## 5. Windows: token restringido y ACL (`dsh-sandbox-windows-acl`)

Mecanismo: el token del llamador se duplica a un token `WRITE_RESTRICTED` cuyos *restricting SIDs* llevan capacidades separadas de workspace y de temp privado. Windows comprueba el acceso **dos veces** ("once against the normal SIDs, once against the restricting SIDs") y concede escritura solo donde ambas pasan. `workspaceWriteSid(workspaceRoot)` se deriva determinísticamente de la ruta canónica del workspace; `tempWriteSid(tempDir)` de la ruta del temp privado aleatorio de cada par sesión/workspace vivo.

Listas de token por modo: `workspace-write` = (logon SID, Everyone, workspace SID, temp SID); `read-only` = (logon SID, Everyone), sin write SID. El grupo *keep-alive* (logon SID + Everyone) está en ambos: sin él "early DLL initialization dies with `0xC0000142` and CNG crashes pwsh with `0xE0434352`".

Qué **no** queda restringido:

- Everyone es autoridad ambiente: un objeto NTFS externo cuya DACL conceda escritura a Everyone sigue escribible en ambos modos.
- Hard links: "an inheritable workspace ACE propagated onto an existing hard link changes the one underlying file security descriptor, so the same object is writable through an external alias".
- Solo escrituras: "`WRITE_RESTRICTED` intersects write accesses only, so a confined child can read any caller-readable file and open sockets".
- NUL: la DACL del dispositivo concede a Everyone read+write+execute (`0x1201BF`), así que `cmd > NUL` y `node \\.\NUL` funcionan en ambos modos; `Set-Content NUL` falla en ambos (efecto de la capa PowerShell/.NET) y `> $null` sigue funcionando.
- Authenticated Users está ausente de ambas listas: la comprobación de seguridad del espacio de nombres WMI falla (`0x80041003`), así que los cmdlets CIM y `Get-ComputerInfo` no están disponibles en ningún modo confinado y se cierra la escapada de creación de árbol en la raíz de `C:\`. INTERACTIVE/LOCAL también faltan: el árbol `Public` del host concede escritura a INTERACTIVE, así que las escrituras a Public se deniegan.

Runner y limpieza:

```sh
node runner.js --workspace <dir> --temp <dir> --mode <read-only|workspace-write> [--write-sid <S-1-4-…> --temp-write-sid <S-1-4-…>] -- <argv...>
```

`init()` lanza ante **cualquier** fallo Win32 ("the child is never spawned unrestricted"). Los ACE del workspace se conceden **standing** ("the reuse cache, never revoked") y el ACE del temp es revocable: `dispose()` lo revoca e intenta todas las revocaciones agregando fallos en un `AggregateError`. `icacls` manual no puede revocar estos ACE en esta plataforma (`ERROR_NONE_MAPPED`, 1332). Los directorios concedidos deben ser propiedad del llamador. La raíz de temp ambiente **nunca** se concede implícitamente: `tempDir` debe ser explícito y disjunto de todo writable root, o `tempDir: null` desactiva escrituras a temp.

Efectos secundarios documentados: stdio con tubería imposible para nietos confinados (`spawn(..., { stdio: 'pipe' })` falla con **EPERM** porque libuv usa named pipes; `inherit` e `ignore` sí funcionan y las tuberías anónimas de PowerShell también); bajo `read-only`, PowerShell arranca en ConstrainedLanguage porque no puede crear sus ficheros de sonda AppLocker en temp (fallan `Add-Type`, llamadas estáticas .NET no core, COM y reflexión), mientras `workspace-write` permite completar la sonda y mantiene FullLanguage; `whoami` y los cmdlets de inspección de token fallan bajo el token restringido (ruido diagnóstico); `SetNamedSecurityInfoW` propaga el ACE a todo el árbol de inmediato ("tens of seconds on large workspace trees"); los volúmenes FAT como raíz de grant fallan ruidosamente y un objetivo de clase FAT fuera de las raíces concedidas queda escribible; los directorios con DACL NULL no preservan identidad en el ciclo grant+revoke.

## 6. Política por sesión (`dsh-sandbox-policy`)

Precedencia: `resolve({ session, mode })` → "an approved explicit mode outranks the session's last `sandbox/mode` event, which outranks the deployment default"; fórmula `effective = explicit grant ?? fold(events) ?? deployment default`.

El cambio de modo es un evento de log `sandbox/mode`: "the switch IS its event, and nothing mutates mode state out of band"; sobrevive al reinicio por replay y "two sessions never see each other's state". El workspace es `SessionHeader.cwd`, inmutable, registrado al crear la sesión y canonicalizado con semántica de sistema de archivos para que `symlink/..` coincida con la resolución del directorio de trabajo. Una sesión sin `cwd` y las llamadas sin agente caen al `workspaceRoot` configurado (`process.cwd()` por defecto). Limitaciones: "One primary workspace root per session" y "Temporary areas are deliberately summarized" (los backends eligen sus áreas temporales después de resolver la política, así que no pueden enumerarse con veracidad). Config: `mode` (default `read-only`) y `workspaceRoot` (default `process.cwd()`).

Textos exactos que ve el modelo, uno por modo (contribución `sandbox:policy`, que no enumera capacidades montadas):

```markdown
Current DSH file policy: read-only. Any available operation enforced by the DSH file sandbox cannot modify files in the standing mode. Do not refuse a required modification from this policy alone: try an available tool normally and follow any denial and escalation guidance it returns.
```

```markdown
Current DSH file policy: workspace-write. Any available operation enforced by the DSH file sandbox may modify files under the session workspace: "<workspace root>". Some platform temporary areas may also be writable.
```

```markdown
Current DSH file policy: danger-full-access. The DSH file sandbox does not restrict file modifications by available operations.
```

El prompt de sistema estable permanece byte-idéntico entre cambios de modo; el snapshot nuevo se añade tras el historial retenido (KV-cache append-only).

## 7. Sistema de archivos

### 7.1 Contrato `ctx.fs` (`dsh-fs`)

Trece primitivas, sin delete/rename/copy/watch: `resolve`, `stat`, `readText`, `streamText`, `readBytes`, `readByteRange`, `listDir`, `writeText`, `editText`. Claves: `resolve(path, { cwd })` produce un `FsTarget` estable (`targetKey` opaco + `displayPath`) y "the same file reached through different paths yields the same key"; `readBytes` exige `maxBytes` y falla con `FS_TOO_LARGE` en lugar de truncar; las mutaciones son solo de texto y rechazan binario o no UTF-8 con `FS_NOT_TEXT`; "The seam arms no I/O deadline" (cancelación por `AbortSignal` opcional por primitiva); los errores son `FsError` con códigos estables (`FS_NOT_FOUND`, `FS_STALE_VERSION`, `FS_AMBIGUOUS_EDIT`, `FS_NOT_TEXT`, `FS_TOO_LARGE`, `FS_EDIT_NOT_FOUND`, `FS_NOT_OBSERVED`, `FS_IO_ERROR`, `FS_SANDBOX_DENIED`) y los llamadores ramifican por código, nunca por texto. Eventos `fs/*`: `fs/write-intent` y `fs/edit-intent` son waterfalls de slot único ("the first listener decides outright and never calls `next()`"); `fs/observed` es fire-and-forget con un `FsObservation`.

### 7.2 Backend local (`dsh-fs-local`)

`cwd` (default `process.cwd()`) es **solo un default de resolución, no contención**: "absolute paths and `..` escape it". `diffBasisMaxBytes` default `10 MiB` limita cada lado del diff de sobrescritura (por encima devuelve `before: null`). Identidad por `realpath`: dos rutas al mismo archivo por enlaces comparten identidad y las escrituras aterrizan en el destino preservando el enlace. Publicación atómica: se prepara en un temporal exclusivo en un directorio privado junto al destino, `fsync`, y publicación; "an existing file's mode is preserved and Windows DACLs survive replacement". Un lock FIFO por destino serializa read→guard→write ("one wins, the rest see the new version and reject as stale") pero es **solo in-process**. La creación con guarda usa publicación por hard link y rechaza a un creador concurrente con `FS_NOT_OBSERVED`. El guardado de versión combina device, inode, tamaño, mtime en nanosegundos y ctime en nanosegundos. La detección binaria es asimétrica: las lecturas muestrean NUL solo en los primeros 8192 bytes, las ediciones escanean todo el búfer. `editText` mantiene el archivo entero (más la copia editada) en memoria, normaliza a LF y restaura el estilo de fin de línea dominante.

### 7.3 Valla de sandbox sobre `ctx.fs` (`dsh-fs-sandbox`)

`read-only` deniega toda mutación con `FS_SANDBOX_DENIED`; `workspace-write` permite solo si el destino se canonicaliza bajo la raíz del workspace o un área temporal de plataforma (`/tmp`, `os.tmpdir()`), "the same writable set the Seatbelt profile grants"; `danger-full-access` delega sin valla. Aviso central: "The fence is a policy check in trusted code over a model-controlled path — **not a kernel boundary**"; el TOCTOU residual resolve→syscall se estrecha re-canonicalizando justo antes de escribir pero **no** se elimina, y procesos hostiles quedan fuera de alcance (la aislación de kernel es trabajo de `ctx.shell`). Requiere `ctx.sandboxPolicy`; sin él no confina. La paridad valla/runner se deriva de una única función `writableRoots` compartida con el perfil Seatbelt.

### 7.4 Política de observación: "leer antes de editar" (`dsh-fs-observation-policy`)

La herramienta exige que el agente **lea un archivo antes de sobrescribirlo o editarlo**, y rechaza la mutación si el archivo cambió desde esa lectura. Tres estados por destino: no visto (*unseen*), confirmado ausente, o presente con versión.

- `fs/write-intent`: no visto o ausente confirmado → `{ kind: 'createIfAbsent' }`; presente observado → `{ kind: 'replaceIfVersion', version: vObserved }`.
- `fs/edit-intent`: no visto → `FS_NOT_OBSERVED`; ausente confirmado → `FS_NOT_FOUND`; en otro caso aporta la versión observada como base de compare-and-swap.
- Razón de política exacta: `edit requires reading "<path>" first`.
- Texto normalizado por la herramienta: `cannot modify "<path>": file has not been read — read the file, then retry`; para versión obsoleta se conserva la razón del proveedor y se añade `— re-read the file, then retry`.
- Leer una ruta inexistente **autoriza la creación con guarda** ("reading a missing file marks it confirmed absent, so a later `write` may recreate it through the guarded-create flow") y el proveedor preserva atómicamente a cualquier creador concurrente.
- El estado observado **no se persiste**: "a resumed session starts with no observations"; se descarta además al disponer el plugin (seguridad HMR).
- Lecturas directas por `ctx.fs` (fuera de la herramienta `read`) **no emiten** `fs/observed`: el archivo queda no observado y una edición posterior falla con `FS_NOT_OBSERVED`.
- Actores sin sesión de agente nunca satisfacen la política: sus ediciones lanzan `FS_NOT_OBSERVED` y sus escrituras resuelven siempre `createIfAbsent`, así que un llamador no-agente no puede sobrescribir un archivo existente por esta puerta.
- "Authorization is version freshness, not view completeness": cualquier lectura ventaneada autoriza una sobrescritura completa del archivo si no cambió.

### 7.5 Escritura atómica (`dsh-atomic-write`)

`writeFileAtomic(ruta, texto, { mode })` escribe un hermano de sufijo aleatorio abierto con creación exclusiva (`wx`) y luego hace `rename` sobre el destino. El abrir exclusivo "refuses to follow a symlink planted at a guessable temp path" y el `rename` reemplaza el propio enlace en lugar de escribir a través de él; `mode` es obligatorio "so the permission decision stays visible at every call site". En Windows la interferencia transitoria `EACCES`, `EBUSY` o `EPERM` se reintenta con retroceso exponencial acotado; si persiste, se elimina el temporal y el destino queda intacto. `withFileLock(ruta, fn)` crea un hermano `<filename>.lock` con `wx`; `EEXIST` identifica contención directamente y `EPERM` solo cuando un `lstat` fresco confirma que la ruta del lock existe. El lock registra el PID de su creador y lo elimina el titular en un `finally`; los contendientes retroceden exponencialmente y fallan al vencer `waitMs` (**default dos segundos**). Los lectores **nunca** toman el lock y un contendiente nunca borra un lock existente (la edad no prueba que su dueño paró; recuperar es acción de operador). Límite: "Atomic, not durable" — no hace `fsync` del archivo ni de su directorio.

## 8. Permisos y aprobaciones

### 8.1 Seam de aprobación (`dsh-user-approval`)

Dos políticas: **`ask`** (default, "delegates to the composed answerers") y **`never`** ("rejects every request deterministically before interactive dispatch — the strict headless stance for CI and unattended runs"). Vocabulario de resultado: `allowed-once`, `rejected`, `cancelled`, `unavailable`. **No existe** `allow-always`, ni regla recordada, ni revocación, ni almacén de concesiones. Sin answerer terminal las peticiones resuelven `unavailable` y **fallan cerrado**: "the service itself never prompts a human". Los answerers son listeners del waterfall `approval/request`; el orden entre hermanos "is not a policy-priority mechanism"; un listener que lanza falla cerrado a `unavailable` y un retorno fuera del vocabulario se normaliza a `unavailable`. La petición debe ocurrir **dentro de un turno abierto**: un llamador inactivo o entre turnos lanza antes de auditar nada. Se auditan `approval/asked` y `approval/decided`, ambos log-only; ni la UI de permisos ni los eventos de auditoría son contexto del modelo. `setPolicy(agent, policy)` cambia un agente vivo y encola un mensaje "changed by the user" para su siguiente paso. La petición **no lleva argumentos de herramienta**: el answerer ve el nombre de la herramienta, la razón y un id de llamada opcional.

Textos exactos que ve el modelo:

```markdown
Approval policy: ask. Operations that require approval may ask through the configured answerers; without an available answerer, the request fails closed.
```

```markdown
Approval prompts are disabled in this session: actions that require approval are rejected automatically — do not request sandbox escalation (do not set `sandbox_permissions`).
```

### 8.2 Presets (`dsh-permission-presets`)

Un preset = un modo de sandbox **más** una política de aprobación, bajo un único selector "Permissions". La tabla por defecto incluye los nombres `workspace-write` y `danger-full-access`; ejemplo del README:

```yaml
presets:
  workspace-write:
    sandbox: workspace-write
    approval: ask
  danger-full-access:
    sandbox: danger-full-access
    approval: never
defaultPreset: workspace-write
```

`defaultPreset` se infiere y es obligatorio cuando los defaults de composición no coinciden con ningún preset. `custom` está **reservado** para el estado derivado "no es un preset": no puede nombrar una entrada de la tabla ni persistirse. Cambiar de preset "changes only the knobs whose effective value differs". El comando de usuario es **`/permission`**: sin argumento informa el preset actual y la tabla; con argumento cambia a él. La escritura pasa por `setSandboxMode` (de `dsh-sandbox-policy`) y `setApprovalPolicy` (de `dsh-user-approval`), con el evento log-only `permission/preset` **antes** de los eventos de knob. Requiere un ejecutor bash confinante (que reporte `sandboxMode`) y el servicio de aprobación. Cambiar el default **no altera sesiones existentes**; un seed reanudado (incluido el vacío marcado por `session/end-seed`) preserva su permiso efectivo.

### 8.3 Flujos de autorización (`dsh-authorization`)

Distinto de la aprobación: aquí se obtienen credenciales conversando con un humano (sign-in tipo OAuth, código de un solo uso, elección de cuenta). Cada flujo se registra con la clave del registro que escribe, `<scope>/<id>` (p. ej. `llm-pi-ai/openai-codex`). `begin()` responde `{ status: 'authorized' }` solo si el registro se confirmó **y se observó** durante el intento, y `{ status: 'cancelled' }` si el humano rechazó o el llamador retiró. Errores: `NO_FLOW`, `ALREADY_IN_FLIGHT`, `NOT_COMMITTED`, `UNKNOWN_METHOD`. Un intento por credencial a la vez; `cancel(key)` retira el intento en curso; un "no" del humano es un resultado, no una avería. Nada revoca: cerrar sesión es `ctx.credentials.deleteRecord(key)`, que olvida el registro local sin avisar al emisor. No hay flujos reanudables: el intento vive en el proceso que lo inició.

## 9. Credenciales

### 9.1 Seam (`dsh-credentials`)

Dos espacios de claves **disjuntos**: referencias (`credentialRef`) con forma de variable de entorno POSIX (p. ej. `DEEPSEEK_API_KEY`), que la configuración nombra sin contener el valor (`apiKeyEnv: DEEPSEEK_API_KEY`), y registros (`credentialKey`) direccionados `<owner>/<id>` con `kind` `api-key` o `grant`. Operaciones: `resolve`, `describe`, `set`, `unset`; y `readRecord`, `describeRecord`, `listRecords`, `modifyRecord`, `deleteRecord`. Reglas: "An empty stored value is absent" (un valor vacío no puede almacenarse; se rechaza); en registros esa regla **no** aplica y un registro `api-key` sin clave ni variables de entorno es una afirmación deliberada de autenticación ambiente. `modifyRecord` es **la única vía de escritura** de registros: recibe el registro tal como está en el momento en que la escritura es exclusiva y devolver `undefined` deja la entrada intacta; la exclusión se mantiene entre procesos donde el almacén lo soporte. `describe`/`describeRecord` nunca devuelven el valor, solo `{ configured, source?, writable }`. Eventos: `credentials/reference-updated (ref)` y `credentials/record-updated (key)`; los cambios del entorno de proceso **no** son observables y nunca emiten. Proveedores keyring/helper-command/KMS: "none is shipped".

### 9.2 Almacén local (`dsh-credentials-local`)

Ruta por defecto: `<harness home>/.credentials.yaml`; `dshHome` resuelve `$DSH_HOME` y luego `~/.dsh`. Campos: `path`, `dshHome`, `watch` (default `true`), `debounceMs` (default `100`).

**Precedencia exacta** (gana el primero que tenga valor):

| Lugar | ¿Escribible? | Gana a |
|---|---|---|
| El entorno en que se lanzó (`DEEPSEEK_API_KEY=… dsh`) | no | todo |
| El archivo almacenado | sí (`set`/`unset`) | ambos `.env` |
| El `.env` del proyecto (`<invocation cwd>/.env`) | no aquí | el `.env` del home |
| El `.env` del home (`$DSH_HOME/.env`) | no aquí | nada |

Una clave del entorno de lanzamiento se reporta *read-only* y las escrituras a ella se rechazan; un valor guardado **anula** valores más antiguos del `.env`. Formato: YAML versionado con `version: 1` y solo dos secciones:

```yaml
version: 1
refs:
  DEEPSEEK_API_KEY: sk-…
records:
  llm-pi-ai/openai-codex:
    kind: grant
    payload:
      type: oauth
      access: eyJhbGciOi…
      refresh: rft_9f8e7d…
      expires: 1786000000000
```

Se rechazan ruidosamente raíz no-mapping, clave superior desconocida, clave no direccionable, valor vacío o mal tipado, etiqueta o campo de registro desconocido, claves duplicadas y YAML malformado; en recarga en vivo, el último contenido bueno sigue sirviendo con un aviso. El producto crea el archivo con permisos solo-propietario y en POSIX **se niega a cargar** un archivo legible por otro usuario (el error pide `chmod 600`); Windows no tiene modo que inspeccionar, así que la comprobación se omite "rather than faked". Advertencia de modelo de amenaza: "The agent is not another user: its tool processes run as you, so they can read the file like any other file you own. … That is discretion, not a boundary". Límites: "Same-reference concurrent writes are last-write-wins", "A same-UID process can read the document — the file-effect sandbox modes do not deny reads", "Atomic, not crash-durable".

## 10. Procesos, shell y ejecución

### 10.1 Seam de shell (`dsh-shell`)

`run` resuelve con resultado ante salida distinta de cero, timeout o cancelación; **solo** los fallos de infraestructura rechazan. `start` devuelve un handle de inmediato, sin timeout, sin id ni owner (los jobs viven en `ctx.jobs`). `resolve()` es el único lugar donde se aplican defaults y topes; `run`/`start` aceptan solo specs resueltos. **Marcador compartido de estado de salida**: `[exit code: N]` o `[killed by signal: X]`, con el helper `parseExitStatus`. Límites: no hay vocabulario de entrada interactiva (`stdin` se escribe una vez al arrancar y se cierra) ni concepto de sesión PTY en el seam.

### 10.2 Presupuestos por defecto de los ejecutores

Idénticos en `dsh-bash-local` y `dsh-pwsh-local`:

| Campo | Default |
|---|---|
| `cwd` | `process.cwd()` |
| `timeoutMs` | `120,000` |
| `maxTimeoutMs` | `600,000` |
| `maxOutputBytes` | `64,000` (el excedente va a archivo temporal) |
| `maxSpillBytes` | `67,108,864` |
| `graceMs` | `3,000` |

`bash` corre `['bash', '-c', command]` como "fresh, non-login `bash -c` process with no rc files". `pwsh` corre `pwsh -NoLogo -NoProfile -NonInteractive -Command <encoding preamble + command>` y resuelve el ejecutable desde `pwshPath` explícito, ubicaciones conocidas de Windows, PATH y Windows PowerShell 5.1 como último recurso. Entorno "model-friendly": bash fija `NO_COLOR=1 TERM=dumb PAGER=cat GIT_PAGER=cat`; pwsh usa `NO_COLOR=1 PAGER=cat GIT_PAGER=cat` y explícitamente **no** `TERM=dumb` ("a POSIX concept"); un valor explícito del llamador gana. Capas fijas: overrides de terminal, luego el `env` del llamador, y por último el snapshot confiable `dshEnv`. Los volcados son por proceso, directorio `0700`, nombres aleatorios, abiertos `0600` con `O_EXCL`, y los completados **no se borran**. En Windows un proceso forzado a terminar se asienta como **exit 1 sin señal** (`signal: null`): la clasificación por señal es solo POSIX.

### 10.3 Subproceso (`dsh-subprocess` / `dsh-subprocess-local`)

Resuelve ejecutables, arranca hijos o sesiones de terminal reales, transmite o recolecta salida acotada y termina **todo el rango gestionado**. El request es totalmente explícito (argv, cwd, una disposición de stdio por flujo, gracia de terminación, señal de aborto opcional, overrides de entorno) y "argv is never shell-interpreted". Disposiciones: `'pipe'`, `'inherit'`, u objeto de recolección con tope en memoria más `spill` opcional. Las lecturas son por offset y **no consumidoras**, de modo que un lector en segundo plano y una lectura final comparten el flujo; una lectura cuyo offset se salió de la cola en memoria es `lossy` y apunta al volcado. Saneado de entorno: los hijos nunca heredan secretos ambiente del arnés — "credential-shaped names and ambient `DSH_*` facts are scrubbed" — y el `env` explícito se fusiona después; la heurística de nombres es `*KEY*`/`*PASSWORD*`/`*SECRET*`/`*TOKEN*` (otros nombres como `*PASSPHRASE*` pasan), y un `undefined` explícito elimina una entrada ambiente ordinaria. Propietarios nativos: Linux usa scopes transitorios de user-systemd (`systemd-run --expand-environment=no`) para procesos y terminales; Windows usa un Job kill-on-close propiedad de un helper; macOS y Linux sin user-systemd usable caen a grupo de procesos / `taskkill` / observaciones de sesión con un aviso. `waitForExit()` resuelve solo cuando el proveedor prueba quiescencia; `dispose()` termina todo rango vivo; en una salida observable por JavaScript la finalización síncrona no crea promesas ni temporizadores y **no** afirma quiescencia, mientras `SIGKILL`, OOM fatal, caídas nativas y corte de energía necesitan supervisor externo. `spawnTerminal` asigna un PTY real (`node-pty`); en Windows SIGINT se entrega como escritura de entrada Ctrl-C (`\x03`) que conhost convierte en un evento CTRL_C de alcance de consola, y SIGTSTP y SIGHUP no están soportados.

### 10.4 Terminales persistentes (`dsh-terminal` / `dsh-terminal-bash`)

`ctx.terminals` ofrece sesiones persistentes con alcance de propietario: "Every session is owned by the exact agent that opened it". Códigos estables: `NO_BACKEND`, `NO_SESSION`, `FOREIGN_SESSION`, `SEND_ACTIVE`, `OWNER_NOT_LIVE`. Razones de asentamiento de un `send`: `stdin_read`, `inferred_idle`, `timeout`, `session_exit`. Solo un `send` activo por sesión (un segundo falla con `SEND_ACTIVE`). Las sesiones son **process-local** y no sobreviven al reinicio; no hay compartición entre agentes ni auto-arranque declarativo. El backend `dsh-terminal-bash` registra el tipo `shell` con dialecto `bash` (POSIX) o `pwsh` (Windows), con defaults `maxReadBytes` `262144`, `timeoutMs` `30000` y `disposeGraceMs` `3000`. **Valla de modo**: "Changing the effective sandbox mode is rejected while the owner still has open sessions or a spawn in progress", de modo que una terminal abierta con acceso amplio no puede sobrevivir a un downgrade; `danger-full-access` arranca el shell directamente y los modos confinados exigen un proveedor `ctx.sandbox` o el spawn falla antes de arrancar el shell. La cancelación marca la entrada en cola como cancelada y luego señaliza el grupo en primer plano con un **SIGINT real**; nunca emula la interrupción escribiendo `\x03`. Límites: salida orientada a líneas (sin aplicaciones de pantalla completa) y readiness heurística sin nivel exacto en macOS/Windows.

### 10.5 Ejecución de código (`dsh-code-runtime` / `dsh-code-runtime-worker-thread`)

`ctx.codeRuntime.run({ program, bindings, signal? })` ejecuta **un** programa escrito por el modelo contra funciones asíncronas del host; el consumidor es el modo PTC de `dsh-tools`, que expone `run_code`. El programa corre como cuerpo de una función asíncrona (`await` y `return` de nivel superior funcionan) y devuelve `result.value` (JSON sin pérdida), `result.logs` o `result.error`. `kind` de error, ortogonal: `exception`, `timeout`, `abort`, `worker-exit`, `invalid-output`, `output-limit`; `run()` solo rechaza por mal uso del seam. Descriptores del backend: `language` (`'typescript'`, `'python'`) e `isolation` (`'worker-thread'`, `'process'`, `'container'`) — "a label for deployments and diagnostics, not a security claim". Defaults del backend worker-thread: `computeMs` `60,000`, `maxWallMs` `600,000`, `maxOutputBytes` `67,108,864`, `maxOldGenerationSizeMb` `512`. Postura de confianza explícita: "Treat executed code as bash-equivalent: the package limits environment exposure and resource use, but does **not** isolate code from the host"; ofrece contención (isolate separado, entorno vacío sin credenciales ambiente ni flags de loader heredados, tope de heap, terminación dura), no una frontera de seguridad. **Los procesos del SO que un programa lanza sobreviven a `terminate()`**. El puerto hostil se valida porque el código del modelo puede alcanzar `parentPort` y falsificar tráfico. `'container'` no tiene implementación: "a hard security boundary awaits a container backend".

### 10.6 Comandos nativos (`dsh-native-command`)

`runNativeCommand(executable, args, signal)` es un envoltorio fino sobre `execFile`, **sin shell**: resuelve con `stdout`/`stderr` capturados y en fallo rechaza con `code` y ambos flujos adjuntos, de modo que el llamador distingue `ENOENT`, `ABORT_ERR` y fallo real de comando. Usa `windowsHide` para suprimir la consola transitoria de Windows. Apertura de rutas: `openNativePath`, `openNativeTextFile` (en macOS `open -t`), `revealNativePath`, `canOpenNativePath()`, `nativeFileManager()`; las rutas WSL se traducen con `wslpath -w`, y "Callers must authorize the absolute file path before invoking either operation". Para Explorer se acepta el código de salida **1** como handoff delegado. Sin acotado de salida: ambos flujos se bufferizan sin límite en memoria.

## 11. Jobs en segundo plano

### 11.1 Contrato (`dsh-jobs`)

Cada job recibe un id estable **`<kind>-N`**, por ejemplo `bash-1`. Estados: `running` y `stopping` (no terminales) y los terminales `completed`, `killed`, `failed`. **Frontera de propiedad**: "A job belongs to the agent session that started it: another agent cannot read or stop it"; como los ids son predecibles, "this fence is authorization, not secrecy". Un job sin dueño queda abierto a cualquier llamador y dura hasta que se disponga el servicio. Arrancar trabajo exige un **controlador** que sirva al propietario (lo aporta `dsh-tool-jobs`); sin él `start()` falla nombrando el controlador ausente. Asentamiento: "Settlement is first-wins, and completion is announced last" — un registro terminal, se liberan los que esperan y una ronda de notificación a listeners. Herramientas de cara al modelo: `job_output`, `job_list`, `job_kill`. Composición mínima:

```yaml
- name: '@deepseek-ai/dsh-jobs-local'
- name: '@deepseek-ai/dsh-tool-jobs'
```

Límites: contrato in-process; la salida de flujo tiene **un solo cursor consumidor**; el trabajo en primer plano no puede promoverse a segundo plano.

### 11.2 Registro local (`dsh-jobs-local`)

`maxConcurrentJobsPerOwner` default **`10`**, contando `running` + `stopping` por propietario exacto; todos los jobs sin dueño comparten un cubo aparte a nivel de servicio y el historial terminal no ocupa capacidad. Al llegar al tope, `start()` falla **antes** de ejecutar el productor, con un error que nombra el límite e indica matar un job innecesario, esperar a que termine y reintentar: el registro "neither queues nor preempts". Los jobs pertenecen a su dueño y backend, no a la herramienta productora, así que recargar productor o controlador no los detiene; al disponer el agente dueño sus jobs se cancelan, se esperan sus productores y se eliminan sus instantáneas. Persistencia: **in-memory** — "Jobs are process-local — records die with the harness process"; no hay durabilidad entre reinicios (haría falta otro backend con el mismo contrato). Un `cancel` que retorna sin asentar `done` es indistinguible de una parada lenta y puede estancar el desmontaje reteniendo una plaza de capacidad.

## 12. Adjuntos, referencias `@file` y entorno de shell

### 12.1 Adjuntos (`dsh-attachment` / `dsh-attachment-local`)

Imágenes: se validan y **normalizan** antes de aceptar el mensaje; formatos de origen **PNG, JPEG, WebP y GIF**. Cualquier otro archivo se guarda **byte a byte**, sin límite de tipo ni de tamaño, y el modelo lo lee bajo demanda mediante una ruta de solo lectura guardada (recibe una línea con nombre, tamaño, digest y ruta). Defaults de admisión:

| Campo | Default |
|---|---|
| `maxImageBytes` | `20 MiB` |
| `maxImagesPerMessage` | `20` |
| `maxMessageImageBytes` | `200 MiB` |
| `maxImagePixels` | `64,000,000` |
| `maxImageDimension` | `8192` |
| `normalizedImageMaxPixels` | `2048 × 2048` |
| `normalizedImageMaxDimension` | `8192` |
| `normalizedImageMaxBytes` | `4 MiB` |
| `imageCompressionConcurrency` | `2` |

Rutas bajo el home del arnés: imágenes en `<DSH_HOME>/attachments/v1/objects/<sha256-prefix>/<sha256>`, bytes genéricos en `<DSH_HOME>/attachments/v1/file-objects/<digest-prefix>/<digest>`, enlaces duros de lectura en `<DSH_HOME>/attachments/v1/files/<digest-prefix>/<digest>/<name>`, versiones de petición en `<DSH_HOME>/attachments/v1/request-images/` y preparación en `v1/tmp`. Deduplicación: bytes iguales → un solo objeto y un solo id `sha256:`. Durabilidad: "Durability by fsync chain, not existence" — antes de la primera escritura se sincroniza cada directorio antecesor del home hasta la raíz una vez, luego se publica con enlace duro atómico exclusivo y se sincronizan los directorios de publicación (en Windows el journaling de metadatos cubre la durabilidad de la entrada). Normalización: se aplica orientación EXIF, se eliminan metadatos y perfiles de color, se preserva la transparencia y el ráster se reduce bajo el presupuesto de píxeles y el tope de lado largo; alfa usa **WebP** y opacas **JPEG** en la escalera de calidad **85/75/60**, retiniendo la salida más pequeña si ninguna cumple el objetivo de bytes; un GIF animado queda **estático** (solo el primer fotograma). **Nunca se borran**: "Attachments are never deleted — stored images and files are retained indefinitely; nothing removes them automatically" (y son locales a una máquina). El historial durable excluye rutas del navegador, URLs del proveedor, rutas de almacenamiento local y base64; los borradores no enviados no se guardan.

### 12.2 Referencias `@file` (`dsh-file-reference` / `-local`)

Gramática: un token `@path` al inicio de la entrada o tras un espacio dispara la completación (un `@` dentro de otro token, como un correo, no); `@"path with spaces"` abre una mención entrecomillada y un candidato de directorio mantiene la comilla abierta tras su barra final. **Seleccionar un candidato nunca lee ni adjunta contenido**: el modelo debe llamar a una herramienta de sistema de archivos para inspeccionar el archivo. Config del proveedor local: `maxResults` (default `20`), `maxEntries` (default `50000`), `excludedDirectories` (default `['.git', 'node_modules', 'dist', 'build', 'out', 'coverage', 'target', '.next', '.nuxt', '.turbo', '.venv', '__pycache__', '.pytest_cache', '.mypy_cache', '.gradle']`). Los enlaces simbólicos de directorio **nunca** se siguen; tras cualquier resultado de herramienta el índice se marca obsoleto y la siguiente consulta responde desde él mientras la reconstrucción ocurre en segundo plano; `.gitignore` no influye. Cuando el agente tiene herramienta `read`, el proveedor aporta esta sección estable de prompt de sistema:

```markdown
Tokens prefixed with @ are workspace paths the user explicitly referenced, relative to the workspace root. A trailing slash marks a directory: list it when its contents matter. Anything else is a file: use the read tool when its contents are needed, and do not claim to have inspected it before reading. @"..." quotes a path containing spaces.
```

### 12.3 Entorno gestionado de shell (`dsh-shell-env`)

Toda llamada de shell recibe `DSH_HOME` (home absoluto del arnés), `DSH_SHELL=1` y, en llamadas de agente, `DSH_SESSION_ID`. Los built-ins están **reservados** (reclamarlos falla el cargado del plugin, igual que dos contribuyentes con la misma clave); una clave `DSH_*` debe ser mayúsculas con guiones bajos y una descripción ausente falla el registro. El entorno se reconstruye por llamada: el ejecutor **descarta** los valores `DSH_*` heredados y fusiona la instantánea del registro, de modo que arneses anidados y agentes padre/hijo concurrentes no filtran identidades obsoletas; `process.env` nunca se modifica. El home resuelve config `dshHome`, luego `$DSH_HOME` ambiente, luego `~/.dsh`.

## 13. Workspace y utilidades

`dsh-workspace` mantiene `ctx.workspaceRegistry`: lista ordenada y persistente de directorios de proyecto y de las sesiones ejecutadas en cada uno. Dominio durable `workspace` (**version 2**) con tabla `workspaces` y estado global `workspaceIds` (orden autoritativo), `archivedSessionIds` y `pendingMutation` opcional. Unicidad por `fs.realpath`: "a symlink to an owned directory collides, and uniqueness is string equality of canonical paths". Se aceptan rutas absolutas existentes, incluidas raíces como `C:\`; se rechazan rutas relativas, rutas relativas a unidad como `C:work`, rutas inexistentes y archivos. **Eliminar un proyecto nunca borra datos**: la carpeta, los archivos y los historiales quedan intactos y esas sesiones pasan a no agrupadas; volver a añadir el mismo directorio crea un proyecto nuevo y vacío. Ocultar una sesión la quita de la lista visible conservando sesión, historial y puesto; el archivado es unidireccional. Invisible para el modelo: cero tokens.

Utilidades:

- `dsh-util-workspace-path`: helpers de ruta seguros para navegador y gramática `dsh-resource://file/session/<sessionId>/<path>` (la sesión autoriza la lectura del Host); la forma `absolute/<path>` sigue siendo parseable pero no lleva sesión autorizante, así que el proveedor de archivos no puede leerla. Las barras iniciales siguen formando parte de la ruta: `/etc/hosts` es `dsh-resource://file/session/s//etc/hosts` y una unidad Windows es `dsh-resource://file/session/s/C:/x/y.txt`. La resolución es **léxica**: no accede al sistema de archivos ni canonicaliza `.` y `..`; la abreviatura de home es solo POSIX.
- `dsh-util-time`: `canonicalClientTimeZone(value)` admite `UTC` o un nombre IANA `Area/Location` y devuelve la forma canónica de la plataforma; responde `undefined` para un valor en blanco, con relleno, abreviado, de un solo segmento o no soportado. Solo valida y canonicaliza, no formatea horas; los códigos de rechazo los pone cada frontera (`session/invalid-time-zone`, `subagent/invalid-time-zone`).
- `dsh-util-values`: `isJsonValue`, `snapshotJsonValue`, `deepFreeze`, `deepEqualJson`, `assertNever`. Solo acepta raíces JSON sin pérdida (`null`, booleanos, números finitos distintos de cero negativo, cadenas, arrays intrínsecos densos, registros planos o de prototipo nulo con claves enumerables); rechaza ciclos, arrays dispersos, propiedades símbolo o no enumerables, funciones e instancias de clase. `deepFreeze` deja deliberadamente mutables los `AbortSignal` vivos.
- `dsh-util-crypto`: `randomUUID()` (RFC 9562 v4 con `crypto.getRandomValues`), `bytesToBase64`, tipo `Uuid`. Existe porque `crypto.randomUUID` es API de contexto seguro: una página servida por HTTP plano en una dirección de LAN no la tiene.
- `dsh-timeout`: `clampTimeout(requested, DEFAULT, MAX, nombre)`, `deadline(upstream, timeoutMs, code)`, `timeoutOf(signal, code)`, `idleWatchdog(upstream, idleMs, code)`, `MAX_TIMER_DELAY_MS`. `deadline` fusiona el temporizador local con la cancelación ascendente vía `AbortSignal.any` y "adopts the reason of whichever source aborts first"; la señal **solo notifica**, el llamador debe adjuntar su propia terminación. `timeoutMs <= 0` es vocabulario interno que desactiva el temporizador local; cero nunca es un valor público para desactivar timeouts. El `idleWatchdog` solo cuenta tiempo esperando lecturas del proveedor (el tiempo de "pensar" del consumidor no cuenta). "Local file `read`/`write`/`edit` take no `timeoutMs`: file IO runs untimed".

## 14. Datos duros

### 14.1 Cobertura de lectura

- **READMEs leídos: 40 de 40** (100 %) del grupo asignado, cada uno con la herramienta `read`.
- **Paquetes sin README.md: 0**. Los 40 directorios existen y todos contienen `README.md` no vacío; el rango de tamaño va de 2.535 bytes (`dsh-util-crypto`) a 18.475 bytes (`dsh-sandbox-windows-acl`).
- Inventario leído: `dsh-sandbox`, `dsh-sandbox-local`, `dsh-sandbox-policy`, `dsh-sandbox-windows-acl`, `dsh-fs`, `dsh-fs-local`, `dsh-fs-sandbox`, `dsh-fs-observation-policy`, `dsh-pwsh-local`, `dsh-pwsh-sandbox`, `dsh-bash-local`, `dsh-bash-sandbox`, `dsh-subprocess`, `dsh-subprocess-local`, `dsh-jobs`, `dsh-jobs-local`, `dsh-terminal`, `dsh-terminal-bash`, `dsh-shell`, `dsh-shell-env`, `dsh-user-approval`, `dsh-permission-presets`, `dsh-authorization`, `dsh-credentials`, `dsh-credentials-local`, `dsh-attachment`, `dsh-attachment-local`, `dsh-file-reference`, `dsh-file-reference-local`, `dsh-code-runtime`, `dsh-code-runtime-worker-thread`, `dsh-win32-process`, `dsh-atomic-write`, `dsh-workspace`, `dsh-util-workspace-path`, `dsh-util-time`, `dsh-util-values`, `dsh-util-crypto`, `dsh-timeout`, `dsh-native-command`.

### 14.2 Tabla de modos de sandbox y qué permiten

| Modo (nombre exacto) | Permite | Bloquea | Default | Notas |
|---|---|---|---|---|
| `read-only` | Lecturas; escritura solo en sumideros requeridos (nodo `/dev/null` en `/dev`) | Toda otra escritura | Sí, en `dsh-sandbox-policy` | `partial` en Windows: sin grants explícitos, pero Everyone sigue siendo autoridad ambiente |
| `workspace-write` | Escrituras bajo la raíz del workspace de la sesión y bajo el área temporal del backend | Escrituras fuera de esas raíces | No (opt-in explícito) | bash: `/tmp` (efímero en bwrap, host en Landlock, `/private/tmp` + temp por usuario en Seatbelt); Windows: workspace + temp privado con `TMP`/`TEMP` reescritos; `partial` en Windows por Everyone y hard links |
| `danger-full-access` | Todo; el proveedor no se consulta | Nada | No | `sandbox: { mode, denied: false }`; "an explicit unconfined mode, not a wider sandbox profile" |

Escalera de escalada: `read-only` → `workspace-write` | `danger-full-access`; `workspace-write` → `danger-full-access`. `run`/`start` con política confinada y sin runner usan fail-closed (`SANDBOX_UNAVAILABLE`), nunca passthrough sin confinar.

### 14.3 Cadenas exactas de referencia rápida

Modos: `read-only`, `workspace-write`, `danger-full-access`. Políticas de aprobación: `ask`, `never`. Resultados de aprobación: `allowed-once`, `rejected`, `cancelled`, `unavailable`. Campos de escalada: `sandbox_permissions`, `justification`. Marcador de denegación: `[sandbox: file access denied under <mode> mode]`. Fail-closed: `SANDBOX_UNAVAILABLE`. Runner Windows: `windows-acl-run: <detail>` (stderr, exit 127). Valla fs: `FS_SANDBOX_DENIED`. Salida de shell: `[exit code: N]`, `[killed by signal: X]`. Comando de usuario: `/permission`. Eventos de política: `sandbox/mode`, `permission/preset`. Completitud: `full`, `partial`.

### 14.4 "No consta en el README"

- Valores concretos de la escalera temporal del ACL de Windows (p. ej. el intervalo exacto de reintento): **no consta en el README**; remite a `src/index.ts`.
- Lista literal de cadenas de `denialSignatures` y `runnerFailureRules` por runner: **no consta en el README** de `dsh-sandbox-local`; remite a `src/index.ts`.
- Nombres exactos de códigos de error del vocabulario de `dsh-jobs` más allá de los estados: **no consta en el README**.
- Nomenclatura exacta de los ficheros de volcado (*spill*): **no consta en el README**; solo el directorio `0700`, el modo `0600` y `O_EXCL`.
- Ruta por defecto concreta del home del arnés en Windows: **no consta en el README**; solo se documentan `$DSH_HOME` y `~/.dsh`.
- Versión de esquema del archivo de credenciales distinta de `version: 1`: **no consta en el README** (solo se menciona una migración desde un formato plano pre-release).
