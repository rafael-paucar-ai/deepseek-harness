# DIRECTION — Wellora

**Tesis visual:** calma clínica pero cálida — "cielo abierto": una página de aire, luz azul
pálida y tipografía serif editorial que sostiene datos de bienestar con honestidad y sin
ruido. Máxima claridad, cero ornamento decorativo sin función.

**Asset focal del hero:** una de las cuatro polaroids (meditación) tratada como pieza
principal — marco blanco, rotación −8°, sombra difusa, superpuesta al titular sin tapar los
CTA. Las otras tres son eco rítmico en escala menor.

**Jerarquía tipográfica:** Playfair Display 700 en h1/h2/h3/logo con *italic* editorial en una
palabra por titular ("better", "shouldn't feel like", "Real progress.", "everything"); Inter
400 cuerpo / 500 UI / 600 overlines. Esa tensión serif↔sans es el contraste principal; el
color no carga la jerarquía, el tamaño y el peso sí.

**Sistema de color:** un solo azul (`--color-primary`) gobierna foco, CTA y datos; tres
peldaños de tinte (`primary-light`, `primary-ultralight`, `bg-section`) construyen secciones
sin nuevas familias; `bg-dark` queda para el bloque de cierre; verde y amarillo solo como
acento de dato. Sin degradados saturados ni vidrio.

**Secuencia:** header translúcido → hero (máximo aire) → philosophy (pausa centrada) →
conversation (grid 60/40, ritmo asimétrico) → process (3 cards) → metrics bento (densidad
máxima de datos) → pricing (decisión) → blog (carril horizontal, respiro) → FAQ (columna
estrecha) → CTA bookend del hero → footer oscuro. La densidad sube y baja en cada tramo.

**Narrativa de movimiento:** tres movimientos, nada más. (1) Deriva lenta de nubes en hero y
CTA, 48 s, con parallax diferencial; (2) revelado por scroll `translateY(30px)` → 0, 0.6 s,
escalonado de 70 ms en grupos: titulares primero, apoyo después; (3) micro-respuesta en
hover/focus: elevar 4 px, oscurecer, `scale(1.02)` en botones. Ensayo → datos → decisión.

**Motor de scroll suave: ninguno.** GSAP, Lenis y Locomotive son frameworks y el encargo los
prohíbe. Se conserva el espíritu con `IntersectionObserver` + transiciones CSS y scroll suave
nativo, anulado con reduced-motion.

**Three.js: ninguno.** El lenguaje visual es plano, tipográfico y editorial; un canvas no
aportaría profundidad y violaría la restricción de frameworks y de `<canvas>`.

**Procedencia de assets:** fotos de Unsplash con `w=` (SPEC §3), siempre con `alt` en inglés,
`width/height`, `loading="lazy"` y `onerror` → `.img-fallback` con degradado de tokens. Nubes,
glifos, iconos y gráficos de datos son SVG inline de autoría propia. Marca ficticia declarada;
sin testimonios, logos ni claims médicos.
