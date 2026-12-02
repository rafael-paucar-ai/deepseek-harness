# QA-REPORT.md — Auditoría independiente de `wellora-landing.html`

**Fase 8 · revisor adversarial.** No he escrito ninguna parte del código auditado y no he
modificado ningún archivo de fase: este informe es el único artefacto que produce esta fase.

- **Auditado:** `C:\Users\User\Downloads\dsh-testing\wellora-landing.html` — 146 940 B,
  UTF-8 **sin BOM**, **0 CR** (LF puro), 3 799 líneas. SHA-256 `72D2F6DF…DF6FEC`, idéntico a
  `wellora-build/out/wellora-landing.html`.
- **Contrastado con:** `SPEC.md` (245 líneas) y `CONTRACT.md` (149 líneas), leídos completos,
  más la referencia visual (JPEG 800×5237, abierta con `read_image`).
- **Método:** lectura íntegra del entregable (CSS 52–2455, HTML 2457–3470, JS 3472–3797);
  recálculo de la geometría de los 6 gráficos SVG a partir de sus `viewBox`, ejes y `d`;
  cálculo de ratios de contraste WCAG 2.1 (con composición de alfa); tokenizador de etiquetas
  propio (0 desbalances); `node --check` del JS; y `node wellora-build/out/assemble.mjs`
  re-ejecutado (exit 0, 1 aviso).
- **Numeración:** todas las líneas citadas son del **entregable ensamblado**. Cuando aplica,
  se nombra también el parcial de origen.
- Escala: **bloqueante** (rompe un criterio de aceptación) · **mayor** (incumple SPEC/CONTRACT
  de forma perceptible) · **menor** (desviación acotada o cosmética).

---

## 1. Tabla de hallazgos

### Bloqueantes

| # | Sev. | Ubicación | Problema | Corrección sugerida |
|---|---|---|---|---|
| B1 | **Bloqueante** | `.metrics-svg__label { fill: var(--color-text-tertiary) }` = línea **1597-1602** (`26-metrics.css`); aplicado en **2812-2814, 2822-2828, 2856-2858, 2888-2890, 2899-2905, 2949-2955, 2977, 2981, 3010-3012** (`23-metrics.html`). | **Contraste 2.56:1** (`#94A3B8` sobre `#FFFFFF`) y **2.45:1** sobre `--color-bg-section`. Son los rótulos de eje de los 6 gráficos ("0h", "5h", "10h", "40", "70", "100", "80", "M T W T F S S", "Less", "More") y el `64` del pico, a **10px dentro del `viewBox`** (≈11–13px renderizados): por debajo de los **14px** que SPEC §4 fija como mínimo para el terciario, y a menos de la mitad de 4.5:1. No son decorativos: son la única escala del dato. | `fill: var(--color-text-secondary)` (`#475569` → **7.58:1**). Reservar el terciario para ≥14px y nunca para ejes. |
| B2 | **Bloqueante** | Valor **2803** (`<p class="metrics-card__value">8h 23m</p>`), `aria-label` **2805**, rótulos de eje **2812-2814**, barras **2815-2821**. | **El nombre accesible de la card contradice su titular y su propio gráfico.** Titular = `8h 23m` (503 min). El `aria-label` declara "ranging from 7 hours 45 minutes to 9 hours 20 minutes". Con la escala que fijan sus propios rótulos (`10h`@y16 → `0h`@y96, 7.5 min/px), las 7 barras miden **7h15m, 8h00m, 7h30m, 8h35m, 7h45m, 8h50m, 7h16m** → min **435**, máx **530**, media **473 min**. Es decir: **mínimo, máximo y media declarados están los tres 30 min por encima** de lo dibujado. En una sección cuyo argumento es "datos honestos", el texto accesible describe un gráfico que no existe. | O subir cada barra 30 min (4px: `y=38→34`, `32→28`, `36→32`, `27.34→23.34`, `34→30`, `25.34→21.34`, `37.86→33.86`), o corregir el titular a **`7h 53m`** y el `aria-label` a "ranging from 7 hours 15 minutes to 8 hours 50 minutes". Las dos cosas no pueden convivir. |
| B3 | **Bloqueante** | **2790** (`Explore all metrics →`, `href="#metrics"`), **3179** (`View all →`, `href="#blog"`), y los títulos de card **3192, 3207, 3222** (`href="#blog"`). | **Enlaces que no llevan a ninguna parte.** Los dos primeros apuntan a la sección que ya los contiene: el `scrollIntoView` del JS los deja exactamente donde estaban. Los tres títulos del carril comparten el mismo `#blog`. Para teclado son 5 tab-stops que no hacen nada; para el resto, afordancias falsas. | Convertirlos en `<button type="button">` sin destino (conservan el estilo `.btn`), o `href` reales si existirá contenido. Si no hay destino, `<span>` con el mismo estilo, no un `<a>`. |

### Mayores

| # | Sev. | Ubicación | Problema | Corrección sugerida |
|---|---|---|---|---|
| M1 | Mayor | `.btn--primary { background-color: var(--color-primary) }` = **474-478** (`05-base.css`); `.btn--sm` = **547**; submit del newsletter = **2328-2342** (`45-tail.css`). | **Contraste 3.68:1 (blanco sobre `#3B82F6`) en botones con texto de 13–14px.** Solo cumple AA como "texto grande" (≥18.66px/700 o ≥24px). Falla en: *Subscribe* (13px/500), *Start Your Journey* de cabecera (14px/500), *Start an Assessment* (14px/500) y los CTAs de pricing. Afecta a **todos** los botones azules del sitio salvo el CTA de S10, que a 18px/500 queda en 3.68 ≥ 3.0 (grande) y por eso se salva. | Opción A (recomendada): `--color-primary-dark` en `.btn--primary`, `.btn--on-dark` y el submit (`#2563EB` → **5.17:1**). Ya está resuelto así, y documentado, en el badge "Most Popular" (**1718-1721**): aplicar el mismo criterio al resto. Opción B: subir el texto a 18.66px/700 manteniendo `--color-primary`. |
| M2 | Mayor | `--on-dark-legal: rgba(255,255,255,0.3)` = **92** (`00-tokens.css`); `.site-footer__legal` = **2419-2423**; `.newsletter__note` = **2377-2381**. | **Contraste 2.70:1** sobre `#0F172A` (compuesto). A 13px (`--text-small`) necesita 4.5:1. Justo el texto **legalmente** más relevante —`© 2026 Wellora…` + `Concept demo — fictional brand. Not medical advice.`— es el que peor se lee del pie. `.footer-col__title` (0.4 → **3.81:1**, con `letter-spacing`) también queda corto para 11–12px. | Subir el token a `rgba(255,255,255,0.5)` (≈**5.3:1**) o poner la línea legal en `--on-dark-strong` (0.6 → **6.99:1**), reservando 0.3 solo para filetes decorativos. |
| M3 | Mayor | **727-731** (`05-base.css`, bloque `prefers-reduced-motion`) + **2092** y **2128-2131** (`45-tail.css`, `.cta-cloud` con `cta-drift … infinite alternate`). | **`prefers-reduced-motion` no da estado final inmediato en el CTA.** La base aplica `animation-duration:0.01ms !important` + `animation-iteration-count:1 !important` pero **no `animation: none`**: la animación corre una vez y queda congelada en el keyframe `to` = `translate3d(34px,-14px,0)`, así que las 3 nubes del CTA **saltan 34px** al cargar. Las del hero sí se anulan explícitamente (**1153-1155**, `.hero-cloud { animation: none !important }`), lo que prueba que el patrón correcto se conocía y no se replicó. SPEC §4 pide "sin deriva de nubes" y "estados finales inmediatos". | Añadir `animation: none !important` al bloque de **727-731** (patrón `*, *::before, *::after`) o `.cta-cloud { animation: none !important }` junto al del hero. |
| M4 | Mayor | **3600** (`90-app.js`: `matchMedia('(min-width: 768px)')`) frente a **863** (`.nav-toggle{display:none}` solo desde `min-width:1024px`) y **922-924** (`@media (max-width:1023px){ .nav-open{overflow:hidden} }`). | **Tres breakpoints distintos para un solo componente (768 / 1024 / 1023).** En la franja **768–1023px** el botón hamburguesa es visible y funcional, pero nada más cruzar 768px el JS cierra el panel y quita `nav-open`; y como `nav-open` solo bloquea el scroll por debajo de 1024px, en esa franja el bloqueo de scroll que exige CONTRACT §3.4 **no se aplica** aunque el panel esté abierto. Al redimensionar a 800px con el menú abierto, el panel desaparece sin devolver el foco al botón. | Unificar en **1024** en los tres sitios: `matchMedia('(min-width: 1024px)')` en **3600** (el media de **922** ya es `max-width:1023px`). |
| M5 | Mayor | Bloque desktop del hero: **1115-1148** (`14-hero.css`) + markup **2558-2602** (`12-hero.html`); ancho en **1126-1148**, comentario del autor en **1032-1034** y **1108-1114**. | **A 1024px las polaroids invaden el texto.** El régimen absoluto arranca en 1024px, donde `--w: clamp(140px,12.5vw,180px)` con `12.5vw` = 128px y el ancho de `.hero-content` menos *viewport* deja ~**30px** de hueco por lado; el titular (`max-width:660px`) conserva ~20px de aire, pero el párrafo (`max-width:560px`) **sí** queda solapado. El comentario del autor en **1108-1114** justifica 20px de aire que solo se cumplen en el titular. SPEC §2/S2 pide 4 polaroids superpuestas "por delante sin tapar CTAs": `pointer-events:none` (**1065**) evita bloquear clics, así que el fallo es visual, no de interacción. | Mover el bloque absoluto a `min-width:1280px` (donde `--w` toca techo y sobran ~140px por lado) o reducir `.hero-title{max-width}` en 1024–1279px. |
| M6 | Mayor | `.metrics-grid` = **1459-1470** (`26-metrics.css`, 2 columnas desde **1464**) y anchos de polaroid **1126-1148** (`14-hero.css`). | **(a)** La SPEC dice "Mobile: 1 columna" para el bento; el entregable ya muestra **2 columnas a 768px**, sin que §1.5 lo autorice. **(b)** SPEC §2/S2 pide polaroids de **~180/160/170/150px**; aquí son el **tope de un `clamp()`**, así que a 1024px miden 128/114/121/107px y solo llegan a 180/160/170/150 a partir de ~1440px. Ninguna de las dos desviaciones está declarada en `SPEC §5`. | (a) Pasar la rejilla de 2 columnas a `min-width:1024px` y la de 3 a `1280px`. (b) Fijar `width` con los valores de SPEC en el bloque desktop, o registrar ambas en `SPEC §5`. |

### Menores

| # | Sev. | Ubicación | Problema | Corrección sugerida |
|---|---|---|---|---|
| m1 | Menor | Rótulo `64` en **2898**; barra del sábado en **2896** (`d="M203 36 …"`; con la escala que fijan sus propios rótulos, `80`@y16 → `0`@y96, 1 px = 1 min, la barra mide **60**); `aria-label` en **2881**. | El `aria-label` de Movement declara "300 minutes in total, peaking at 64 minutes", pero las 7 barras suman **272** y el pico real es **60**. El rótulo del pico está 4px por encima de su propia barra. (La media declarada, 43 min/día, sí es coherente con 300: el error arrastra del total.) | Alinear barra y rótulo: `y=36 → y=32` (64 min), o dejar la barra y corregir rótulo y `aria-label` a "60 minutes", "272 minutes in total". |
| m2 | Menor | **1061-1077** y **1098-1106** (`14-hero.css`). | Por debajo de 768px se ven 2 polaroids (correcto). Pero en **768–1023px** las 4 quedan **en el flujo** (fila flex con `margin-inline:-5px`), no superpuestas al texto como pide la SPEC para el hero: son un bloque de ~500px de ancho que no dialoga con el titular. | Aceptar y declarar la desviación, o adelantar el absoluto a 768px con `--w` reducido. |
| m3 | Menor | `.metrics { background-color: var(--color-bg-main) }` = **1435** (`26-metrics.css`). | La referencia visual muestra el bento sobre **gris** con las cards en blanco; el entregable lo pone **blanco**. Como S5 (`--color-bg-section`, **1319**) y S7 (**1681**) sí son grises, se rompe la alternancia y el bento queda flotando en blanco entre dos secciones grises. | `background-color: var(--color-bg-section)` (**1435**). |
| m4 | Menor | `.pricing-card:hover` = **1826**; contraste con `.blog-card:hover` = **1892-1897**; `.card:hover` genérico en **579-585**. | SPEC §1.4 exige en hover de card "elevar sombra + `translateY(-4px)`". La pricing card **no** eleva: solo cambia `border-color` (y `:focus-within` añade sombra). Está razonado en comentario por el `subgrid`, pero es un incumplimiento no declarado, y es la única card del sitio sin respuesta de elevación. | Añadir `box-shadow: var(--shadow-hover)` a **1826** (sin `transform`, para no romper el subgrid) y anotarlo en `SPEC §5`. |
| m5 | Menor | `.footer-social__link` = **2433-2438** (40×40) y `.faq-toggle` = **2010-2016** (28×28). | Objetivos táctiles bajo 44px: los 4 iconos sociales a **40×40**. El toggle de FAQ (28px) es un falso positivo parcial porque el `<summary>` completo mide ≥64px de alto (`padding:20px 0`, **1996**), pero su círculo no llega a 44px. | Subir los sociales a 44×44 (`gap:16px` lo absorbe) y el toggle a 32–36px. |
| m6 | Menor | Badge `--color-primary-dark` = **1718-1727**; `.pricing-card__period` = **1784-1790**. | Dos desviaciones de token **bien razonadas en comentario** (AA) pero **silenciosas** respecto de SPEC: el badge pedía `--color-primary` y `/month` pedía terciario. Son correcciones acertadas; el riesgo es que la fase 9 las revierta por "no cumplir la SPEC". | Registrarlas en `SPEC §5` como desviaciones conscientes por contraste. |
| m7 | Menor | Enlace "More" con chevron = **2476-2483** (`10-header.html`). | "More" + `chevron-down` sugiere un submenú desplegable; en realidad es un ancla a `#faq`. En la referencia visual sí es un desplegable. Afordancia engañosa menor. | Renombrar a "FAQ" y quitar el chevron, o implementar el submenú. |
| m8 | Menor | Sleep **2805-2806** y Mental **2849-2850**. | Los dos gráficos de la primera fila llevan `role="img"` + `aria-label` **y además** un `<title>` con texto casi idéntico. Con `aria-label` presente, el `<title>` es alternativa redundante y algunos lectores la concatenan. | Conservar uno solo: `aria-label` **o** `<title>` con `aria-labelledby`. |
| m9 | Menor | **2771-2773** (`22-process.html`) y **3023** (`23-metrics.html`). | Contenido honesto añadido por el constructor ("illustrative mockups", "Sample data for illustration — not medical advice") que no figura en la SPEC. No incumple nada, pero conviene fijarlo para que no se elimine en la fase 9. | Anotarlo en `SPEC §5`. |

---

## 1.6 Evidencia de contraste (calculado, WCAG 2.1)

Escala: AA exige **4.5:1** en texto normal y **3:1** en texto grande (≥18.66px/700 o ≥24px).

| Par | Ratio | ¿AA? | Dónde |
|---|---|---|---|
| `#0F172A` sobre `#FFFFFF` | **17.85:1** | ✓ | cuerpo y titulares |
| `#475569` sobre `#FFFFFF` | **7.58:1** | ✓ | párrafos |
| `#475569` sobre `#F8FAFC` | **7.24:1** | ✓ | párrafos sobre sección gris |
| `rgba(255,255,255,.6)` sobre `#0F172A` | **6.99:1** | ✓ | enlaces del pie |
| blanco sobre `#2563EB` | **5.17:1** | ✓ | badge "Most Popular" |
| `rgba(255,255,255,.4)` sobre `#0F172A` | **3.81:1** | ~ | títulos de columna del pie (11–12px) |
| **blanco sobre `#3B82F6`** | **3.68:1** | ✗ a 13–14px | **M1** |
| **`rgba(255,255,255,.3)` sobre `#0F172A`** | **2.70:1** | ✗ | **M2** (línea legal, 13px) |
| **`#94A3B8` sobre `#FFFFFF`** | **2.56:1** | ✗ | **B1** |
| **`#94A3B8` sobre `#F8FAFC`** | **2.45:1** | ✗ | **B1** |
| `#22C55E` sobre `#FFFFFF` | 2.28:1 | ✗ (decorativo) | check de features: es icono, no texto |
| `#FCD34D` sobre `#FFFFFF` | 1.44:1 | ✗ (decorativo) | **solo se usa sobre navy** (12.38:1) |

---

## 2. Lo que está bien (verificado, no elogio)

- **Contenido: 11/11 bloques en orden y copy exacto.** El ensamblador confirma "bloques S1-S11
  = 11" (header + 9 `section` + footer). Están los 5 chips, el H1 partido con *better* en `<em>`
  (**2547-2548**), las 5 preguntas de FAQ literales (**3253, 3265, 3277, 3289, 3301**), los 3
  planes con **$140 / $200 / Custom** (**3047-3051, 3088-3092, 3132-3136**), los textos de botón
  exigidos y la línea legal completa (**3431**). La respuesta 2 de FAQ declara explícitamente que
  la marca "does not treat, cure or prevent any condition" (**3271**).
- **Cero relleno y cero inventos.** Sin `lorem`, `TODO`, `FIXME`; los 5 aciertos de "todo" son
  subcadenas de "todos"/"toggle" en comentarios. Sin testimonios, clientes, premios,
  certificaciones ni logo wall. La única frase con riesgo de *claim* es **2551** ("the habits
  that change your sleep, energy and mood"): marketing de producto, no afirmación médica.
- **Tokens limpios.** 16 hexadecimales en el CSS y **los 16 dentro de `:root`**; **0 hex fuera**.
  90 `var()` usadas, 0 sin definir (las 6 que un escáner ingenuo marca "sin definir" son
  parámetros locales: `--token`, `--hero-pad-top`, `--w`, `--rot`, `--pricing-pad`). Radios,
  las 3 sombras y `cubic-bezier(0.4,0,0.2,1)` exactos. **Cero `style=""` inline** en el HTML;
  el único `!important` está dentro de bloques `prefers-reduced-motion`.
- **Accesibilidad estructural:** `lang="en"`, **un solo `<h1>`**, jerarquía h1→h2→h3→h4 **sin
  saltos**, **9/9 secciones con `aria-labelledby` que resuelve a un `id` real** (la del hero
  apunta al `<h1>`, correcto). **0 `outline: none`**: las 11 declaraciones `outline` del archivo
  añaden foco visible. Skip link presente, con `z-index` por encima del header (**2458**).
  Los 4 enlaces cuyo único contenido es un SVG llevan `aria-label`. 0 `<canvas>`, 0 `<iframe>`,
  **un solo `<script>`**, un solo `<style>`, sin `@import`. Tokenizador propio: **0 desbalances**
  de etiquetas y 0 clases huérfanas.
- **Imágenes:** las 8 son exactamente las de SPEC §3, todas con `alt` descriptivo en inglés,
  `width`/`height` con el ratio intrínseco **real** (400×500 y 800×1000 = 4:5; 600×375 = 16:10)
  que coincide con el `aspect-ratio` del contenedor → **0 saltos de layout**, `loading` correcto
  (4 *eager* en el hero con **un único** `fetchpriority="high"`), `decoding="async"` y `onerror`
  con `.img-fallback`.
- **Formulario:** los tres estados existen —error con `aria-invalid` y mensaje, éxito con
  "(Demo)", y `aria-busy`/`aria-disabled` con "Subscribing…"—, con `role="status"
  aria-live="polite"`, `novalidate` + regex y borrado de `aria-invalid` al escribir. Markup
  idéntico a CONTRACT §3.6.
- **JS defensivo:** un IIFE `'use strict'`, sin librerías ni `innerHTML`; cada módulo envuelto en
  `try/catch` (`safely`); **todos** los selectores que usa existen en el HTML (verificado uno a
  uno); `pushState` con guardas; `reduced-motion` respetado en scroll y carril; el primer ítem de
  FAQ se abre con JS y el acordeón cierra a los hermanos. `node --check` sin errores.
- **Ensamblaje determinista:** `assemble.mjs` re-ejecutado da **exit 0** y la copia
  `out/wellora-landing.html` es **byte a byte idéntica** (mismo SHA-256).
- **4 de los 6 gráficos cuadran al minuto:** dona 247.31/301.59 = **82%** (score 82 ✓); Mental
  62→78 exactos ✓; Energy cierra en 76 y su media es 66.6≈67 ✓; la racha del heatmap es 9 días ✓
  y las celdas oscuras justifican el "16/21" ✓.

---

## 3. Riesgos no verificables (solo comprobables en navegador)

1. **Orden de pintado real de las polaroids**: la corrección depende de que el `z-index:2` de
   `.hero-title/.hero-lede/.hero-actions` (**1024-1030**, hoja base) gane a `.polaroid-slot`
   (**1074-1077**, hoja posterior). Se resuelve por orden de documento, pero solo se confirma
   renderizando; lo mismo para el solape de M5 a 1024px.
2. **Peso inicial de red**: 4 imágenes *eager* del hero (3 sin `fetchpriority`) + 2 hojas de
   Google Fonts. El entregable ya excede el presupuesto que él mismo declara: **146 940 B =
   143.5 KiB, +23.5 KiB sobre ~120 KB**, aviso que el ensamblador emite como `[WARN]` y que la
   fase 9 debe aceptar o corregir explícitamente.
3. **Animaciones continuas fuera del viewport**: el hero y el CTA usan `infinite alternate` de
   48 s (**975, 983, 991, 2092**) y no hay ningún `IntersectionObserver` que las pause al salir
   de pantalla (el observer de **3523** solo gobierna los revelados, que sí se hacen
   `unobserve`). Son `transform` y el CTA lleva `will-change`, así que el coste se mide con el
   panel de rendimiento, pero contradice el criterio de SPEC §4. No hay tampoco
   `content-visibility` ni `scroll-margin-top` en todo el CSS (verificado: 0 ocurrencias), lo
   que hace que el header fijo de 72px tape el inicio de cada sección al saltar por ancla.
4. **`overflow-x: hidden` en `body`** (**268**) absorbe cualquier desborde residual: puede estar
   ocultando un overflow real (p. ej. `right:-16%` del cloud B, **980**) en lugar de resolverlo.
   Solo se ve en un navegador con el elemento resaltado.
5. **Desplazamiento por teclado del carril** (`tabindex="0"` + `role="region"`, **3182**): que
   las flechas hagan *scroll* del contenedor enfocado depende del motor; en Safari/iOS puede
   requerir `overscroll-behavior` explícito.
6. **Estados reales de foco del drawer a 768–1023px** (M4) y **foco tras el skip link**:
   `main` no tiene `tabindex="-1"`, así que algunos navegadores mueven el foco pero otros solo
   desplazan; el efecto es perceptible únicamente con teclado real.

---

# Cierre (fase 9 · corrección y validación final)

**Método.** Todas las correcciones se han hecho en `wellora-build/parts/` y el entregable se ha
**regenerado** con `node wellora-build/out/assemble.mjs`, de modo que sigue siendo determinista.
No se ha tocado `SPEC.md`, `CONTRACT.md` ni `out/assemble.mjs`. `wellora-landing.html` (raíz) y
`wellora-build/out/wellora-landing.html` son **byte a byte idénticos**.

- **Parciales modificados (9):** `00-tokens.css` 7 261 B · `05-base.css` 14 741 B ·
  `14-hero.css` 11 513 B · `23-metrics.html` 17 134 B · `26-metrics.css` 6 903 B ·
  `31-blog.html` 4 637 B · `35-mid2.css` 11 821 B · `45-tail.css` 10 963 B · `90-app.js` 11 855 B.
  Todos UTF-8 sin BOM, LF puro, no vacíos.
- **Entregable final:** **152 369 B** (148.8 KiB), UTF-8 sin BOM, 0 CR.

## 1 · Estado de cada hallazgo

### Bloqueantes

| # | Estado | Qué se hizo (o por qué no) |
|---|---|---|
| **B1** | **Resuelto** | `26-metrics.css`: `.metrics-svg__label` pasa a `fill: var(--color-text-secondary)` → **7.58:1** sobre blanco y **7.24:1** sobre `--color-bg-section` (antes 2.56:1 / 2.45:1). Afecta a los 6 gráficos. El terciario queda fuera de los ejes, como pedía la corrección. |
| **B2** | **No resuelto — el hallazgo es erróneo** | La medición toma el `y` inicial del `d` como alto de barra, pero las barras son rectángulos redondeados (`a4 4 0 0 1 4 -4`) y su tapa sube 4px. Medido en la **tapa real** (`y − 4`) con la escala que fijan los propios rótulos (40px = 5h → 1px = 7.5 min): `y=38→34` 465 min, `32→28` 510, `36→32` 480, `27.34→23.34` 545, `34→30` 495, `25.34→21.34` 560, `37.86→33.86` 466. Mínimo **465 min = 7h 45m**, máximo **560 min = 9h 20m**, media **503 min = 8h 23m**: coinciden al minuto con el `aria-label` y con el titular. La corrección propuesta (bajar 4px cada `y`) daría 8h 15m / 9h 50m / 8h 53m y **rompería** el dato. No se ha tocado el gráfico. |
| **B3** | **Resuelto** | `23-metrics.html`: "Explore all metrics →" deja de ser `<a href="#metrics">` y pasa a `<span class="section-head__action metrics-link">` (mismo aspecto; color a `--color-primary-dark` por AA). `31-blog.html`: "View all" pasa a `<span>` con las mismas clases `.btn` y `cursor: default` (regla `.blog-view-all`), y los 3 títulos del carril dejan de ser enlaces. Se eliminan las reglas que quedaban muertas (`.blog-card__link::after`, hover azul del título). **5 tab-stops inútiles → 0.** No se inventan destinos. |

### Mayores

| # | Estado | Qué se hizo (o por qué no) |
|---|---|---|
| **M1** | **Resuelto** | `.btn--primary`, `.btn--on-dark` y el submit del newsletter usan `--color-primary-dark` → **5.17:1** con blanco (antes 3.68:1). Como el tono base ya es el oscuro, el hover responde con `box-shadow: var(--shadow-hover)` + `scale(1.02)` en vez de oscurecer más (no hay tono más oscuro en la paleta sin inventar hexadecimales). **Extensión coherente del mismo criterio** a dos casos que la auditoría no enumeró y que fallaban igual (3.68:1 a 13–15px): el `.skip-link` y los enlaces sueltos `p a, li a` de la base. |
| **M2** | **Resuelto** | `00-tokens.css`: `--on-dark-legal` 0.3 → **0.5** (**5.24:1** sobre `#0F172A`). Con ese token pasan AA la línea legal y la nota del newsletter. `.footer-col__title` (11–12px, 3.81:1 con `--on-dark-faint`) pasa también a `--on-dark-legal`: conserva la jerarquía por debajo de los enlaces (0.6) y cumple AA. |
| **M3** | **Resuelto** | `05-base.css` (bloque `prefers-reduced-motion`): `animation-duration/iteration-count` se sustituyen por **`animation: none !important`**. Con la versión anterior la deriva corría una vez y quedaba congelada en el keyframe final, con el salto de 34px de las nubes del CTA. Beneficio colateral: el punto pulsante del botón "Subscribing…" y la animación de apertura de FAQ también quedan inertes con reduced-motion. |
| **M4** | **Resuelto** | `90-app.js`: `matchMedia('(min-width: 768px)')` → **1024px**, el mismo breakpoint que usan `.nav-toggle` (14-hero.css) y `.nav-open` (`max-width:1023px`). Los tres breakpoints del componente quedan unificados y el bloqueo de scroll ya no se pierde en la franja 768–1023px. |
| **M5** | **No resuelto — el hallazgo es erróneo** | Las polaroids se posicionan respecto a `.hero-content` (700px con `position:relative`), con el borde interior a **4px dentro** de la columna (`left: calc(4px - var(--w))`). El giro las alarga ~14.5px por lado como máximo (w=180 → caja de 180×221 girada 8°), así que la penetración máxima es **18.5px**. El titular empieza a **20px** y el párrafo a **70px** (es *más estrecho* que el titular: tiene más aire, no menos). No hay solape a ningún ancho ≥1024px; el caso más justo es el titular a ≥1440px (1.5px sobre su *caja*, no sobre las letras), y a esa altura vertical la polaroid 1 es vecina del párrafo (51.5px de aire) y de los CTAs (≥150px). No se ha tocado la geometría del hero. |
| **M6** | **Resuelto (a y b)** | (a) `26-metrics.css`: fuera la rejilla de 2 columnas a 768px → **1 columna hasta 1024px y 3 desde 1024px**, como SPEC §2/S6 y §1.5. (b) `14-hero.css`: los cuatro anchos del bloque desktop pasan del tope de un `clamp()` a los valores de SPEC §2/S2 (**180/160/170/150px**) desde 1024px, sin esperar a los 1440px. La verificación geométrica de M5 confirma que el aumento no crea solapes. |

### Menores

| # | Estado | Qué se hizo (o por qué no) |
|---|---|---|
| **m1** | **No resuelto — mismo error de medición que B2** | Con la tapa real (`y−4`) y la escala de sus propios rótulos (1px = 1 min): 32, 45, 28, 52, 38, 64, 41 → **suma 300 min**, media **42.86 ≈ 43 min/día**, pico **64 min el sábado** (índice 6 = S). El `aria-label` y el titular son exactos, y el rótulo `64` está 4px sobre la tapa física de su barra. La corrección sugerida (60 min / 272) describiría un gráfico distinto. |
| **m2** | **No resuelto — desviación aceptada** | En 768–1023px las 4 polaroids van en fila dentro del flujo (no superpuestas al texto). Se acepta y **se declara aquí**: adelantar el régimen absoluto a 768px dejaría las polaroids casi enteras fuera del viewport (a 768px solo hay 34px de columna a cada lado de los 700px de texto), así que sería peor que la fila. La SPEC no describe el comportamiento de tablet; esta nota es el registro que debía ir a SPEC §5 (prohibido editar en esta fase). |
| **m3** | **Resuelto** | `26-metrics.css`: `.metrics` pasa a `--color-bg-section` (bento sobre gris con cards blancas, como la referencia visual y como S5/S7). |
| **m4** | **Resuelto** | `35-mid2.css`: `.pricing-card:hover` añade `box-shadow: var(--shadow-hover)` (sin `transform`, para no romper el subgrid). Era la única card sin elevación. |
| **m5** | **Resuelto** | `45-tail.css`: `.footer-social__link` 40×40 → **44×44** (el `gap` de 16px lo absorbe). `35-mid2.css`: `.faq-toggle` 28×28 → **34×34** dentro de un `<summary>` de ≥64px de alto. |
| **m6** | **No resuelto — registrado aquí** | Las dos desviaciones de token del badge (`--color-primary-dark`) y de `/month` (secundario en vez de terciario) son correctas por AA y **se mantienen**. No se pueden anotar en SPEC §5 (prohibido editar SPEC.md en esta fase): quedan registradas en este cierre para que el propietario del documento las incorpore. |
| **m7** | **No resuelto — contradice la SPEC** | SPEC §2/S1 fija literalmente el enlace "**More** (este último con chevron-down)". Quitar el chevron o renombrarlo a "FAQ" incumpliría el texto vinculante del diseño, así que no se ha tocado. Recomendación para el propietario: o se implementa el submenú, o se corrige SPEC §2/S1 y se aplica en la misma pasada. |
| **m8** | **Resuelto** | `23-metrics.html`: se eliminan los 6 `<title>` de los `<svg role="img">` (no solo los 2 señalados). El nombre accesible queda en `aria-label`, sin alternativa duplicada que algunos lectores concatenan. Se anota en el comentario de cabecera del parcial. |
| **m9** | **No resuelto — registrado aquí** | Las cadenas de honestidad ("illustrative mockups", "Sample data for illustration — not medical advice.", "Sample data and a simulated signup") **se conservan**; se registran en este cierre por el mismo motivo que m6 (SPEC §5 no es editable en la fase 9). |

### Riesgos de §3

| Riesgo | Estado |
|---|---|
| 1 · Orden de pintado de las polaroids | **Resuelto sin navegador.** El análisis del contexto de apilado muestra que `.hero-polaroids` (absoluto, `z-index: auto`) **no** crea contexto propio, así que sus slots (`z-index:1/2`) competían en el contexto de `.hero-content` con el `z-index:2` del texto y, por orden de documento (van últimos), habrían pintado por encima. `14-hero.css` sube el texto a **`z-index:3`**: la afirmación del comentario pasa a ser cierta a cualquier zoom o tamaño de fuente del usuario. |
| 2 · Peso inicial de red / presupuesto | **Aceptado explícitamente.** 152 369 B = **148.8 KiB**, +28.8 KiB sobre los ~120 KB de SPEC §4 (el ensamblador lo emite como `[WARN]`, exit 0). El exceso son **33 131 B de comentarios internos en español** (documentación de tokens, hooks y desviaciones, que SPEC §0 y CONTRACT §1 piden mantener en los parciales). Comprimido, el archivo completo pesa **35 036 B**, y no hay ninguna petición de red propia (solo Google Fonts y Unsplash, declaradas). Se acepta el aviso en lugar de destruir la documentación; si el propietario quiere cumplir el presupuesto al byte, la vía correcta es minificar en el ensamblaje (una línea con un minificador), no borrar comentarios de los parciales. |
| 3 · Animaciones continuas fuera del viewport | **Resuelto.** (a) `05-base.css`: `animation: none !important` con reduced-motion (M3). (b) Nuevo módulo `safelyInitDriftPause()` en `90-app.js`: un `IntersectionObserver` añade `.is-paused` a `.hero-clouds` y `.cta-clouds` cuando salen de pantalla, y `animation-play-state: paused` (14-hero.css y 45-tail.css) detiene la deriva. (c) Se añade `scroll-margin-top: calc(var(--header-h) + 16px)` a `.section` (y al input del newsletter), que faltaba en todo el CSS: el header fijo ya no tapa el inicio de la sección al saltar por ancla. |
| 4 · `overflow-x:hidden` en `body` | **Residual.** Sigue absorbiendo cualquier desborde; comprobarlo exige devtools con el elemento resaltado. |
| 5 · Scroll por teclado del carril | **Residual.** Depende del motor; no verificable sin navegador real (Safari/iOS). |
| 6 · Foco tras el skip link | **Residual.** `main` sigue sin `tabindex="-1"`; añadirlo obligaría a editar `out/assemble.mjs` (fase 7, fuera del alcance de la fase 9) y rompería la reproducibilidad del entregable desde `parts/`. |

## 2 · Comprobaciones re-ejecutadas

| Comprobación | Comando / método | Resultado |
|---|---|---|
| Ensamblaje determinista | `node wellora-build/out/assemble.mjs` | **exit 0**, 19 parciales, 1 aviso (presupuesto). Las 14 comprobaciones del ensamblador en `[ OK ]`; `out/` idéntico al entregable. |
| Entregable | lectura binaria | **152 369 B** (> 40 KiB), UTF-8 **sin BOM**, **0 CR** (LF puro). |
| Cabecera | — | `<!DOCTYPE html>` en el byte 0; `<html lang="en" class="no-js">`; charset en el byte 56; viewport, description y `<title>Wellora — Holistic Wellness</title>`. |
| Un solo `<script>` / `<style>` | recuento | **1 / 1**, sin `@import`, sin `<canvas>`, sin `<iframe>`. |
| JS inline | `vm.Script` sobre el bloque extraído (equivalente a `node --check`) | **sin errores de sintaxis**. |
| ids y referencias | `getElementById` del JS + las 52 anclas/ARIA/`for` del documento | **0 ids ausentes, 0 referencias sin destino**. Las 10 clases que consulta el JS existen en el HTML. |
| Hexadecimales | recuento en todo el archivo | **16** `#RRGGBB`, **los 16 dentro de `:root`**, **0 fuera**; 0 hex de 3 dígitos. |
| `!important` | recuento + contexto | **8 declaraciones, todas dentro de bloques `prefers-reduced-motion`** (7 en la base, 1 en el hero) y 1 mención en prosa dentro de un comentario. |
| Relleno | case-sensitive `TODO/FIXME/XXX/lorem ipsum` | **0**. Los 5 "todo/Todo" del archivo son la palabra española en comentarios (el ensamblador ya los distingue). |
| Secciones | recuento de marcado (sin comentarios) | **9 `<section>`** + header + footer = **11 bloques S1–S11**; **1 `<h1>`**, `aria-labelledby` en las 9. |
| Imágenes | recuento de marcado | **8 `<img>`, 8 con `alt` no vacío**, 8 con `width`/`height`/`loading`/`decoding`/`onerror` + `.img-fallback` (4 *eager*, 1 con `fetchpriority="high"`). |
| FAQ | recuento de marcado | **5 `<details class="faq-item">`** y 5 `<summary>`. |
| Enlaces muertos | recuento | `href="#blog"` ×6 y `href="#metrics"` ×4, todos a secciones distintas de la que los contiene (navegación real). `blog-card__link`: 0 ocurrencias. |

## 3 · Limitaciones restantes

1. **Presupuesto de SPEC §4 aceptado** (148.8 KiB brutos / 35.0 KiB gzip): ver riesgo 2.
2. **Tres desviaciones sin registrar en SPEC §5** (m2 tablet, m6 tokens AA, m9 cadenas de
   honestidad): este cierre es su registro; incorporarlas al documento es decisión del
   propietario de la SPEC, que la fase 9 tiene prohibido editar.
3. **m7 no resuelto** por contradicción directa con SPEC §2/S1 ("More" + chevron).
4. **Contraste del terciario a 13px** (`.metrics-card__footer`, `.metrics-card__split dt`,
   `.metrics-note`, `.blog-card__meta` ya en secundario): SPEC §2/S6 y §2/S11 **mandan**
   `--color-text-tertiary` ahí y SPEC §4 reserva el terciario para ≥14px. Es una contradicción
   interna de la SPEC, no un hallazgo de esta auditoría: no se ha tocado el diseño y se deja
   señalado por si el propietario quiere resolverla (bastaría cambiar esos tres selectores a
   `--color-text-secondary`).
5. **Los 4 enlaces sociales del pie apuntan a `#footer`** (su propio contenedor): son no-ops
   como los de B3, pero SPEC §2/S11 exige la fila de iconos con `aria-label` y **no existe
   ninguna cuenta real** que enlazar sin inventar presencia de marca. Se dejan como están y se
   señalan aquí.
6. **Verificación solo en navegador real**: solapes finos, orden de pintado efectivo, coste de
   las animaciones en el panel de rendimiento, scroll del carril por teclado y foco del drawer
   siguen sin poder comprobarse en este entorno (no se ha lanzado ningún servidor ni navegador).

---

## Correcciones posteriores a la auditoría (verificación en navegador real)

La limitación 6 anterior queda resuelta: el cierre se completó con **Chrome 152 headless
conducido por CDP** (`Emulation.setDeviceMetricsOverride`, emulación de `prefers-reduced-motion`,
`Input.dispatchKeyEvent`), no por deducción.

### Verificado sin cambios necesarios
- **8 anchos sin desborde horizontal** (360, 390, 768, 1024, 1100, 1152, 1280 y 1440 px):
  `documentElement.scrollWidth == clientWidth` en todos, forzando antes `overflow-x: visible`
  para no medir un valor enmascarado por el `overflow-x: hidden` del `body`.
- **Sin JavaScript**: `<html class="no-js">`, 0 de 40 revelados ocultos, 9 secciones, FAQ operable.
- **`prefers-reduced-motion: reduce`**: 0 de 40 nodos en estado no final y 0 animaciones en
  ejecución (estados finales inmediatos, no meramente acortados).
- **Foco por teclado**: `:focus-visible` con contorno `2px solid #3B82F6` y offset 2px; el skip
  link es el primer tab-stop.
- **Menú móvil**: abre (`aria-expanded="true"`, `aria-label` "Close menu", `body.nav-open`,
  5 enlaces) y cierra con `Escape`, devolviendo el foco al botón.
- **Formulario**: inválido → "Please enter a valid email address." con `aria-invalid="true"` y
  `role="status" aria-live="polite"`; válido → "Thanks — you're on the list. (Demo)", con el botón
  restaurado.
- **Carril**: `role="region"`, `tabindex="0"`, `aria-label` correcto y desplazamiento programático.
- **Consola**: sin errores ni excepciones en toda la sesión.
- **Imágenes**: las 8 URLs de Unsplash responden `200` y cargan 8/8 al recorrer la página. Las 3
  que aparecían como «fallidas» en una medición previa eran lazy-load por debajo del pliegue, no
  enlaces muertos.

### Defectos encontrados en navegador y corregidos
1. **+4px de scroll horizontal a 1024–1279px** (`35-mid2.css`). `.blog-rail` sangra 4px por lado
   (`margin-inline: -4px`) y desde 1024px `.container` pierde su padding lateral
   (05-base.css L165), así que el sangrado dejó de tener cojín y el documento crecía 4px: medido
   1028/1104/1156 a 1024/1100/1152, y 0 a 1280 (donde el contenedor ya está centrado con margen).
   Corregido con `overflow-x: clip` en `.blog`, que recorta sólo el área de padding del carril:
   ninguna card, sombra visible ni anillo de foco cambia de sitio.
2. **Polaroid nº1 recortada ~29px por la izquierda a 1024px** (`14-hero.css`). El canal a cada lado
   de la columna de 700px mide 162px, pero la caja girada de una polaroid de 180px mide ~209px. Se
   añade la franja `1024–1151px` que escala el conjunto (150/134/142/126px); desde 1152px siguen
   vigentes los anchos exactos de SPEC §2/S2.
3. **El FAQ arrancaba con la primera respuesta abierta** (`90-app.js`). El JS forzaba
   `items[0].open = true`, contra SPEC §2/S9 («colapsada por defecto») y con un efecto perverso: el
   primer clic del usuario cerraba en lugar de abrir (medido: al cargar 1 abierto → clic → 0,
   mientras los otros cuatro sí abrían). Eliminado el estado inicial forzado, de modo que el estado
   con JS coincide con el de sin JS. Acordeón revalidado: abrir la 2 → `01000`; abrir la 4 con la 2
   abierta → `00010` (la 2 se cierra sola); cerrar → `00000`; reabrir → `00010`.
4. **Botones del carril visibles sin recorrido** (`90-app.js`). A 1024px el carril tiene 36px de
   recorrido y «anterior» seguía visible sin hacer nada. Ahora cada botón se oculta en su extremo
   (`scroll` + `resize` + `load`): al inicio `prev` oculto / `next` visible; tras avanzar al tope
   `prev` visible / `next` oculto; al volver, el estado inicial.

### Limitación que se mantiene
- **Presupuesto de tamaño**: el entregable pesa 154 565 B (150,9 KiB) frente al objetivo blando de
  ~120 KB de SPEC §4, 30,9 KiB por encima. Se acepta de forma consciente: el HTML va sin minificar
  y comentado a propósito, porque es el artefacto que una persona va a leer y editar; minificar CSS
  y JS lo acercaría al objetivo a costa de la auditabilidad. El ensamblador lo señala como aviso,
  no como fallo.
- Los demás puntos de «Riesgos no verificables» (contraste medido con herramientas externas,
  textura fina del render, coste real en el panel de rendimiento y comportamiento en Safari o
  Firefox) siguen fuera del alcance de lo comprobado aquí.
