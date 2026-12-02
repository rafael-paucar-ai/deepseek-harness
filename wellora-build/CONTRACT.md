# CONTRATO DE CONSTRUCCIÓN — Wellora

Reglas vinculantes para **todas** las fases. Si algo aquí choca con tu criterio, gana este
archivo. El diseño está en `SPEC.md`; aquí solo van los acuerdos de ingeniería.

## 1. Archivos y responsables

Cada fase escribe **solo** sus archivos dentro de `wellora-build/parts/`. No edites archivos
de otra fase ni el entregable final.

| Archivo | Fase | Contenido |
|---|---|---|
| `parts/00-tokens.css`, `parts/05-base.css` | 1 | tokens, reset, base, componentes y sistema de revelado |
| `parts/DIRECTION.md`, `parts/COMPONENTS.md` | 1 | dirección de arte y catálogo de clases |
| `parts/10-header.html`, `parts/12-hero.html`, `parts/14-hero.css` | 2 | S1 y S2 |
| `parts/20-philosophy.html`, `21-conversation.html`, `22-process.html`, `parts/25-mid.css` | 3 | S3–S5 |
| `parts/23-metrics.html`, `parts/26-metrics.css` | 4 | S6 (dataviz SVG) |
| `parts/30-pricing.html`, `31-blog.html`, `32-faq.html`, `parts/35-mid2.css` | 5 | S7–S9 |
| `parts/40-cta.html`, `41-footer.html`, `parts/45-tail.css`, `parts/90-app.js` | 6 | S10, S11, motor JS |
| `out/assemble.mjs` + `wellora-landing.html` (raíz) | 7 | ensamblaje y validación estructural |
| `QA-REPORT.md` | 8 | auditoría independiente |
| correcciones sobre partes y/o entregable | 9 | cierre |

**Entregable único:** `C:\Users\User\Downloads\dsh-testing\wellora-landing.html`.
`out/assemble.mjs` es el script determinista que lo regenera desde `parts/`; cualquiera puede
re-ejecutarlo con `node wellora-build/out/assemble.mjs`.

Reglas de los parciales:

- **HTML**: solo el bloque de la sección (`<section>…</section>` o `<header>…</header>` /
  `<footer>…</footer>`), sin `<html>`, `<head>`, `<body>`, sin `<style>` ni `<script>`.
  Indentación de 2 espacios, HTML5 válido, comillas dobles.
- **CSS**: solo reglas de tus secciones. **Prohibido** redefinir tokens, `body`, `html`, `*`,
  o clases de `05-base.css`. Usa prefijos por sección (`.hero-`, `.metrics-`, `.pricing-`…).
- **JS**: un único IIFE, sin dependencias, `'use strict'`, sin `document.write`, sin
  `innerHTML` con datos externos.
- Codificación UTF-8 sin BOM. Fin de línea LF.

## 2. Orden de ensamblaje (fase 6)

```html
<!DOCTYPE html>
<html lang="en" class="no-js">
<head>…meta + title + preconnect + Google Fonts…</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  10-header.html
  <main id="main">
    12-hero.html 20-philosophy.html 21-conversation.html 22-process.html
    23-metrics.html 30-pricing.html 31-blog.html 32-faq.html 40-cta.html
  </main>
  41-footer.html
  <script>/* 90-app.js */</script>
</body>
</html>
```

CSS concatenado en este orden: `00-tokens.css`, `05-base.css`, `14-hero.css`, `25-mid.css`,
`26-metrics.css`, `35-mid2.css`, `45-tail.css`.
HTML de secciones en orden numérico de archivo dentro de `<main>`, con el header antes y el
footer después. El ensamblaje lo hace `out/assemble.mjs` (fase 7): lee `parts/`, escribe
`wellora-landing.html` y falla con código ≠ 0 si falta algún parcial o si el resultado queda
por debajo de 40 KB.
`<html class="no-js">` es obligatorio: el JS lo sustituye por `js` en la primera línea para
que los revelados solo se activen si hay JS.

## 3. Hooks compartidos (contrato exacto; no inventes variantes)

### 3.1 Revelado al hacer scroll
- `.js-reveal` en el elemento que aparece; `.js-reveal-group` en un contenedor cuyos hijos
  directos aparecen escalonados.
- CSS (en `05-base.css`, fase 1):
  `.js-reveal, .js-reveal-group > * { opacity:0; transform: translateY(30px); transition: opacity .6s var(--ease), transform .6s var(--ease); }`
  `.js-reveal.is-in, .js-reveal-group.is-in > * { opacity:1; transform:none; }`
  `.no-js .js-reveal, .no-js .js-reveal-group > * { opacity:1; transform:none; transition:none; }`
  y bajo `@media (prefers-reduced-motion: reduce)`: `opacity:1; transform:none; transition:none`.
- JS: `IntersectionObserver` (`threshold:0.1`, `rootMargin:'0px 0px -50px 0px'`), añade `is-in`,
  hace `unobserve`, y en grupos asigna `style.transitionDelay = (i*70)+'ms'` a los hijos.
  Debe desactivarse por completo con `matchMedia('(prefers-reduced-motion: reduce)').matches`
  (en ese caso añade `is-in` a todo inmediatamente).

### 3.2 Hero
El contenido del hero usa `.js-reveal-group` con orden natural de hijos. Las nubes llevan
`aria-hidden="true"` y una animación de deriva que se anula con reduced-motion.

### 3.3 Imágenes
`<img src="…" alt="…" width="…" height="…" loading="lazy" decoding="async"
onerror="this.classList.add('img-fallback')">`. La clase `.img-fallback` (definida en
`05-base.css`) pinta un degradado con los tokens y oculta el icono roto, manteniendo el
aspecto. El contenedor define `aspect-ratio` y `overflow:hidden` para que el layout no salte.

### 3.4 Navegación móvil
Markup en `10-header.html`:
```html
<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="mobile-nav" aria-label="Open menu">
  <span class="nav-toggle-bar" aria-hidden="true"></span> ×3
</button>
<div id="mobile-nav" class="mobile-nav" hidden> …links + CTA… </div>
```
JS alterna `hidden`, `aria-expanded`, `aria-label` ("Open menu"/"Close menu"), bloquea el
scroll del `body` (`body.nav-open`), cierra con `Escape`, cierra al pulsar el overlay y
devuelve el foco al botón. El overlay es `.mobile-nav::before` o un `div.nav-overlay`.

### 3.5 Carril del blog
`<div class="blog-rail" tabindex="0" role="region" aria-label="Wellora journal articles">`.
Scroll-snap horizontal, scrollbar oculta (`scrollbar-width:none`, `::-webkit-scrollbar{display:none}`).
La fase 5 incluye dos botones opcionales `<button class="rail-btn rail-prev" type="button"
aria-label="Previous articles">` y `<button class="rail-btn rail-next" type="button"
aria-label="Next articles">` fuera del carril (ocultos en mobile y en `.no-js`); la fase 6 los
conecta **si existen** (`rail.scrollBy({left: ±340, behavior:'smooth'})`, respetando
reduced-motion con `behavior:'auto'`). Si el carril no existe, el JS no debe fallar.

### 3.6 Formulario de newsletter
```html
<form class="newsletter-form" novalidate>
  <label class="sr-only" for="newsletter-email">Email address</label>
  <input id="newsletter-email" name="email" type="email" autocomplete="email" required
         placeholder="Your email address" aria-describedby="newsletter-msg">
  <button type="submit">Subscribe</button>
  <p id="newsletter-msg" class="form-msg" role="status" aria-live="polite"></p>
</form>
```
JS: valida con `checkValidity()`/regex simple, marca `aria-invalid`, escribe el mensaje en
`#newsletter-msg` ("Please enter a valid email address." / "Thanks — you're on the list."),
deshabilita el botón mientras "envía" y lo restaura. No hay backend: el éxito es simulado y
así debe decirlo el propio mensaje ("You're on the list. (Demo)"). Estados de foco/hover
visibles.

### 3.7 FAQ
Usar `<details class="faq-item"><summary>…</summary><div class="faq-answer">…</div></details>`
(funciona sin JS). JS cierra los demás al abrir uno (comportamiento acordeón) y mantiene el
item abierto si el usuario lo abre con teclado. Sin JS, todos los items siguen siendo
legibles y desplegables.

### 3.8 Ayudas
`.sr-only` (solo lectores de pantalla), `.skip-link`, `.container`, `.overline-chip`,
`.btn`, `.btn--primary`, `.btn--ghost`, `.card`, `.section`, `.section-head`.
Los define la fase 1 en `05-base.css` y los documenta en `COMPONENTS.md`. Las fases 2–5
**deben** reutilizarlos en vez de reinventar botones, chips o contenedores.

## 4. Prohibiciones

- Frameworks, CDNs de JS, jQuery, GSAP, Lenis, Tailwind, iconos remotos, `<canvas>`.
- `!important` salvo en el bloque de `prefers-reduced-motion`.
- Colores hexadecimales fuera de `00-tokens.css`; `style="…"` inline salvo para
  `transitionDelay` que fija el JS.
- Lorem ipsum, `TODO`, texto de relleno, testimonios/clientes/logos inventados, claims de
  premios o certificaciones, afirmaciones médicas.
- Reproducir copy o assets de la referencia original: el texto del SPEC es la única fuente.
