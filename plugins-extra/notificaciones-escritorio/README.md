# 🔔 Notificaciones de escritorio para DeepSeek Harness

Plugin **dinámico de Cordis** que genera notificaciones de escritorio cuando el
agente termina una tarea. Creado para DSH y probado en la sesión original.

## Qué notifica

| Evento | Notificación |
|---|---|
| El agente termina de responder (`running → idle`) | ✅ Tarea terminada |
| Un turno/paso del agente falla | ⚠️ Error del agente |
| Un workflow termina | 🔁 Workflow terminado (nombre + motivo) |
| Un subagente termina | 🤖 Subagente terminó (proveedor + motivo) |
| Un trabajo en segundo plano termina | ⚙️ Trabajo terminado (label + estado) |

Las notificaciones **de escritorio** usan la API `Notification` del navegador.
Además hay un **toast de respaldo** en la página (esquina inferior derecha) y una
**tarjeta en el Run card** con el estado del permiso.

## Archivos

- `host.js` — mitad Host (detecta eventos, encola notificaciones).
- `client.js` — mitad Client (sondea el Host, muestra notificaciones y toasts).
- `README.md` — este archivo.

## Cómo usarlo en una sesión nueva (pasos)

Los plugins dinámicos viven en la memoria del proceso: **no sobreviven a un
reinicio de DSH ni se comparten entre sesiones automáticamente**. Para usarlo en
otra sesión, recrearlo es rápido:

1. En la nueva sesión, escribe al agente algo como:

   > Crea un plugin dinámico de Cordis con el código de
   > `notificaciones-escritorio/host.js` (mitad Host) y
   > `notificaciones-escritorio/client.js` (mitad Client).
   > Nómbralo "Notificaciones de escritorio". Luego actívalo.

2. El agente llamará a `cordis_define` (con `kind: "new"` y un prefijo como
   `ntfy`) y después a `cordis_run`. **Aprobar la activación en la interfaz**:
   un plugin con mitad de navegador requiere tu visto bueno en el Run card.

3. Cuando aparezca la tarjeta "🔔 Notificaciones de escritorio", pulsa
   **"Permitir notificaciones"** (si aún no está concedido).

4. Verificación rápida: pide al agente que ejecute un workflow pequeño, un job en
   segundo plano o simplemente termina su turno: deberías ver la notificación.

> 💡 Si prefieres que el agente lea los archivos él mismo, indícale las rutas y
> que use `read` antes de definir el plugin.

## Cómo compartirlo con otras personas

Comparte la carpeta `notificaciones-escritorio/` (los 3 archivos). Cada persona
sigue los pasos de arriba en su propia sesión de DSH. No hay instalación global:
los plugins dinámicos son **por sesión y por proceso**.

## Si quieres persistencia real (sin recrearlo cada vez)

La alternativa de fondo es convertir el plugin en un **plugin estático del
deployment** (registrado en la composición `cordis.yml` del Host y construido
para el web). Eso lo carga DSH automáticamente para todas las sesiones, pero:
- modifica la composición del deployment (requiere el skill
  `editing-cordis-compositions`),
- la mitad Client necesita estar en el bundle web (`dsh.client` / `clientModules`)
  y reconstruir los artefactos web,
- es una intervención mayor que un plugin dinámico.

Para un uso personal/por-sesión, el flujo dinámico + archivos es lo adecuado.

## Notas sobre las notificaciones de escritorio (Windows)

Que el plugin cree la notificación no garantiza que Windows la muestre. Si no
ves popups aunque el permiso esté concedido:

1. **Windows 11 — "No molestar"**: Win + A → desactiva "No molestar"
   (o Ajustes → Sistema → Notificaciones).
2. **Navegador habilitado en Windows**: Ajustes → Sistema → Notificaciones →
   lista de apps → Chrome/Edge → activado.
3. **Permiso del sitio**: `chrome://settings/content/notifications` (o
   `edge://settings/content/notifications`) → `127.0.0.1` → "Permitir" y no en
   modo silencioso.
4. **Centro de notificaciones**: Win + N — si están ahí sin popup, es modo
   silencioso/No molestar.
5. Las notificaciones de escritorio llegan aunque DSH esté en otra pestaña o en
   segundo plano; los toasts de la página solo se ven en la pestaña de DSH.

## Detalles técnicos (por si quieres modificarlo)

- El Host encola notificaciones en memoria y el Client las recoge sondeando
  `ntfy.drain` cada 1,2 s (no existe push Host→Client en plugins dinámicos).
- El handler de drenado **debe devolver una copia** (`queue.splice(0, len)`) —
  devolver la referencia y vaciarla en el sitio hace que el Client reciba `[]`.
- El filtro por sesión usa `agents.currentInitiator()` en `apply`; si devuelve
  `undefined`, el plugin notifica para todos los agentes del proceso.
- La API `Notification` se comprueba con `typeof window !== 'undefined'` para no
  romper en entornos sin globals de navegador.
