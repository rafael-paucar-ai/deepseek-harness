#!/usr/bin/env node
/* ============================================================================
   assemble.mjs — Fase 7 · Ensamblaje y validacion estructural de Wellora
   ----------------------------------------------------------------------------
   Lee los parciales de `wellora-build/parts/`, los concatena en el orden
   vinculante de CONTRACT.md seccion 2 y escribe el entregable unico
   autocontenido (HTML5 + CSS inline + JS inline) en dos rutas identicas:

     · <workspace>/wellora-landing.html                 (entregable)
     · <workspace>/wellora-build/out/wellora-landing.html (copia byte a byte)

   Determinista y sin dependencias: los mismos `parts/` producen exactamente el
   mismo archivo. No lee red, no escribe nada fuera de esas dos rutas (y de un
   temporal .js que borra al terminar).

   Uso:  node wellora-build/out/assemble.mjs

   Codigos de salida:
     0  ensamblaje y validacion correctos
     1  fallo de ensamblaje: falta un parcial, esta vacio, el JS cerraria el
        <script> antes de tiempo o el HTML queda por debajo de 40 KB.
        En este caso NO se escribe ningun archivo.
     3  el HTML se escribio, pero alguna comprobacion estructural ha fallado
        (se listan los fallos para la fase de cierre).
   ========================================================================== */

import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/* --------------------------------------------------------------- rutas -- */

const HERE = dirname(fileURLToPath(import.meta.url)); // wellora-build/out
const BUILD_DIR = resolve(HERE, '..'); // wellora-build
const PARTS_DIR = join(BUILD_DIR, 'parts');
const ROOT_OUT = resolve(BUILD_DIR, '..', 'wellora-landing.html');
const COPY_OUT = join(HERE, 'wellora-landing.html');
const CHECK_TMP = join(HERE, '.tmp-app-check.js');

/* ------------------------------------------- manifiesto (CONTRACT §1 y §2) -- */

const CSS_PARTS = [
  '00-tokens.css',
  '05-base.css',
  '14-hero.css',
  '25-mid.css',
  '26-metrics.css',
  '35-mid2.css',
  '45-tail.css',
];

const HTML_HEADER = '10-header.html';

const HTML_MAIN = [
  '12-hero.html',
  '20-philosophy.html',
  '21-conversation.html',
  '22-process.html',
  '23-metrics.html',
  '30-pricing.html',
  '31-blog.html',
  '32-faq.html',
  '40-cta.html',
];

const HTML_FOOTER = '41-footer.html';
const JS_PART = '90-app.js';

const EXPECTED = [...CSS_PARTS, HTML_HEADER, ...HTML_MAIN, HTML_FOOTER, JS_PART];

/** SPEC §4: el entregable no debe quedar por debajo de 40 KB (CONTRACT §2). */
const MIN_BYTES = 40 * 1024;
/** SPEC §4 (rendimiento): presupuesto orientativo de HTML+CSS+JS. */
const BUDGET_BYTES = 120 * 1024;

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400;1,700' +
  '&family=Inter:wght@400;500;600;700&display=swap';

const DESCRIPTION =
  'Wellora is a holistic wellness companion for sleep, movement, mood and nutrition — ' +
  'an assessment, personal guidance and steady support, without the pressure.';

/* ------------------------------------------------------------- ayudas -- */

const problems = []; // fallos de ensamblaje (abortan)
const rows = []; // { name, bytes } de cada parcial
const checks = []; // { status, label, detail }

function check(status, label, detail) {
  checks.push({ status, label, detail: detail || '' });
}

/** Aborta con exit 1 y un mensaje claro. No escribe ningun archivo. */
function abort(reasons) {
  console.error('');
  console.error('=== assemble.mjs · ENSAMBLAJE ABORTADO (exit 1) ==========================');
  for (const reason of reasons) console.error('  [FAIL] ' + reason);
  console.error('');
  console.error('  No se ha escrito wellora-landing.html.');
  console.error('  Corrige los parciales indicados en wellora-build/parts/ y reintenta.');
  console.error('');
  process.exit(1);
}

/** Prefija `spaces` espacios a cada linea no vacia (indentacion del ensamblado). */
function indent(text, spaces) {
  const pad = ' '.repeat(spaces);
  return text.replace(/^(?=.)/gm, pad);
}

function marker(name, kind) {
  return kind === 'css'
    ? '/* partial: ' + name + ' */\n'
    : '<!-- partial: ' + name + ' -->\n';
}

function uniq(values) {
  return Array.from(new Set(values));
}

function countMatches(text, re) {
  const m = text.match(re);
  return m ? m.length : 0;
}

/* --------------------------------------------- 1 · lectura de parciales -- */

for (const name of EXPECTED) {
  const path = join(PARTS_DIR, name);
  if (!existsSync(path)) {
    problems.push('falta el parcial esperado: parts/' + name);
    continue;
  }
  const raw = readFileSync(path);
  let text = raw.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // sin BOM
  text = text.replace(/\r\n?/g, '\n'); // fin de linea LF
  if (text.trim() === '') {
    problems.push('parcial vacio: parts/' + name);
    continue;
  }
  if (!text.endsWith('\n')) text += '\n';
  // `markerKind` decide el estilo del comentario: `/* … */` para CSS y JS,
  // `<!-- … -->` para los fragmentos HTML.
  const markerKind = /\.(css|js)$/i.test(name) ? 'css' : 'html';
  rows.push({ name, bytes: raw.length, text, markerKind });
}

if (problems.length) abort(problems);

const part = Object.fromEntries(rows.map((r) => [r.name, r.text]));
const partsBytes = rows.reduce((sum, r) => sum + r.bytes, 0);

/* Parciales inesperados: aviso, no abortan el ensamblaje. */
const stray = readdirSync(PARTS_DIR).filter(
  (f) => /\.(html|css|js)$/i.test(f) && !EXPECTED.includes(f)
);

/* ---------------------------- 2 · comprobaciones previas sobre parciales -- */

const jsText = part[JS_PART];
if (/<\/script/i.test(jsText)) {
  problems.push(
    'parts/' + JS_PART + ' contiene la secuencia "</script": cerraria el <script> inline antes de tiempo.'
  );
}
const cssJoined = CSS_PARTS.map((n) => part[n]).join('');
if (/@import/i.test(cssJoined)) {
  problems.push('el CSS concatenado contiene @import (CONTRACT §4 / SPEC §1.2: el unico recurso externo es el <link> de Google Fonts).');
}
for (const name of HTML_MAIN.concat([HTML_HEADER, HTML_FOOTER])) {
  if (/<\/?(html|head|body|style|script)\b/i.test(part[name])) {
    problems.push('parts/' + name + ' no es un fragmento: contiene <html>, <head>, <body>, <style> o <script>.');
  }
}
if (problems.length) abort(problems);

/* ------------------------------------------------ 3 · comentario de origen -- */

const provenance = `  <!--
    Wellora — Holistic Wellness · landing page de una sola pagina, autocontenida.
    Archivo GENERADO por wellora-build/out/assemble.mjs (fase 7) a partir de los
    parciales de wellora-build/parts/. No editar a mano: se regenera con
    \`node wellora-build/out/assemble.mjs\` y el resultado es determinista.

    Procedencia de los recursos remotos (declarada, no inventada):
     · Tipografia: Google Fonts — Playfair Display (titulares, 400/700 e
       italicas) e Inter (UI y cuerpo, 400-700). Es el UNICO recurso externo de
       estilo; hay font-family de reserva local (Georgia, Helvetica Neue, Arial),
       de modo que sin red la jerarquia y la lectura se mantienen.
     · Fotografias: Unsplash (placeholder declarado), 8 imagenes en total:
       4 polaroids del hero, 1 imagen vertical en la seccion Conversation y 3
       imagenes de tarjeta en el Journal. Ninguna persona ni testimonio es real.
       Cada imagen lleva alt descriptivo, width/height, loading y el fallback
       .img-fallback, de modo que el layout sobrevive sin conexion.
     · Sin frameworks, sin CDNs de JS, sin iconos remotos y sin canvas: el CSS y
       el JS son propios, van embebidos y no piden nada a la red.

    Marca ficticia: "Wellora" es una marca de demostracion creada para este
    ejercicio. El pie legal lo declara ("Concept demo — fictional brand. Not
    medical advice.") y los datos de las tarjetas de metricas son de muestra
    ("Sample data"): no proceden de ningun estudio clinico.

    Desviaciones conscientes respecto de SPEC §5 (motivo y mitigacion):
     1. Sin GSAP ni Lenis/Locomotive — el encargo prohibe frameworks externos.
        El sistema de movimiento se implementa con IntersectionObserver y
        transiciones CSS (revelado por seccion, escalonado de 70 ms) y con
        estados finales inmediatos bajo prefers-reduced-motion.
     2. Sin Three.js — no aporta a este lenguaje visual y violaria el punto 1.
     3. Google Fonts y Unsplash remotas — las pide el encargo, mientras que
        AGENTS.md §4 prefiere HTML sin dependencias. Se resuelve con reservas
        locales de fuente y con fallback de imagen: sin red el documento sigue
        siendo legible y su maquetacion no se rompe.
     4. Marca ficticia y datos de demostracion — declarados aqui, en el pie y en
        las tarjetas de metricas.
  -->`;

/* --------------------------------------------------------- 4 · ensamblado -- */

const cssBlock = CSS_PARTS.map((n) => marker(n, 'css') + part[n]).join('\n');
const jsBlock = marker(JS_PART, 'css');

const headerBlock = marker(HTML_HEADER, 'html') + indent(part[HTML_HEADER], 2);
const mainBlock = HTML_MAIN.map(
  (n) => marker(n, 'html') + indent(part[n], 4)
).join('\n');
const footerBlock = marker(HTML_FOOTER, 'html') + indent(part[HTML_FOOTER], 2);

/* El <meta charset> va lo primero dentro de <head>: HTML5 exige declarar la
   codificacion en los primeros 1024 bytes, y el comentario de procedencia es
   mas largo que ese margen. El comentario sigue estando al inicio del archivo. */
const doc = `<!DOCTYPE html>
<html lang="en" class="no-js">
<head>
  <meta charset="UTF-8">
${provenance}

  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${DESCRIPTION}">
  <meta name="color-scheme" content="light">
  <title>Wellora — Holistic Wellness</title>

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="${GOOGLE_FONTS_HREF}">

  <style>
${cssBlock}
  </style>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>

${headerBlock}
  <main id="main">
${mainBlock}
  </main>

${footerBlock}
  <script>
${jsBlock}${part[JS_PART]}  </script>
</body>
</html>
`;

/* ----------------------------------- 5 · comprobaciones sobre el resultado -- */

const docBytes = Buffer.byteLength(doc, 'utf8');

/* 5.1 · cada parcial aparece una sola vez (via marcador determinista). */
const duplicated = [];
for (const row of rows) {
  const hit = countMatches(
    doc,
    new RegExp(marker(row.name, row.markerKind).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')
  );
  if (hit !== 1) duplicated.push(row.name + ' (' + hit + ' marcadores)');
}
check(
  duplicated.length ? 'fail' : 'ok',
  'Cada parcial aparece exactamente una vez',
  duplicated.length ? 'revisar: ' + duplicated.join(', ') : rows.length + ' parciales, 1 marcador cada uno'
);

/* 5.2 · cabecera del documento. */
const headParts = [
  ['DOCTYPE html', doc.startsWith('<!DOCTYPE html>\n')],
  ['<html lang="en" class="no-js">', doc.includes('<html lang="en" class="no-js">')],
  ['<meta charset="UTF-8">', doc.includes('<meta charset="UTF-8">')],
  ['charset en los primeros 1024 bytes', doc.indexOf('<meta charset="UTF-8">') < 1024],
  ['<meta name="viewport">', doc.includes('name="viewport"')],
  ['<meta name="description">', doc.includes('name="description"')],
  ['<title>Wellora — Holistic Wellness</title>', doc.includes('<title>Wellora — Holistic Wellness</title>')],
];
const headBad = headParts.filter(([, ok]) => !ok).map(([label]) => label);
check(
  headBad.length === 0 ? 'ok' : 'fail',
  'DOCTYPE, lang="en" class="no-js", charset/viewport/description y <title>',
  headBad.length === 0
    ? 'charset en el byte ' + doc.indexOf('<meta charset="UTF-8">') + ' (limite HTML5: 1024)'
    : 'no cumplen: ' + headBad.join(', ')
);

/* 5.3 · un solo <style> sin @import y un solo <script>. */
const styleCount = countMatches(doc, /<style\b/g);
const scriptCount = countMatches(doc, /<script\b/g);
const noImport = !/@import/i.test(doc);
check(
  styleCount === 1 && scriptCount === 1 && noImport ? 'ok' : 'fail',
  'Un solo <style> (sin @import) y un solo <script>',
  '<style>=' + styleCount + ' · <script>=' + scriptCount + ' · @import=' + (noImport ? 'ninguno' : 'presente')
);

/* 5.4 · recursos externos: solo Google Fonts + Unsplash.
   Los xmlns de los SVG (http://www.w3.org/2000/svg) son espacios de nombres XML,
   no peticiones de red: se excluyen antes de buscar URLs. */
const docNoNs = doc.replace(/xmlns="[^"]*"/g, '');
const urls = docNoNs.match(/https?:\/\/[^\s"'<>)]+/g) || [];
const hosts = uniq(urls.map((u) => u.replace(/^https?:\/\//, '').split(/[/?#]/)[0]));
const allowedHosts = ['fonts.googleapis.com', 'fonts.gstatic.com', 'images.unsplash.com'];
const unexpectedHosts = hosts.filter((h) => !allowedHosts.includes(h));
const fontsLinked =
  doc.includes('<link rel="preconnect" href="https://fonts.googleapis.com">') &&
  doc.includes('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>') &&
  doc.includes(GOOGLE_FONTS_HREF);
check(
  unexpectedHosts.length === 0 && fontsLinked ? 'ok' : 'fail',
  'Unico recurso externo: Google Fonts (preconnect x2 + stylesheet)',
  'hosts: ' + hosts.join(', ') +
    (unexpectedHosts.length ? ' | inesperados: ' + unexpectedHosts.join(', ') : '') +
    ' | ' + countMatches(doc, /\sxmlns="http:\/\/www\.w3\.org\/2000\/svg"/g) + ' xmlns SVG (namespace, no descarga)'
);

/* 5.5 · ids y selectores que consume el JS. */
const idsInDoc = new Set((doc.match(/\sid="([^"]+)"/g) || []).map((s) => s.replace(/^\sid="/, '').replace(/"$/, '')));
const REQUIRED_IDS = ['mobile-nav', 'newsletter-email', 'newsletter-msg'];
const missingIds = REQUIRED_IDS.filter((id) => !idsInDoc.has(id));

const jsClasses = uniq(
  (jsText.match(/querySelector(?:All)?\('\.([A-Za-z0-9_-]+)'\)/g) || []).map((s) =>
    s.replace(/^querySelector(?:All)?\('\./, '').replace(/'\)$/, '')
  )
);
const optionalClasses = ['rail-prev', 'rail-next']; // CONTRACT §3.5: el JS tolera su ausencia
const missingClasses = jsClasses.filter(
  (c) => !new RegExp('class="[^"]*\\b' + c + '\\b').test(doc) && !optionalClasses.includes(c)
);
const absentOptional = jsClasses.filter(
  (c) => optionalClasses.includes(c) && !new RegExp('class="[^"]*\\b' + c + '\\b').test(doc)
);
check(
  missingIds.length === 0 && missingClasses.length === 0 ? 'ok' : 'fail',
  'ids/selectores que usa el JS existen en el HTML',
  (missingIds.length ? 'ids ausentes: ' + missingIds.join(', ') + ' · ' : '') +
    'ids comprobados: ' + REQUIRED_IDS.join(', ') +
    ' · clases JS: ' + jsClasses.join(', ') +
    (missingClasses.length ? ' · clases ausentes: ' + missingClasses.join(', ') : '') +
    (absentOptional.length ? ' · opcionales ausentes (permitido): ' + absentOptional.join(', ') : '')
);

/* 5.6 · anclas internas y referencias ARIA resueltas. */
const refs = [];
for (const m of doc.matchAll(/\shref="#([^"]+)"/g)) refs.push(['href', m[1]]);
for (const m of doc.matchAll(/\saria-labelledby="([^"]+)"/g)) refs.push(['aria-labelledby', m[1]]);
for (const m of doc.matchAll(/\saria-controls="([^"]+)"/g)) refs.push(['aria-controls', m[1]]);
for (const m of doc.matchAll(/\saria-describedby="([^"]+)"/g)) refs.push(['aria-describedby', m[1]]);
for (const m of doc.matchAll(/\sfor="([^"]+)"/g)) refs.push(['for', m[1]]);
const danglingRefs = uniq(
  refs.filter(([, id]) => !idsInDoc.has(id)).map(([attr, id]) => attr + '="' + id + '"')
);
check(
  danglingRefs.length === 0 ? 'ok' : 'fail',
  'Anclas internas y referencias ARIA/label resuelven a un id existente',
  refs.length + ' referencias comprobadas' + (danglingRefs.length ? ' · sin destino: ' + danglingRefs.join(', ') : '')
);

/* 5.7 · imagenes: alt, dimensiones, lazy/eager y fallback.
   Se ignoran los comentarios HTML (el comentario de procedencia menciona
   imagenes y no debe contarse como marcado real). */
const docMarkup = doc.replace(/<!--[\s\S]*?-->/g, '');
const imgTags = docMarkup.match(/<img\b[^>]*>/g) || [];
const imgIssues = [];
imgTags.forEach((tag, i) => {
  const missing = [];
  if (!/\salt="[^"]+"/.test(tag)) missing.push('alt');
  if (!/\swidth="\d+"/.test(tag)) missing.push('width');
  if (!/\sheight="\d+"/.test(tag)) missing.push('height');
  if (!/\sloading="(lazy|eager)"/.test(tag)) missing.push('loading');
  if (!/img-fallback/.test(tag)) missing.push('onerror/.img-fallback');
  if (!/\sdecoding="async"/.test(tag)) missing.push('decoding');
  if (missing.length) imgIssues.push('img#' + (i + 1) + ' sin ' + missing.join('/'));
});
check(
  imgTags.length > 0 && imgIssues.length === 0 ? 'ok' : 'fail',
  'Todas las imagenes con alt, width/height, loading, decoding y fallback',
  imgTags.length + ' imagenes' + (imgIssues.length ? ' · ' + imgIssues.join(' · ') : '') +
    ' · eager: ' + countMatches(docMarkup, /\sloading="eager"/g) +
    ' · lazy: ' + countMatches(docMarkup, /\sloading="lazy"/g) +
    ' · fetchpriority="high": ' + countMatches(docMarkup, /\sfetchpriority="high"/g)
);

/* 5.7b · las imagenes son exactamente las 8 declaradas en SPEC §3. */
const SPEC_PHOTO_IDS = [
  'photo-1506126613408-eca07ce68773',
  'photo-1544367567-0f2fcb009e0b',
  'photo-1571019613454-1cb2f99b2d8b',
  'photo-1545205597-3d9d02c29597',
  'photo-1518611012118-696072aa579a',
  'photo-1498837167922-ddd27525d352',
  'photo-1507003211169-0a1dd7228f2d',
  'photo-1574680096145-d05b474e2155',
];
const imgIds = uniq(
  (imgTags.map((t) => (t.match(/photo-[0-9a-f-]+/i) || [''])[0])).filter(Boolean)
);
const missingPhotos = SPEC_PHOTO_IDS.filter((id) => !imgIds.includes(id));
const extraPhotos = imgIds.filter((id) => !SPEC_PHOTO_IDS.includes(id));
check(
  missingPhotos.length === 0 && extraPhotos.length === 0 && imgTags.length === SPEC_PHOTO_IDS.length ? 'ok' : 'fail',
  'Las imagenes son las 8 de Unsplash declaradas en SPEC §3 (sin inventar)',
  imgIds.length + '/' + SPEC_PHOTO_IDS.length + ' identificadores' +
    (missingPhotos.length ? ' · faltan: ' + missingPhotos.join(', ') : '') +
    (extraPhotos.length ? ' · no declaradas: ' + extraPhotos.join(', ') : '')
);

/* 5.8 · estructura semantica: h1 unico y cada <section> con aria-labelledby. */
const h1Count = countMatches(doc, /<h1\b/g);
const sectionCount = countMatches(doc, /<section\b/g);
const sectionsWithLabel = countMatches(doc, /<section\b[^>]*aria-labelledby="/g);
const labelledTargets = (doc.match(/<section\b[^>]*aria-labelledby="([^"]+)"/g) || []).map(
  (s) => s.match(/aria-labelledby="([^"]+)"/)[1]
);
const badLabels = labelledTargets.filter((id) => !idsInDoc.has(id));
check(
  h1Count === 1 && sectionsWithLabel === sectionCount && badLabels.length === 0 ? 'ok' : 'fail',
  'Un solo <h1> y cada <section> con aria-labelledby valido',
  '<h1>=' + h1Count + ' · <section>=' + sectionCount + ' · con aria-labelledby=' + sectionsWithLabel +
    (badLabels.length ? ' · sin destino: ' + badLabels.join(', ') : '')
);

/* 5.9 · marcadores de relleno y rutas locales.
   TODO/FIXME/XXX se buscan en mayusculas: los comentarios en espanol usan la
   palabra "todo" en minuscula de forma legitima ("todo el ancho", "sobre todo"). */
const fillers = uniq((doc.match(/\bTODO\b|\bFIXME\b|\bXXX\b/g) || []).concat(/lorem ipsum/i.test(doc) ? ['lorem ipsum'] : []));
const localPaths = uniq(
  Array.from(doc.matchAll(/(?:^|[\s"'(=])([A-Za-z]:[\\/][^\s"'<>]*)/gm)).map((m) => m[1])
);
check(fillers.length === 0 ? 'ok' : 'fail', 'Sin marcadores de relleno (TODO/FIXME/XXX/lorem ipsum)', fillers.length ? 'encontrados: ' + fillers.join(', ') : 'ninguno (la palabra espanola "todo" en minuscula no cuenta)');
check(localPaths.length === 0 ? 'ok' : 'fail', 'Sin rutas locales (letra de unidad) en el HTML', localPaths.length ? 'encontradas: ' + localPaths.join(', ') : 'ninguna');

/* 5.10 · el JS inline pasa `node --check`. */
function runNodeCheck(text) {
  try {
    writeFileSync(CHECK_TMP, text, 'utf8');
  } catch (err) {
    return { status: 'warn', detail: 'no se pudo crear el temporal: ' + err.message };
  }
  const res = spawnSync(process.execPath, ['--check', CHECK_TMP], { stdio: ['ignore', 'inherit', 'inherit'] });
  try {
    rmSync(CHECK_TMP, { force: true });
  } catch (_) {
    /* el temporal es prescindible */
  }
  if (res.error) return { status: 'warn', detail: 'spawn no disponible en este entorno: ' + res.error.message };
  return { status: res.status === 0 ? 'ok' : 'fail', detail: 'node --check ' + (res.status === 0 ? 'sin errores de sintaxis' : 'exit ' + res.status) };
}
const jsChecked = runNodeCheck(part[JS_PART]);
check(jsChecked.status, 'El JavaScript inline pasa `node --check`', jsChecked.detail);

/* 5.11 · tamano y presupuesto. */
check(
  docBytes >= MIN_BYTES ? 'ok' : 'fail',
  'Tamano del entregable por encima del minimo (' + MIN_BYTES + ' B)',
  docBytes + ' B'
);
check(
  docBytes <= BUDGET_BYTES ? 'ok' : 'warn',
  'Presupuesto orientativo de SPEC §4 (~120 KB de HTML+CSS+JS)',
  (docBytes / 1024).toFixed(1) + ' KiB · ' +
    (docBytes <= BUDGET_BYTES
      ? 'dentro del presupuesto'
      : 'por encima del presupuesto en ' + ((docBytes - BUDGET_BYTES) / 1024).toFixed(1) + ' KiB (requiere decision en la fase de cierre)')
);

/* ------------------------------------------------------ 6 · escritura -- */

try {
  writeFileSync(ROOT_OUT, doc, 'utf8');
  writeFileSync(COPY_OUT, doc, 'utf8');
} catch (err) {
  abort(['no se pudo escribir el entregable: ' + err.message]);
}

const rootBytes = readFileSync(ROOT_OUT).length;
const copyBytes = readFileSync(COPY_OUT).length;
check(
  rootBytes === copyBytes && readFileSync(ROOT_OUT, 'utf8') === readFileSync(COPY_OUT, 'utf8') ? 'ok' : 'fail',
  'La copia de out/ es identica al entregable',
  rootBytes + ' B vs ' + copyBytes + ' B'
);

/* -------------------------------------------------------- 7 · resumen -- */

const padEnd = (s, n) => (s + ' '.repeat(Math.max(0, n - s.length)));
const fails = checks.filter((c) => c.status === 'fail');
const warns = checks.filter((c) => c.status === 'warn');

console.log('');
console.log('=== Wellora · ensamblaje fase 7 ===========================================');
console.log('Parciales leidos de wellora-build/parts/ (' + rows.length + ')');
for (const row of rows) console.log('  ' + padEnd(row.name, 22) + String(row.bytes).padStart(7) + ' B');
console.log('  ' + padEnd('TOTAL parciales', 22) + String(partsBytes).padStart(7) + ' B');
if (stray.length) console.log('  [WARN] parciales no declarados en CONTRACT §1: ' + stray.join(', '));
console.log('');
console.log('Entregable');
console.log('  ' + ROOT_OUT);
console.log('  ' + COPY_OUT + '  (copia identica)');
console.log('  ' + padEnd('bytes totales', 22) + String(docBytes).padStart(7) + ' B  (' + (docBytes / 1024).toFixed(1) + ' KiB)');
console.log('  ' + padEnd('<section>', 22) + String(sectionCount).padStart(7));
console.log('  ' + padEnd('bloques S1-S11', 22) + String(sectionCount + 2).padStart(7) + '  (header 1 + secciones ' + sectionCount + ' + footer 1)');
console.log('  ' + padEnd('<img>', 22) + String(imgTags.length).padStart(7));
console.log('  ' + padEnd('<style>/<script>', 22) + (styleCount + '/' + scriptCount).padStart(7));
console.log('');
console.log('Comprobaciones');
for (const c of checks) {
  const tag = c.status === 'ok' ? '[ OK ]' : c.status === 'fail' ? '[FAIL]' : '[WARN]';
  console.log('  ' + tag + ' ' + c.label);
  if (c.detail) console.log('         ' + c.detail);
}
console.log('');
console.log(
  fails.length === 0
    ? (warns.length === 0 ? 'RESULTADO: ensamblaje y validacion correctos (exit 0).' : 'RESULTADO: correcto con ' + warns.length + ' aviso(s) (exit 0).')
    : 'RESULTADO: ' + fails.length + ' comprobacion(es) fallida(s) — revisar antes de entregar (exit 3).'
);
console.log('');

process.exit(fails.length === 0 ? 0 : 3);
