# SPEC — Landing "Wellora" (wellness holístico)

Fuente de verdad del diseño. La referencia visual original está en
`C:\Users\User\.dsh\attachments\v1\objects\e6\e6c158b2a37d8a43cb5e1d9844b056bc0f151f479c9b49af08c354508eb44585`
(800x5237 px, JPEG). Léela con `read_image` si tu fase lo requiere; si falla, este
documento es suficiente.

**Entregable final:** UN archivo HTML autocontenido (`wellora-landing.html`), CSS en
`<style>`, JS en `<script>`, sin frameworks. Copia visible en **inglés** (es la lengua del
diseño de referencia); comentarios y metadatos internos en español.

---

## 1. Tokens de diseño (obligatorios, sin excepción)

### 1.1 Color

| Token | Valor |
|---|---|
| `--color-primary` | `#3B82F6` |
| `--color-primary-dark` | `#2563EB` |
| `--color-primary-light` | `#DBEAFE` |
| `--color-primary-ultralight` | `#EFF6FF` |
| `--color-bg-main` | `#FFFFFF` |
| `--color-bg-section` | `#F8FAFC` |
| `--color-bg-dark` | `#0F172A` |
| `--color-text-primary` | `#0F172A` |
| `--color-text-secondary` | `#475569` |
| `--color-text-tertiary` | `#94A3B8` |
| `--color-text-on-dark` | `#FFFFFF` |
| `--color-border` | `#E2E8F0` |
| `--color-border-light` | `#F1F5F9` |
| `--color-success` | `#22C55E` |
| `--color-accent-green` | `#86EFAC` |
| `--color-accent-yellow` | `#FCD34D` |
| `--color-shadow` | `rgba(15, 23, 42, 0.08)` |

Prohibido introducir hexadecimales nuevos. Solo se permiten `rgba()` derivados de estos
tonos (p. ej. `rgba(255,255,255,0.6)` sobre fondo oscuro).

### 1.2 Tipografía

- Titulares `h1,h2,h3` y logo: `"Playfair Display", Georgia, "Times New Roman", serif`, peso 700, `letter-spacing: -0.02em`. Palabras sueltas en *italic* para énfasis editorial.
- UI, cuerpo, botones, labels: `"Inter", "Helvetica Neue", Arial, sans-serif`. Cuerpo 400, botones/nav 500, labels/overlines 600.
- Overlines y labels: `text-transform: uppercase; letter-spacing: 0.05em`.
- Importación (única dependencia externa permitida):
  `https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400;1,700&family=Inter:wght@400;500;600;700&display=swap`
  con `preconnect` a `fonts.googleapis.com` y `fonts.gstatic.com`.

### 1.3 Escala

| Elemento | Desktop | Mobile | line-height |
|---|---|---|---|
| H1 hero | 56px | 36px | 1.1 |
| H2 sección | 42px | 28px | 1.2 |
| H3 card | 24px | 20px | 1.3 |
| H4 subtítulo | 18px | 16px | 1.4 |
| Body | 16px | 15px | 1.6 |
| Small | 14px | 13px | 1.5 |
| Overline | 12px | 11px | 1.4 |

Implementar con `clamp()` donde aporte (los valores de la tabla son los extremos).

### 1.4 Layout

- Contenedor `max-width: 1200px`; padding lateral 24px mobile / 40px tablet / 0 desktop centrado.
- Aire entre secciones: 120px desktop / 80px mobile.
- Radios: cards 16px, botones 100px (pill), imágenes 16px, polaroids del hero 12px exterior / 8px interior, imagen de conversación 20px, pricing cards 20px.
- Sombra card: `0 1px 3px rgba(15,23,42,0.06), 0 4px 12px rgba(15,23,42,0.04)`.
- Sombra hover: `0 4px 6px rgba(15,23,42,0.06), 0 12px 24px rgba(15,23,42,0.08)`.
- Transiciones: `all 0.3s cubic-bezier(0.4, 0, 0.2, 1)`.
- Hover card: elevar sombra + `translateY(-4px)`. Hover botón: oscurecer + `scale(1.02)`.
- **Nada de glass/backdrop-filter salvo el header** (blur 12px), ni bento decorativo, ni blobs saturados.

### 1.5 Breakpoints (mobile-first)

```css
@media (min-width: 768px)  { }  /* tablet  */
@media (min-width: 1024px) { }  /* desktop */
@media (min-width: 1280px) { }  /* wide    */
```

---

## 2. Secciones, en orden

### S1 · Header (fase 2)
`fixed`, `z-index:1000`, alto 72px, fondo `rgba(255,255,255,0.85)` + `backdrop-filter: blur(12px)`,
`justify-content: space-between`. Logo texto `wellora` minúsculas serif 22px. Links:
Wellness · Programs · Blog · More (este último con chevron-down). 15px/500,
`--color-text-secondary`, hover `--color-text-primary`, gap 32px. CTA "Start Your Journey":
pill, `--color-primary`, blanco, padding 10px 24px, 14px/500. Mobile: hamburguesa a la
derecha y drawer (ver contrato §3.4).

### S2 · Hero (fase 2)
Ocupa el viewport menos el header, centrado vertical. Fondo: degradado blanco →
`--color-primary-ultralight` + formas de nube SVG suaves (`--color-primary-light`,
opacidad 0.2–0.4, `aria-hidden="true"`) en los bordes, parcialmente fuera de pantalla;
deriva lenta con CSS keyframes (respetando reduced-motion).
- Overline chip: "HOLISTIC WELLNESS" (con un glifo ✦ pequeño).
- H1: "Feel better in your body." / "Clearer in your mind." — la palabra **better** en italic.
- Párrafo: máx 560px, 18px, `--color-text-secondary`.
- Botones: primario "Start an Assessment" (pill azul, 14px 32px); secundario "Learn More" (transparente, borde 1px `--color-border`).
- 4 polaroids absolutas (rotaciones −8°, 5°, 4°, −5°; anchos ~180/160/170/150px; marco blanco padding 8px, sombra `0 8px 32px rgba(15,23,42,0.12)`), superpuestas al texto, por delante sin tapar CTAs. Mobile: solo 2 visibles, reducidas.

### S3 · Philosophy (fase 3)
Centrada, fondo blanco. Chip "OUR PHILOSOPHY". H2 en dos líneas:
"Wellness shouldn't feel like" / "another thing to keep up with." (*shouldn't feel like* en italic).
Párrafo máx 640px, 17px, line-height 1.7. Padding 120px 0.

### S4 · Conversation (fase 3)
Grid 60/40 (imagen/contenido) en desktop, stack en mobile. Título de sección alineado a la
izquierda, dos líneas: "Start with where you are." / "Build from there."
Imagen vertical ~4:5 (`border-radius: 20px`, ~55% del ancho). Columna derecha: H3 serif 28px
"A conversation that starts with you.", párrafo de 2–3 líneas y un mock de chat:
contenedor con borde `--color-border`, radio 16px, padding 20px, fondo blanco; burbuja del
coach (`--color-primary-ultralight`, radio `16px 16px 16px 4px`), burbuja del usuario
(`--color-primary`, texto blanco, radio `16px 16px 4px 16px`), y un input mock con
placeholder "Type your response…" e icono de enviar. El mock es decorativo: `aria-hidden="true"`
en el contenedor del mock (no es un formulario real) salvo que se implemente como UI real.

### S5 · Process (fase 3)
Fondo `--color-bg-section`. Chip + H2 "Small changes. *Real progress.*" + párrafo máx 600px.
Grid de 3 cards (gap 24px; stack mobile): fondo blanco, radio 16px, padding 32px, sombra.
Cada card: visual superior de ~120px (mock de UI/gráfico SVG simple en azules y grises),
número de paso "01/02/03" (14px/600, `--color-text-tertiary`), H3 serif 22px, descripción 15px.
Contenido: 01 Wellness Assessment · 02 Personal Guidance · 03 Ongoing Support.

### S6 · Metrics bento (fase 3)
Header flex: chip "HOLISTIC TRACKING" + H2 "Better health starts with understanding the
whole picture." (máx 560px) a la izquierda; link "Explore all metrics →" a la derecha
(15px/500, `--color-primary`). Grid 3 columnas, gap 20px, primera fila más alta.
6 cards (fondo blanco, borde 1px `--color-border-light`, radio 16px, padding 24px, hover eleva):
1. **Sleep & Recovery** — barras azul-celeste + métrica grande "8h 23m".
2. **Mental Wellbeing** — sparkline ascendente + "78/100".
3. **Movement** — barras verticales verdes por día.
4. **Nutrition** — dona parcial (score circular) + subtítulo.
5. **Daily Habits** — heatmap de puntos tipo contribuciones.
6. **Energy & Vitality** — área suave o gauge semicircular.
Cada card: header con icono SVG + título 16px/600, visual central, footer 13px
`--color-text-tertiary` ("Last 7 days", "+12% vs last week"). Los gráficos son **data
graphics en SVG inline** (permitido), con `role="img"` y `aria-label` descriptivo; nada de
canvas ni de librerías. Mobile: 1 columna.
**Datos honestos:** son datos de demostración; el footer de cada card o el pie de sección debe
decirlo ("Sample data") sin romper la estética.

### S7 · Pricing (fase 4)
Fondo `--color-bg-section`. Chip + H2 "Support that meets you where you are." + párrafo.
3 cards (radio 20px, padding 36px, sombra; destacada central con borde 2px `--color-primary`
y badge "Most Popular" pill azul centrado arriba, sobresaliendo). Cada card: icono circular
48px (SVG), nombre 18px/600, descripción 14px, precio ($ 20px sans + número serif 48px +
"/month" 14px terciario), divider `--color-border-light`, 5–6 features con check
`--color-success` (14px, gap 12px), CTA full-width pill (destacada azul/blanco; resto
transparente con borde). Planes: **Start Simple $140**, **Build Better $200** (destacada),
**Stay Supported** (precio custom/"Let's talk"). Mobile: stack o carril con scroll-snap.

### S8 · Blog (fase 4)
Fondo blanco. Chip "WELLORA JOURNAL". H2 "Ideas for feeling a little better, every day." a la
izquierda y botón "View all →" a la derecha. Carril horizontal (`overflow-x:auto`, flex, gap
20px, `scroll-snap-type: x mandatory`, scrollbar oculta) con 3 cards de ~340px (~280px mobile,
`scroll-snap-align:start`): imagen 16:10 arriba con radio superior 16px, contenido padding 20px
con chip de categoría (11px/600), título serif 20px a 2 líneas (`line-clamp:2`), extracto 14px
a 2 líneas y "5 min read" en terciario. Fondo blanco, radio 16px, sombra, hover eleva.
El carril debe ser accesible por teclado (ver contrato §3.5).

### S9 · FAQ (fase 4)
Centrada, fondo blanco o `--color-bg-section`. H2 "Questions before you begin?".
Contenedor máx 720px. 5 items con borde inferior 1px `--color-border-light`, padding 20px 0,
pregunta 17px/500 a la izquierda e icono toggle a la derecha (rota al abrir). Respuesta 15px,
line-height 1.7, colapsada por defecto, animada. Solo uno abierto a la vez.
Preguntas: (1) What is Wellora and how does it work? (2) Is this like therapy or medical
advice? (3) How long before I see results? (4) Can I cancel my subscription anytime?
(5) What makes Wellora different from other wellness apps?
La respuesta 2 debe aclarar que no sustituye atención médica (honestidad).

### S10 · CTA motivacional (fase 5)
Centrada, degradado blanco → `--color-primary-ultralight` con nubes SVG decorativas
(bookend visual con el hero). Glifo decorativo (hoja/ramita SVG, `aria-hidden`). H2:
"You don't have to change" / "*everything* today." CTA grande pill azul (16px 40px, 16px/500).

### S11 · Newsletter + Footer (fase 5)
Fondo `--color-bg-dark`, padding 80px 0. Grid 2 columnas: izquierda H3 serif 28px blanco
"Make wellbeing part of your inbox." + 3–4 columnas de links (título 13px/600
`rgba(255,255,255,0.4)` uppercase; links 14px `rgba(255,255,255,0.6)`, hover blanco).
Derecha: input email (fondo `rgba(255,255,255,0.1)`, borde `rgba(255,255,255,0.2)`,
pill, padding 14px 24px, texto blanco, placeholder `rgba(255,255,255,0.4)`) + botón
"Subscribe" pill azul inline. El formulario debe tener validación real de cliente con estados
(error, éxito, `aria-invalid`, `aria-live`), ver contrato §3.6.
Cierre: logo "wellora" gigante (serif 700, ~120–160px desktop, `rgba(255,255,255,0.08)`,
`aria-hidden`), fila de iconos sociales SVG (`rgba(255,255,255,0.4)`, hover blanco, con
`aria-label`), y línea legal 13px `rgba(255,255,255,0.3)`:
`© 2026 Wellora. All rights reserved.` + `Concept demo — fictional brand. Not medical advice.`

---

## 3. Imágenes y procedencia

Fotos de Unsplash (placeholder declarado). Añadir `&q=80&auto=format&fit=crop` y usar el
`w=` indicado. **Toda** `<img>` lleva `alt` descriptivo en inglés, `width`/`height` (ratio
intrínseco) y `loading="lazy"` salvo las del hero (`eager`, solo la focal con
`fetchpriority="high"`). Cada `<img>` debe degradar a un bloque de color/gradiente con la
clase `img-fallback` si falla la carga (ver contrato §3.3).

| Uso | URL |
|---|---|
| Polaroid 1 (meditación) | `https://images.unsplash.com/photo-1506126613408-eca07ce68773?w=400` |
| Polaroid 2 (yoga) | `https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=400` |
| Polaroid 3 (fitness) | `https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=400` |
| Polaroid 4 (bienestar) | `https://images.unsplash.com/photo-1545205597-3d9d02c29597?w=400` |
| Conversación | `https://images.unsplash.com/photo-1518611012118-696072aa579a?w=800` |
| Blog 1 (comida sana) | `https://images.unsplash.com/photo-1498837167922-ddd27525d352?w=600` |
| Blog 2 (mindfulness) | `https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=600` |
| Blog 3 (naturaleza) | `https://images.unsplash.com/photo-1574680096145-d05b474e2155?w=600` |

No inventar personas, testimonios, clientes, sellos ni logos de terceros. No hay logo wall.

---

## 4. Accesibilidad y rendimiento (criterios de aceptación)

- `lang="en"`, `<meta name="viewport">`, `<meta name="description">`, `<title>Wellora — Holistic Wellness</title>`.
- Estructura semántica: `header`/`main`/`section`/`footer`, cada `section` con `aria-labelledby` apuntando a su `h2`; un solo `h1` (el del hero); jerarquía de encabezados sin saltos.
- Foco visible en todo elemento interactivo (`:focus-visible` con outline de 2px `--color-primary` y offset 2px). Nunca `outline: none` sin sustituto.
- Skip link al inicio ("Skip to content").
- Contraste AA en texto (el terciario solo para texto ≥14px no esencial; sobre fondos claros usar `--color-text-secondary` para párrafos).
- Todos los botones/links con `aria-label` cuando el texto no baste (iconos sueltos).
- SVGs decorativos `aria-hidden="true"` + `focusable="false"`; los gráficos de datos con `role="img"` + `aria-label`.
- Sin JS: la página debe verse completa (revelados visibles, FAQ abierta por defecto no requerido pero el contenido debe poder mostrarse con `<details>`).
- `prefers-reduced-motion: reduce`: sin transiciones de revelado, sin deriva de nubes, estados finales inmediatos.
- Rendimiento: sin librerías, ≤ ~120 KB de HTML+CSS+JS, sin animaciones continuas fuera de viewport, `content-visibility: auto` en secciones bajas es aceptable, `will-change` usado con moderación.

---

## 5. Desviaciones conscientes y por qué

1. **Sin GSAP ni Lenis/Locomotive** (la skill `build-awwwards-quality-sites` los pide): el
   encargo prohíbe frameworks externos. Se implementa el sistema de movimiento con
   `IntersectionObserver` + transiciones CSS, conservando el espíritu (coreografía por
   secciones, estados finales inmediatos con reduced-motion, nombres accesibles sin partir).
2. **Sin Three.js**: no aporta a este lenguaje visual y violaría la restricción anterior.
3. **Google Fonts y Unsplash remotas**: el encargo las pide explícitamente; `AGENTS.md` §4
   pide HTML sin dependencias. Se resuelve con `font-family` de reserva local y fallback de
   imagen, de modo que sin red el layout y la lectura se mantienen.
4. **Marca ficticia**: "Wellora" es una marca de demostración; se declara en el pie y en un
   comentario de procedencia en el código.
