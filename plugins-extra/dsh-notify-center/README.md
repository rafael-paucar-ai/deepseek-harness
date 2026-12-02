# dsh-notify-center

**Centro de notificaciones para DeepSeek Harness (DSH).** Avisa cuando una tarea
termina —y cuando algo falla— y el aviso aparece en **todas las sesiones** de la GUI
web: campana con contador en el pie del sidebar, panel compartido con el historial
y avisos flotantes. Opcionalmente, también notificaciones del sistema operativo.

Este paquete es la versión **estática** (de deployment): se instala en un perfil de
`dsh`, persiste entre reinicios y se carga en todas las sesiones.

---

## 1. Qué notifica

| Evento del harness | Aviso | Sesión de origen |
|---|---|---|
| Fin de tarea: `agent/status` pasa de `running` a `idle` | ✅ Tarea terminada (`⏹️` interrumpida, `🚧` bloqueada, `⚠️` límite de tokens o error) | sí |
| `agent/error` | ⚠️ Error del agente | sí |
| Trabajo en segundo plano terminado | ⚙️ Trabajo en segundo plano terminado | sí |
| `workflow/end` | 🔁 Workflow terminado | — |
| `subagent/end` | 🤖 Subagente terminado | — |

El aviso de fin de tarea no dice solo "terminó": adjunta el **motivo real** de fin de
turno (`completed`, `aborted`, `blocked`, `max-tokens`, `error`), la **duración** del
turno y un **extracto** del último mensaje del asistente, leídos de la cola del log de
la sesión. Los subagentes no generan avisos de "tarea terminada" (avisarían por
duplicado: tienen su propio evento).

## 2. Por qué el aviso se ve en todas las sesiones

| Pieza | Slot | Alcance |
|---|---|---|
| Campana 🔔 con contador de pendientes | `sidebar.footer.action` | root — el pie del sidebar existe en **todas** las pantallas |
| Avisos flotantes (toasts) | `shell.overlay` | root — capa flotante por encima de todas las columnas |
| Panel del centro de notificaciones | `shell.overlay` | root — mismo panel en cualquier sesión |

El Host mantiene **un único registro** de avisos con ids crecientes y el navegador lo
lee con `GET /notify/list?since=<id>`. La lectura **no vacía** la cola, y cada pestaña
lleva su propio cursor: si tienes dos sesiones abiertas en dos pestañas, **las dos ven
el mismo aviso**. (Un `drain` destructivo —el patrón habitual— se lo entregaría solo a
la primera que preguntase.)

## 3. Qué muestra cada aviso

- Título del evento y hora (relativa: "hace 2 min").
- **Sesión de origen**: workspace + título real de la sesión (servicio `sessionTitle`),
  con la marca `(esta sesión)` cuando coincide con la que estás viendo.
- Resumen en español del motivo del cierre.
- Extracto de la última respuesta del agente (se despliega al hacer clic).
- Datos técnicos: duración del turno, motivo, si la respuesta quedó interrumpida.

Filtros del panel: **Todas** · **Sin leer** · **Esta sesión**. Acciones: *Marcar leídas*,
*Limpiar todo*. El aviso se cierra con `Esc` o haciendo clic fuera.

## 4. Instalación

```powershell
dsh plugin --profile web add link:C:\Users\User\Downloads\plugins-extra\dsh-notify-center
```

Con `link:` el perfil apunta a esta carpeta: cómodo mientras la editas, pero **si mueves
o borras la carpeta el plugin deja de resolver** (y el arranque falla de forma ruidosa).
Para una instalación independiente de la ruta, empaqueta y usa el `.tgz`, o publica en
npm y añade el nombre del paquete.

### Reinicio obligatorio

`dsh web` compone su grafo de plugins **al arrancar**. El perfil tiene
`patchReload: live`, pero eso solo vigila los ficheros de parche, **no** la lista de
bundles: un bundle nuevo necesita reinicio.

1. Detén `dsh web` (Ctrl+C) y vuelve a lanzarlo.
2. Refresca la página de la GUI (`http://127.0.0.1:3080`).
3. En la consola del navegador debe aparecer: `[notify-center] activo — 0 aviso(s)…`.
4. En la consola del Host: `[notify-center] activo — N aviso(s) restaurado(s)…`.

Si ya estaba en marcha el servidor cuando instalaste, este aviso llega en el siguiente
arranque. La comprobación **sin reiniciar** es ver la fila en la composición:

```powershell
dsh --profile web --dump-config | Select-String "notify-center"
```

Debe salir:

```
# == dsh-notify-center
- id: notify-center
  name: dsh-notify-center
```

## 5. Verificación

```powershell
# Estado del Host: contadores, registro, diagnóstico del bundle navegador.
Invoke-WebRequest http://127.0.0.1:3080/notify/state -UseBasicParsing | Select-Object -Expand content

# Lectura incremental (lo mismo que hace el panel).
Invoke-WebRequest "http://127.0.0.1:3080/notify/list?since=0" -UseBasicParsing | Select-Object -Expand content
```

En `browserHalf` del estado: `registered: true` significa que la mitad navegador
quedó registrada en la tabla de módulos del cliente (es decir, la campana va a
aparecer). Si sale `false` y el plugin está instalado, falta el reinicio de `dsh web`.

> **Si `/notify/state` devuelve 404** con el plugin instalado, el proceso en marcha no
> tiene la mitad Host cargada: falta reiniciar `dsh web`. Ojo: en ese estado el plugin
> **sí** sigue capturando tareas y guardándolas en disco, pero el navegador no puede
> leerlas (el panel muestra "Sin conexión con el Host"). Al reiniciar, esos avisos
> aparecen en la campana como pendientes.

Prueba funcional **sin navegador ni servidor** (30 comprobaciones: eventos de fin de
tarea, rutas, persistencia, carga del bundle, toasts, panel, filtros, servicios que
llegan tarde y reinicio del Host):

```powershell
node smoke-test.cjs
```

Prueba funcional en la GUI: pide a un agente cualquier tarea corta. Al terminar deben
aparecer el toast y el contador de la campana incrementado. Con dos pestañas abiertas
en sesiones distintas, el aviso sale en **las dos**.

## 6. Estructura

```
package.json        declara dsh.bundle.patch y dsh.client (platform: web)
cordis.patch.yml    fila que inserta el plugin en la composición del perfil
lib/index.js        mitad Host: escucha eventos, mantiene el registro, sirve /notify/*
lib/client.js       mitad navegador: campana, panel y toasts (window.__ModuleLoader__)
smoke-test.cjs      prueba funcional de las dos mitades y del descubrimiento
```

## 7. Detalles técnicos

- **Rutas**: `GET /notify/list?since=<id>&limit=<n>` (no destructiva),
  `GET /notify/state` (diagnóstico, no consume), `POST /notify/clear` (vaciar el
  registro). Sin servicios `@Remote` nuevos: se evita el codegen de typert del monorepo.
- **Persistencia**: `$DSH_HOME/notify-center/log.json`, escritura atómica (tmp + rename)
  con retardo de 400 ms para agrupar ráfagas. Cualquier error de disco se registra en
  `/notify/state` y **nunca** interrumpe el plugin.
- **Memoria**: el registro se recorta a 300 avisos; el panel guarda 300 en el navegador.
- **Preferencias locales** (`localStorage`, clave `dsh-notify-center:v1`): cursor,
  avisos leídos, filtro y avisos del sistema. El estado de "leído" es del navegador, no
  del Host: el registro compartido es la fuente de verdad de *qué pasó*.
- **Avisos del sistema**: desactivados por defecto; se activan desde el panel y piden
  permiso en ese momento (no en el arranque). El navegador debe tener permiso para el
  sitio: `chrome://settings/content/notifications`.
- **Tema**: los colores se declaran como variables propias y se conmutan con
  `body[data-ds-dark-theme]`, así que el panel sigue al tema claro/oscuro del shell.
- **Sondeo**: cada 2,5 s. Si el Host no responde, el panel lo indica ("Sin conexión con
  el Host") y sigue reintentando.
- **Idioma**: los textos del plugin están en español (no usa el sistema de locales, que
  exige diccionario `zh` + `en`).
- **Servicios que llegan tarde**: `webServer` y `jobs` no se leen en línea al aplicar.
  El Loader no garantiza el orden de montaje, así que en un arranque real el webserver
  todavía no existe cuando este plugin aplica; leerlo con `ctx.get()` dejaba al plugin
  **sin rutas** (capturaba los eventos y no podía servirlos al navegador). Ahora se
  esperan con `ctx.inject([...])`, que además deshace el registro si el servicio
  desaparece. `sessionTitle` y `clientModules` sí se consultan en el momento de usarlos,
  con respaldo si aún no están.

## 8. Límites conocidos

- **Rutas sin autenticación propia.** El webserver de DSH escucha solo en loopback y no
  lleva autenticación; estas rutas quedan fuera de `/api`, así que cualquier proceso
  local puede leer el registro (títulos de sesión y extractos de respuestas). No expongas
  la GUI en `0.0.0.0`.
- **Un aviso de fin de tarea por transición `running → idle` de agentes raíz.** Si el
  plugin se carga a mitad de un turno no hay duración, pero el aviso sí sale.
- **El extracto se limita** a los últimos 400 eventos del log y a 400 caracteres.
- **Los subagentes no heredan avisos**: `subagent/end` sí se registra, pero un aviso de
  "tarea terminada" solo se emite para agentes raíz.
- **Sin descarte individual en el Host**: "Limpiar todo" vacía el registro compartido
  para todas las pestañas (es una acción deliberada del panel).

## 9. Desinstalación

```powershell
dsh plugin --profile web remove dsh-notify-center
```

Reinicia `dsh web`. Para borrar también el historial:
`Remove-Item -Recurse "$env:USERPROFILE\.dsh\notify-center"`.
