# Notas locales verificadas — instalación DSH de esta máquina

Fecha de reconocimiento: 2026-09-16 16:18 (America/Lima, GMT-5).

## Versiones y rutas reales

| Dato | Valor verificado |
|---|---|
| `dsh --version` | `0.1.5-rc.1` |
| Node.js | `v24.20.0` |
| `DSH_HOME` | `C:\Users\User\.dsh` |
| `DSH_WEB_URL` | `http://127.0.0.1:3080` |
| `DSH_SESSION_ID` (esta sesión) | `session-f9d316ac-ae12-4603-b0d8-f9f1fedbd1cc` |
| `DSH_SHELL` | `1` |
| Paquete global | `C:\Users\User\AppData\Roaming\npm\node_modules\@deepseek-ai\dsh\` |
| Repositorio declarado | `git+https://github.com/deepseek-ai/deepseek-harness.git` (directory: `apps/cli`) |
| Licencia del paquete | MIT |
| Entrada CLI | `lib/bin.js` |

## Salida literal de `dsh --help`

```
Usage: dsh [options] [command] [args...]

dsh: boot a DeepSeek Harness profile — an ordered stack of plugin-bundle patch
layers under your own overrides.

Options:
  -V, --version                  output the version number
  --profile <name>               the profile under $DSH_HOME/profiles to boot
  --from-default-profile <name>  initialize a new custom profile from a shipped
                                 profile template
  --patch <path>                 extra patch-list overlay applied after the
                                 profile layer (repeatable)
  --dump-config                  print the composed profile tree and exit
  --dump-default-config          print the profile tree without its user layer
                                 or --patch overlays and exit

Commands:
  web [options] [args...]        boot the web profile (alias of --profile web);
                                 the web app's own flags follow
  plugin [options] [args...]     manage a profile's plugins by forwarding the
                                 remaining arguments to pnpm in the profile
                                 directory
```

## Estado del perfil `web` (el único perfil instalado)

`C:\Users\User\.dsh\profiles\web\package.json`:

```json
{
  "name": "dsh-profile-web",
  "private": true,
  "dependencies": {},
  "dsh": {
    "profile": {
      "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"],
      "patchReload": "live"
    }
  }
}
```

- `cordis.patch.yml` del perfil: `[]` (capa de usuario vacía).
- `cordis.yml`: `[]` con el comentario «Edit cordis.patch.yml, not this file».
- `settings.yaml`: `ui-theme.preference: light`, onboarding `welcomeNoticeVersion: 2026-08-13.1`.
- Directorios en `$DSH_HOME`: `profiles/`, `sessions/`, `storages/`, `attachments/`, `llm-deepseek/`.
- No hay plugins de terceros activos en el perfil: `profiles/node_modules` sólo contiene dependencias transitivas de `@deepseek-ai/*`.

## Dónde vive el estado

- Sesiones por workspace: `$DSH_HOME\sessions\<workspace-escapado>\<session-id>\session.v3.jsonl.zstd`.
  - Ejemplo real: `...\--C-Users-User-Downloads-dsh-testing--\session-f9d316ac-...\session.v3.jsonl.zstd` (136,4 KB).
  - El nombre del directorio de workspace sustituye `\` y `:` por `-`.
- Registro de workspaces y sesiones: `$DSH_HOME\storages\workspace.json`
  (contiene `path`, `title`, `sessionIds`, `createdAt`, `updatedAt`).
- Credenciales: `$DSH_HOME\.credentials.yaml`; identificador anónimo: `$DSH_HOME\.anonymous-user-id`.
- Adjuntos e imágenes: `$DSH_HOME\attachments\v1\{objects,request-images,tmp}`.

## Material propio del usuario sobre DSH

| Ruta | Contenido |
|---|---|
| `C:\Users\User\Downloads\dsh\referencia-api-cliente.txt` | 736 líneas, 116 entradas de tipos de la API cliente de plugins (slots, stores, sesión, temas, locales, conexión) |
| `C:\Users\User\Downloads\dsh\dsh-browser-notas.md` | Notas de instalación de `dsh-browser` + extensión MV3, rc.1 vs rc.2 |
| `C:\Users\User\Downloads\dsh\cambiar-a-rc2.ps1` | Script de actualización rc.1 → rc.2 con parada del servidor, verificación de `/ext/bridge-config` |
| `C:\Users\User\Downloads\plugins-extra\` | 6 plugins propios + `notificaciones-escritorio` (plugin dinámico Cordis) |
| `C:\Users\User\Downloads\dsh\.dsh\skills\` | Skills propias instaladas: `docx` (con scripts y esquemas OOXML) y `frontend-design` |
| `C:\Users\User\Downloads\dsh\demo\clima-lima.html`, `informes-demo\*.md` | Entregables de ejemplo generados con DSH |

### Anatomía de un plugin cliente propio (ejemplo real: `dsh-shimmer-plugin`)

```
package.json      -> declara dsh.bundle.patch y dsh.client
cordis.patch.yml  -> capa que aplica el perfil al listar el bundle
lib/index.js      -> mitad host (apply vacío si es sólo cliente)
lib/client.js     -> mitad navegador, exportada como "./client"
```

```json
"dsh": {
  "bundle": { "patch": "./cordis.patch.yml" },
  "client": { "platform": "web", "inject": ["@deepseek-ai/dsh-client-ui-workspace"] }
}
```

```yaml
- insert:
    - id: ui-shimmer
      name: dsh-shimmer-plugin
```

Instalación y desinstalación:

```powershell
dsh plugin --profile web add ./dsh-shimmer-plugin
dsh --profile web --dump-config     # verificar que la capa aparece
dsh plugin --profile web remove dsh-shimmer-plugin
```

### Plugins dinámicos (Cordis) vs estáticos

- Dinámicos: viven en memoria del proceso, se crean con las herramientas `cordis_define` (`kind: "new"`) y `cordis_run`, no sobreviven al reinicio ni se comparten entre sesiones, y un plugin con mitad de navegador requiere aprobación en la interfaz (Run card).
- Estáticos: registrados en la composición del deployment y construidos para web; se cargan en todas las sesiones pero exigen modificar la composición y reconstruir artefactos.
- El Host no tiene push hacia el Client en plugins dinámicos: el Client sondea (patrón usado en `notificaciones-escritorio`: `ntfy.drain` cada 1,2 s).
