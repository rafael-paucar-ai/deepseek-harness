# dsh-ntfy-desktop

Notificaciones de escritorio para **DeepSeek Harness**: el sistema te avisa cuando
el agente termina una tarea, falla, o finaliza un workflow, un subagente o un
trabajo en segundo plano. Incluye toasts de respaldo en la página.

Este paquete es la versión **estática** (deployment) del plugin: se instala en un
perfil de dsh y **persiste entre reinicios** y para todas las sesiones.

## Qué notifica

| Evento | Notificación |
|---|---|
| Agente termina de responder (`running → idle`) | ✅ Tarea terminada |
| Un turno/paso del agente falla | ⚠️ Error del agente |
| Un workflow termina | 🔁 Workflow terminado (nombre + motivo) |
| Un subagente termina | 🤖 Subagente terminó |
| Un trabajo en segundo plano termina | ⚙️ Trabajo terminado (label + estado) |

Nota: esta versión notifica para todos los **agentes raíz** del proceso (excluye
subagentes, que ya avisan por su propio evento).

## Instalación

Desde la carpeta donde está este paquete:

```sh
dsh plugin --profile web add ./dsh-ntfy-desktop
```

Después **reinicia el perfil** (detén y vuelve a lanzar `dsh --profile web`) y
recarga la página del navegador. El plugin queda cargado automáticamente en cada
arranque: persistencia total.

## Verificación

- Abre `http://127.0.0.1:3080/ntfy/debug` en el navegador: verás los contadores
  del Host (eventos recibidos, notificaciones encoladas).
- Pide a cualquier agente que ejecute un workflow pequeño o un trabajo en segundo
  plano: debería aparecer la notificación de escritorio y el toast.
- Al recargar la página debe aparecer un toast de arranque con el estado del
  permiso de notificaciones.

## Estructura

- `lib/index.js` — mitad Host: escucha eventos, encola y sirve `/ntfy/drain`.
- `lib/client.js` — mitad Client: sondea `/ntfy/drain`, notifica (API
  `Notification`) y muestra toasts.
- `cordis.patch.yml` — fila de composición que inserta la mitad Host.

## Detalles técnicos

- Sin servicios `@Remote` nuevos (evita typert codegen): el Host sirve la cola por
  HTTP vía `webServer.register` en `/ntfy/drain` y el Client la sondea con `fetch`
  cada 1,5 s.
- El handler de drenado devuelve **copia** (`splice`) — devolver la referencia
  vaciada hace que el cliente reciba `[]`.
- La API `Notification` se comprueba con `typeof window` por seguridad.
- Si no ves los popups de Windows, revisa: No molestar (Win+A), navegador
  habilitado en Ajustes → Sistema → Notificaciones, y el permiso del sitio en
  `chrome://settings/content/notifications` (o Edge equivalente).
