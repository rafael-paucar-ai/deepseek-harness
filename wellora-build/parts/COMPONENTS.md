# COMPONENTS — Catálogo de clases compartidas (Fase 1)

Fuente única para las fases 2–6. Todo lo listado aquí ya está implementado en
`05-base.css` (tokens en `00-tokens.css`). **Reutilízalo; no reinventes botones, chips,
cards, contenedores ni rejillas.**

## 0. Reglas de uso (vinculantes)

1. Cero hexadecimales y cero `rgba()` literales fuera de `00-tokens.css`: usa `var(--token)`.
2. No redefinas `:root`, `html`, `body`, `*` ni ninguna clase de este catálogo. Si necesitas
   variación, crea una clase con el prefijo de tu sección (`.hero-`, `.metrics-`, `.pricing-`…)
   que **combine** la clase base.
3. No añadas `opacity`/`transform` a elementos con `.js-reveal` ni gestiones `is-in` desde
   CSS: el revelado lo gobierna el JS (CONTRACT §3.1).
4. Sin `style="…"` inline (única excepción: `transitionDelay` que fija el JS en grupos).
5. `!important` solo dentro de bloques `prefers-reduced-motion`.
6. Ritmo vertical dentro de una sección: `--gap-sm` 12 · `--gap-md` 24 · `--gap-lg` 32 ·
   secciones `--section-space` (80 móvil / 120 desktop, ya aplicado por `.section`).

## 1. Layout

### `.container`
Ancho máximo 1200px, centrado, padding lateral fluido (24px móvil → 40px tablet → 0 desktop).
Va **dentro** de cada `<section>`; `.section` no incluye contenedor.
```html
<section class="section" id="philosophy" aria-labelledby="philosophy-title">
  <div class="container">…</div>
</section>
```

### `.section`
`position: relative` + aire vertical (`padding-block: --section-space`). No define fondo ni
color: el tinte lo pone tu fase con una clase propia (p. ej. `.process { background: var(--color-bg-section); }`).
```html
<section class="section process" aria-labelledby="process-title">…</section>
```

### `.section-head` (+ `__title`, `__lede`, `__action`, `--start`, `--split`)
Cabecera estándar: chip → `h2` (`.section-head__title`) → párrafo (`.section-head__lede`) →
acción opcional. Centrada por defecto; `--start` alinea a la izquierda (S4, S8); `--split`
pone `.section-head__action` a la derecha en desktop (S6, S8).
```html
<div class="section-head section-head--split">
  <span class="overline-chip"><span class="overline-chip__glyph" aria-hidden="true">✦</span>Holistic Tracking</span>
  <h2 class="section-head__title" id="metrics-title">Better health starts with understanding the whole picture.</h2>
  <a class="section-head__action metrics-link" href="#metrics">Explore all metrics →</a>
</div>
```

### `.grid`, `.grid--2`, `.grid--3`, `.flow`
Rejilla con `gap: --gap-md`, 1 columna en móvil y 2/3 desde 768px.
`.flow` separa hijos consecutivos (`margin-top: var(--flow-space, 16px)`; ajústalo en tu
sección con `--flow-space: 24px` o `--gap-lg`).
```html
<div class="grid grid--3">
  <article class="card process-card">…</article>
</div>
```

## 2. Chips (overlines)

### `.overline-chip` (+ `__glyph`, `--on-dark`)
Pill con borde `--color-border`, tipografía 11–12px/600 uppercase y tracking 0.05em. El
glifo decorativo va en `.overline-chip__glyph` (siempre `aria-hidden="true"`).
```html
<span class="overline-chip"><span class="overline-chip__glyph" aria-hidden="true">✦</span>Our Philosophy</span>
```
Variantes: `--on-dark` (borde/fondo translúcidos + texto blanco) solo para fondos oscuros.

### `.eyebrow`
Overline sin pill, para usar suelto (labels de footer, categorías).
```html
<span class="eyebrow">Wellora Journal</span>
```

## 3. Botones

### `.btn` + `.btn--primary` / `.btn--ghost` / `.btn--on-dark` / `.btn--ghost-on-dark`
Pill (`--radius-pill`), sans 14px/500, `padding: 12px 28px`, transición 0.3s `--ease`.
Estados incluidos: hover (oscurece + `scale(1.02)`), active (`scale(0.99)`), `:focus-visible`
(outline 2px, offset 2px) y disabled/`aria-disabled`/`aria-busy` (opacidad 0.55, `not-allowed`).
Tamaños: `.btn--sm` (10px 24px) · `.btn--lg` (16px 40px) · `.btn--wide` (`width:100%`).
```html
<a class="btn btn--primary" href="#pricing">Start an Assessment</a>
<a class="btn btn--ghost" href="#philosophy">Learn More</a>
```
```html
<!-- Sobre fondo oscuro (footer / bloque dark) -->
<button class="btn btn--on-dark" type="submit">Subscribe</button>
<button class="btn btn--ghost-on-dark" type="button">See plans</button>
```
```html
<!-- Envío: el JS pone aria-busy y el punto pulsante aparece solo -->
<button class="btn btn--primary btn--wide" type="submit" aria-busy="true">Subscribe</button>
```
Reglas: el tamaño va **siempre** acompañado de una variante de color; nunca cambies el color
desde tu CSS de sección salvo con un token y una clase propia (p. ej. `.pricing-cta`).

## 4. Cards

### `.card` (+ `__media`, `__body`, `__title`, `__text`, `__meta`, `--flush`)
Superficie blanca, borde `--color-border-light`, radio 16px, padding 24px y `--shadow-card`.
Los estados hover/active (`translateY(-4px)` + `--shadow-hover`) solo se aplican cuando la
card es `<a>` o `<button>`; el foco visible es el global.
```html
<article class="card">
  <h3 class="card__title">Wellness Assessment</h3>
  <p class="card__text">A short, honest check-in of sleep, mood and movement.</p>
</article>
```
```html
<!-- Card con imagen 16:10 arriba (blog): sin padding y con recorte -->
<a class="card card--flush" href="#blog">
  <div class="card__media"><img src="…" alt="…" width="600" height="375" loading="lazy" decoding="async" onerror="this.classList.add('img-fallback')"></div>
  <div class="card__body"><h3 class="card__title">…</h3><p class="card__text">…</p><span class="card__meta">5 min read</span></div>
</a>
```
Notas: usa `--radius-card-lg` (20px) en pricing y en la imagen de conversación con una clase
propia de tu fase; no cambies el radio de `.card` global.

## 5. Medios

### `.media` (+ `img`) y `.img-fallback`
`.media` es el contenedor obligatorio: `overflow: hidden`, radio 16px, fondo
`--color-primary-ultralight` y ratio definido por tu fase (`aspect-ratio`). Así el layout no
salta si la foto falla. `.img-fallback` lo añade `onerror` a la imagen y la pinta con un
degradado de tokens, sin icono roto.
```html
<div class="media conversation-media">
  <img src="https://images.unsplash.com/photo-1518611012118-696072aa579a?w=800&q=80&auto=format&fit=crop"
       alt="Coach and client talking in a bright studio" width="800" height="1000"
       loading="lazy" decoding="async" onerror="this.classList.add('img-fallback')">
</div>
```
Reglas: toda `<img>` lleva `alt` en inglés, `width`/`height` reales, `loading="lazy" decoding="async"`
(salvo la focal del hero: `eager` + `fetchpriority="high"`) y el `onerror` de arriba.

## 6. Formularios

### `.form-msg`
Mensaje de estado bajo el campo (`.sr-only` + `role="status" aria-live="polite"`). Reserva
altura para no desplazar el layout; el JS marca `data-state="error"` o `"success"`
(`--color-primary-dark` / `--color-success`).
```html
<p id="newsletter-msg" class="form-msg" role="status" aria-live="polite"></p>
```

## 7. Accesibilidad

### `.sr-only`
Oculta visualmente sin ocultar a lectores de pantalla (labels, títulos de sección auxiliares).
```html
<label class="sr-only" for="newsletter-email">Email address</label>
```

### `.skip-link`
Primer elemento del `<body>`: pill azul oculta que aparece al recibir foco (`transform`).
```html
<a class="skip-link" href="#main">Skip to content</a>
```

### `.rail-scroll`
Oculta la scrollbar del carril horizontal del blog (Firefox/WebKit) manteniendo el scroll.

## 8. Movimiento (sistema compartido)

### `.js-reveal` / `.js-reveal-group`
- `.js-reveal` en el bloque que aparece; `.js-reveal-group` en un contenedor cuyos **hijos
  directos** entran escalonados (70 ms, lo fija el JS con `transitionDelay`).
- Estado inicial: `opacity:0; translateY(30px)`. Estado final: clase `is-in` (la añade el JS).
- No añadas hijos de layout puro (divisores, `<br>`) dentro de un `.js-reveal-group`: cada
  hijo se anima por separado.
```html
<div class="hero-content js-reveal-group">
  <span class="overline-chip">…</span>
  <h1>Feel better in your body.</h1>
  <p>…</p>
  <a class="btn btn--primary" href="#pricing">Start an Assessment</a>
</div>
```
- Sin JS (`.no-js`) todo se ve; con `prefers-reduced-motion` los estados finales son
  inmediatos y sin transición. Tu CSS de sección **no** debe tocar `opacity`/`transform`
  de estos elementos.

## 9. Tokens de movimiento y foco disponibles

`--ease` (canónica) · `--ease-out` · `--duration-fast` 150ms · `--duration-base` 300ms ·
`--duration-reveal` 600ms · `--duration-drift` 48s · `--stagger-step` 70ms ·
`--shadow-focus`. Nubes del hero y del CTA: anima con `--duration-drift` y `--ease`;
su neutralización con reduced-motion ya está garantizada en `05-base.css`, así que declara la
animación sin envolverla en tu propia media query.

## 10. Tokens de estructura

`--radius-sm` 4 · `--radius-md` 8 (polaroid interior) · `--radius-lg` 12 (polaroid exterior) ·
`--radius-card` 16 · `--radius-card-lg` 20 · `--radius-pill` 100 · `--radius-circle` 50% ·
`--container-max` · `--header-h` 72px · `--hero-min-h` · `--media-process-h` 120px ·
`--rail-card-w` 340px / `--rail-card-w-sm` 280px · `--z-header` 1000 / `--z-overlay` 900 /
`--z-modal` 1100 · `--shadow-card` / `--shadow-hover` / `--shadow-polaroid` ·
`--on-dark-strong` 0.6 / `--on-dark-faint` 0.4 / `--on-dark-hairline` 0.2 / `--on-dark-wash` 0.1 /
`--on-dark-watermark` 0.08 / `--on-dark-legal` 0.3 / `--color-scrim`.
Breakpoints: tablet 768 · desktop 1024 · wide 1280 (mobile-first; los tokens cambian en 1024).
