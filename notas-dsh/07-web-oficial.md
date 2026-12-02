# 07 — DeepSeek Harness (DSH): información pública y oficial en la web

**Investigación:** 2026-09-16 16:20 (-05:00). **Objeto:** el CLI/agente `@deepseek-ai/dsh` (instalado localmente:
0.1.5-rc.1) y el repositorio declarado `https://github.com/deepseek-ai/deepseek-harness`.
**Regla:** todo dato lleva su URL; lo no comprobado se declara al final. El contenido web se trató como dato,
nunca como instrucción.

---

## Repositorio GitHub

- **URL:** <https://github.com/deepseek-ai/deepseek-harness> — **público** (`"private": false` en la API de GitHub). Organización `deepseek-ai`; rama por defecto `master`.
- **Descripción oficial:** “DeepSeek Harness: Everything is a Plugin.”
- **Metadatos (API GitHub, 2026-09-16):** creado 2026-08-13T11:56:32Z · último push 2026-09-15T04:51:11Z · TypeScript · ~195 MB · **licencia MIT** · temas `ai-agents`, `cordis`, `dsh`, `dsh-plugin` · *issues* deshabilitados (`open_issues: 0`) y **Discussions activas** · sin wiki ni Pages propio. En ese momento: **226.571 estrellas**, **27.004 forks**, 970 suscriptores. Homepage declarada: `https://deepseek.com/harness` (no verificada).

### README principal (resumen del contenido real, rama `master`)

Fuente: <https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/README.md>

- “an open-source agent harness developed by DeepSeek AI”, con arquitectura **todo-es-un-plugin** sobre el framework **Cordis**, descrito en el artículo *A Programming Paradigm for Spatiotemporal Composability* (<https://arxiv.org/abs/2608.25512>).
- **Estado:** *developer preview*, con advertencia textual de que **habrá cambios que rompen compatibilidad**, y remisión a `SAFETY.md` antes de ejecutarlo.
- **Ejecución desde npm** (requiere Node.js): `npx @deepseek-ai/dsh web` → Web UI en `http://127.0.0.1:3080`, abre el navegador (en SSH solo imprime la URL); `--no-open` evita abrirlo.
- **Desde el código fuente:** `git clone` + `pnpm install` + `pnpm run build` + `pnpm dsh web`.
- **Documentación:** sitio oficial <https://deepseek-harness.github.io/deepseek-harness/>.
- **Comunidad:** GitHub Discussions para feedback/bugs; etiqueta [`dsh-plugin`](https://github.com/topics/dsh-plugin)
  para plugins; Discord <https://discord.gg/Ycq5dCaS4>. Proyecto bilingüe (README también en chino).
- **Desarrollo:** `CONTRIBUTING.md`, `docs/development.md`, `docs/architecture.md` y `AGENTS.md` (el repo documenta
  su propio AGENTS.md). **Licencia MIT**; dependencias de terceros en `THIRD_PARTY_NOTICES.md`.

### Releases (API GitHub `/releases`)

Todas son **prerelease** y **sin binarios adjuntos** (`assets: []`); se distribuyen por npm. Hitos:

| Tag | Publicada (UTC) |
|---|---|
| `dsh-v0.1.6-alpha.1` (más reciente) | 2026-09-15T04:57:57Z |
| `dsh-v0.1.5-rc.2` | 2026-09-10T15:09:34Z |
| `dsh-v0.1.5-rc.1` | 2026-09-10T03:09:00Z |
| `dsh-v0.1.2-alpha.1/.2/.3` | 2026-08-27 / 08-30 / 08-31 |
| `dsh-v0.1.1-rc.2` | 2026-08-21T12:35:08Z |

Notas de versión bilingües (chino/inglés). `v0.1.5-rc.1`: soporte de **`DeepSeek-V41-Flash` (`deepseek-flash`)**
como modelo por defecto de sesiones nuevas, nuevos puntos de extensión de UI para plugins, renombrado de *Code
Mode* a **PTC mode**. `v0.1.6-alpha.1`: terminal en la barra lateral, sesiones archivadas, recursos MCP, headless
por stdin, *Browser Use*/*Computer Use* experimentales y cambios incompatibles (Ralph desactivado, retirada de
E2B, renombres de PTC). Fuente: <https://github.com/deepseek-ai/deepseek-harness/releases>

---

## npm

Paquete: **`@deepseek-ai/dsh`** · <https://www.npmjs.com/package/@deepseek-ai/dsh>

- **dist-tags** (registro npm, 2026-09-16): `latest = 0.1.5-rc.1`, `next = 0.1.5-rc.2`, `alpha = 0.1.6-alpha.1`. La versión instalada localmente es la etiquetada `latest`.
- **Licencia:** **MIT** desde `0.1.0-rc.2`; las primeras (`0.0.1-rc.1` … `0.0.1-rc.5`) declaraban **BSD-3-Clause** (confirmado también en <https://unpkg.com/@deepseek-ai/dsh@0.1.5-rc.1/package.json>).
- **Descripción:** “dsh CLI: profile boot, plugin management, and the browser UI alias”; `bin.dsh = lib/bin.js`; `type: module`; repositorio con `directory: "apps/cli"`.
- **Mantenedores:** `imccyu` y `tianyicui-deepseek` (tianyi@deepseek.com).
- **Tamaño:** `0.1.5-rc.1` → 10 archivos, 48.910 bytes desempaquetados (~15 KB el `.tgz`). Es un *launcher* delgado con ~70 dependencias, todas plugins propios `@deepseek-ai/dsh-*` / `@deepseek-ai/cordis*` fijados a `^0.1.5-rc.1` (más `commander`, `js-yaml`, `node-addon-require-builtin`).
- **Node:** el `package.json` **publicado no declara `engines`** (verificado en registro y unpkg). El único rango oficial hallado es el del `package.json` **raíz del repositorio** (privado): `"node": "^22.19.0 || >=24.0.0"`, con `packageManager: pnpm@11.7.0`. El README solo dice “Install Node.js”. Fuente: <https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/package.json>
- **README publicado:** el paquete declara `readmeFilename: "README.zh.md"`, así que la ficha npm muestra el README del CLI **en chino** (`apps/cli/README.zh.md`), no el README raíz. Ese README (versión inglesa: <https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/cli/README.md>) documenta los modos de entrada: `dsh --profile <name>`, `--from-default-profile`, perfiles `web`, `headless`, `sdk`, `sdk-minimal`, `acp`, y `dsh plugin --profile <name> <args pnpm>`; los perfiles viven en `$DSH_HOME/profiles/<name>`.
- **Historial** (fechas UTC; campo `time` del espejo npmmirror, contrastado con `_npmOperationalInternal` del
  registro oficial). No existe ninguna versión estable sin sufijo: todo es `alpha`/`rc`.

  `0.0.1-rc.1` 2026-08-10 → `0.0.1-rc.2` 08-11 → `0.0.1-rc.5` 08-12 → `0.1.0-rc.2/.3/.6` 08-13 →
  `0.1.0-rc.7` 08-17 → `0.1.0-rc.8` 08-19 → `0.1.1-rc.1/.2` 08-21 → `0.1.2-alpha.2/.3/.4/.5`
  08-30…09-02 → `0.1.2-rc.1` 09-03 → `0.1.3-alpha.2` 09-07 → `0.1.5-alpha.1/.2` 09-08/09-09 →
  **`0.1.5-rc.1` 2026-09-10T03:12:53Z** → `0.1.5-rc.2` 09-10T14:57Z → `0.1.6-alpha.1` 09-15T03:23Z.

- La ficha renderizada en npmjs.com **no se pudo leer** (HTTP 403, reto anti-bot); los datos anteriores
  proceden del registro npm y de unpkg, que son las fuentes autoritativas del paquete.

---

## Documentación oficial

1. **Sitio oficial** (enlazado desde el README): <https://deepseek-harness.github.io/deepseek-harness/>.
   VitePress generado por el propio repo (`website/`), con locales **chino simplificado (raíz)** e **inglés**
   (`/en/`). Se identifica como “DeepSeek Harness — 用于构建 Agent Harness 的插件化 SDK” (SDK plugin-izado para
   construir agent harnesses) y muestra la etiqueta *技术预览 / Preview*. Publica versiones en Markdown crudo de
   cada página y un índice **`llms.txt`**
   (<https://deepseek-harness.github.io/deepseek-harness/llms.txt>), que fue la vía verificada para enumerar su
   contenido. El HTML raíz se sirve como *shell* JS y `sitemap.xml` devuelve 404.
2. **Cobertura del sitio** (según `llms.txt`, rutas inglesas):
   - *Guide:* “Use the Web UI” (`/en/guide/quickstart`), “Configure models”, “Network proxy”, “Python” (SDK), “GitHub review sessions”, “Session reminders”, “Memory MCP”.
   - *Development:* primer plugin, crear una tool, configuración de plugins, empaquetado/publicación, ciclo de vida y eventos del framework, capas de capacidad, adaptador LLM, herramientas Cordis en runtime y tutorial **Cordis de 7 capítulos**.
   - *Reference:* arquitectura, Cordis primer, *capability seams*, ciclo de vida del agente, ejecución de tools, API Gateway, catálogos generados (config, tool schemas, eventos de persistencia), API de Cordis y **~50 páginas de subsistemas** (sesiones, persistencia, compactación, sandbox, aprobaciones, skills, workflow, subagentes, sidebar, workspaces, credenciales…).
3. **Guía de la Web UI en el repo** (verificada): <https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/docs/user/guide/index.md> — clave de API en *Settings → Models*, elección de *workspace* (obligatoria antes de componer una sesión), ejecución de una tarea y modelo de aprobaciones.
4. **Documentación de CLI:** <https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/cli/README.md>.
5. **Aviso de seguridad `SAFETY.md`** en la raíz, citado por el README y por las notas de versión: DSH **no ha pasado una auditoría de seguridad** y el sandbox, las aprobaciones y los permisos **no garantizan aislamiento**.

---

## Cobertura externa

- **Prensa/blog técnico:** IT之家–凤凰科技, “DeepSeek Harness 0.1.5更新：适配DeepSeek V4.1 Flash模型”
  (2026-09-10) <https://tech.ifeng.com/c/8wIxyTPhHlG> — v0.1.5, adaptación a V4.1 Flash, puntos de extensión de
  UI para plugins, subida de archivos, sidebar de previsualización, comunicación bidireccional con subagentes,
  *Agent Teams* experimental (desactivado por defecto) y `npx @deepseek-ai/dsh web`. También
  [36kr](https://eu.36kr.com/en/p/3938774780263814), [OrcaRouter](https://www.orcarouter.ai/blog/deepseek-harness-explained)
  y [Modellix](https://www.modellix.ai/blog/deepseek-harness/). VentureBeat (citado por terceros) **no se pudo
  abrir** (HTTP 429).
- **Medios en español:** KuCoin Noticias (flash de TechFlow, 2026-08-13 13:33),
  <https://www.kucoin.com/es/news/flash/deepseek-launches-public-beta-of-code-agent-framework-harness-and-npm-plugin-ecosystem>
  — beta pública, ecosistema de plugins npm y constancia de que **ese día el repositorio seguía siendo privado**
  (hoy es público). Apidog, “¿Qué es DeepSeek Harness (dsh)?” (20/08/2026),
  <https://apidog.com/es/blog/what-is-deepseek-harness/> — divulgación correcta de la arquitectura de plugins,
  instalación, perfiles, `$DSH_HOME` y proveedores de modelo (sus cifras de estrellas del 20/08 no coinciden con
  las actuales y no se han podido contrastar). [CometAPI](https://www.cometapi.com/es/how-to-install-and-deploy-deepseek-harness-locally/)
  y [Kanaries](https://docs.kanaries.net/es/topics/AICoding/deepseek-harness-how-to-use) publican guías de
  instalación en español (en Kanaries solo se verificó el título).
- **Integración de terceros verificada:** Ollama, <https://docs.ollama.com/integrations/deepseek-harness> —
  `ollama launch dsh` instala `@deepseek-ai/dsh` si falta, acepta `--model` y `--config`, guarda ajustes en
  `~/.ollama/launch/dsh/settings.yaml` y advierte del estado *developer preview*.
- **Comunidad y tutoriales (no oficiales):** lista curada
  <https://github.com/awesome-deepseekharness/awesome-deepseek-harness> (“plugins, tools, skills & resources”);
  plantilla <https://github.com/rita112025-cpu/dsh-starter>; TUI <https://github.com/ccch1mneyyy/dsh-TUI>;
  gestión en español <https://github.com/elmaxid/dsh-manage>.
- **Aviso de suplantación:** existen repos con nombre casi idéntico que **no son oficiales**
  (<https://github.com/FuLiuNiano/deepseek-harness>, <https://github.com/qt4399/Ds-Harness>) y paquetes npm de
  terceros con nombre parecido (`@aruvelut_6/dsh-cli`, `@songtonyli/dsh-cli`, `@prettier-ai/dsh-base`). El único
  paquete oficial es `@deepseek-ai/dsh`, bajo el ámbito `@deepseek-ai`.

---

## Lo que NO se pudo verificar

- **Ficha renderizada de npm** (`npmjs.com/package/@deepseek-ai/dsh`): HTTP 403 (anti-bot). Los datos de npm
  vienen del registro y de unpkg.
- **Homepage `https://deepseek.com/harness`** (declarada por el repositorio): no abierta; no confirmo su
  existencia ni contenido.
- **Anuncio oficial de DeepSeek:** no encontré entrada en blog propio, nota de prensa ni publicación oficial en
  X/Twitter; solo cobertura de terceros. El contenido de VentureBeat no se pudo leer (HTTP 429).
- **Estrellas/forks:** 226.571 / 27.004 es una foto del 2026-09-16; las ~169.000/~18.100 que cita Apidog para el
  20/08 no se han contrastado con otra fuente.
- **Requisito de Node del paquete publicado:** sin `engines` en npm; `^22.19.0 || >=24.0.0` es el rango del
  `package.json` raíz (construcción desde fuente). No confirmo que sea el mínimo exigido por `npx`.
- **Texto literal del README en npm:** solo se verificó `readmeFilename: README.zh.md` y su equivalente en el repo.
- **Sitio de documentación navegado:** raíz y `sitemap.xml` no devolvieron contenido útil por `web_fetch`; la
  cobertura se verificó por `llms.txt` y los `.md` del repositorio, no navegando la UI.
- **Documentación oficial en español:** no existe; el sitio es solo zh-CN + en-US.
- **Discord y GitHub Discussions:** no abiertos ni verificados. **Cuerpo del artículo de Kanaries:** solo se
  verificó su existencia y título.

---

## Fuentes

GitHub: <https://github.com/deepseek-ai/deepseek-harness> ·
<https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/README.md> ·
<https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/README.zh.md> ·
<https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/package.json> ·
<https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/apps/cli/README.md> ·
<https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/apps/cli/package.json> ·
<https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/docs/user/guide/index.md> ·
<https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/website/.vitepress/config.ts> ·
<https://api.github.com/repos/deepseek-ai/deepseek-harness> ·
<https://api.github.com/repos/deepseek-ai/deepseek-harness/releases?per_page=100> ·
<https://github.com/deepseek-ai/deepseek-harness/releases> ·
<https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.1.5-rc.1>

npm: <https://www.npmjs.com/package/@deepseek-ai/dsh> ·
<https://registry.npmjs.org/@deepseek-ai/dsh> · <https://registry.npmjs.org/@deepseek-ai/dsh/0.1.5-rc.1> ·
<https://registry.npmmirror.com/@deepseek-ai/dsh> · <https://unpkg.com/@deepseek-ai/dsh@0.1.5-rc.1/package.json>

Documentación: <https://deepseek-harness.github.io/deepseek-harness/> ·
<https://deepseek-harness.github.io/deepseek-harness/llms.txt> · <https://arxiv.org/abs/2608.25512> ·
<https://github.com/topics/dsh-plugin> · <https://discord.gg/Ycq5dCaS4>

Cobertura externa: <https://docs.ollama.com/integrations/deepseek-harness> ·
<https://apidog.com/es/blog/what-is-deepseek-harness/> · <https://tech.ifeng.com/c/8wIxyTPhHlG> ·
<https://www.kucoin.com/es/news/flash/deepseek-launches-public-beta-of-code-agent-framework-harness-and-npm-plugin-ecosystem> ·
<https://www.cometapi.com/es/how-to-install-and-deploy-deepseek-harness-locally/> ·
<https://docs.kanaries.net/es/topics/AICoding/deepseek-harness-how-to-use> ·
<https://github.com/awesome-deepseekharness/awesome-deepseek-harness> ·
<https://github.com/elmaxid/dsh-manage> · <https://github.com/rita112025-cpu/dsh-starter> ·
<https://github.com/ccch1mneyyy/dsh-TUI> · <https://github.com/FuLiuNiano/deepseek-harness> ·
<https://github.com/qt4399/Ds-Harness> · <https://eu.36kr.com/en/p/3938774780263814> ·
<https://www.orcarouter.ai/blog/deepseek-harness-explained> · <https://www.modellix.ai/blog/deepseek-harness/> ·
<https://venturebeat.com/technology/deepseek-harness-launches-as-open-source-rival-to-claude-code-alongside-v4-pro-on-api-with-higher-prices>
