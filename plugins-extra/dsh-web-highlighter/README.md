# dsh-web-highlighter

Web highlighter para las conversaciones de DeepSeek Harness. Permite resaltar
**texto dentro de los mensajes del chat** con varios colores, persistiendo el
resaltado en el navegador (localStorage) y pudiendo quitarlo al instante.

Por defecto actúa **solo sobre las conversaciones cuyos títulos son `tips` y
`carnes`** (la lista se edita en `TARGET_TITLES` de `lib/client.js`). En el
resto de sesiones el botón no aparece y no se aplica nada, para no interferir
con el resto de chats.

## Instalación

Desde la carpeta que contiene este plugin:

```
dsh plugin --profile web add ./dsh-web-highlighter
```

Después reinicia `dsh web` (o recarga la página). El plugin se sirve sin paso
de build (se lee `lib/client.js` directamente por `/plugins/...`).

Para verificar que el bundle entró en el perfil:

```
dsh --profile web --dump-config
```

## Desinstalación

```
dsh plugin --profile web remove dsh-web-highlighter
```

## Uso

1. Abre la sesión `tips` o `carnes`.
2. En la cabecera de la sesión aparece `🖍 ON/OFF` — el highlighter está activo
   por defecto en estas sesiones (el contador muestra cuántos resaltados hay).
3. **Selecciona texto** con el ratón dentro de un mensaje: aparece una mini
   paleta con 6 colores (amarillo, verde, cian, rosa, naranja, morado). Haz
   clic en un color y el fragmento queda resaltado.
4. **Clic sobre un resaltado** → vuelve a abrir la paleta para cambiar de color
   o **Quitar** solo ese tramo.
5. **Limpiar** → quita todos los resaltados de la conversación actual.

Los resaltados se guardan en `localStorage` bajo la clave
`dsh-web-highlighter@v1` y **sobreviven a recargas y a los re-renders de
React**: aunque el chat vuelva a montar sus filas (streaming, tiempos, cambios
de contenido), un `MutationObserver` sobre el scrollport
(`[data-conversation-scroll]`) vuelve a aplicar cada `<mark>` anclado a las
filas estables `[data-chat-flow-key]`.

## Cómo funciona

- **Anclaje**: cada mensaje es una fila `[data-chat-flow-key]` dentro del flujo
  `[data-chat-flow]`. Un registro guarda `flowKey + offsets + texto + color`.
- **Re-anclaje tolerante**: si el contenido de la fila cambió y los offsets ya
  no cuadran, el texto resaltado se re-localiza por subcadena dentro de esa fila.
- **Chrome excluido**: el texto de botones, iconos y zonas `aria-hidden` no se
  cuenta ni resalta.
- **Isolación por sesión**: cada `sessionId` guarda sus propios registros; el
  toggle ON/OFF es por sesión.

## Configuración (editar `lib/client.js`)

- `TARGET_TITLES` — títulos (sin acentos, en minúsculas) de las conversaciones
  donde actúa el highlighter.
- `COLORS` — paleta de colores (id, nombre y fondo traslúcido `rgba(...)`).
- `STORAGE_KEY` — clave de persistencia en localStorage.

## Compatibilidad

Apuntado al DOM y a los slots emitidos por `@deepseek-ai/dsh-client-ui-conversation`
(declarado en `dsh.client.inject`): el scrollport `[data-conversation-scroll]`,
las filas `[data-chat-flow-key]` y el slot de cabecera
`conversation.session.header.utilities`. Si una futura versión del harness
renombra esos anclajes sería necesario actualizar los selectores.

## Layout

- `package.json` — declara `dsh.bundle.patch` y `dsh.client` (la mitad de
  navegador vía `exports["./client"]`), y `dsh.client.inject` sobre el
  ui-conversation para cargar después de él.
- `cordis.patch.yml` — layer del bundle.
- `lib/index.js` — mitad host; `apply` vacío (plugin puro de interfaz).
- `lib/client.js` — mitad de navegador (toda la lógica).