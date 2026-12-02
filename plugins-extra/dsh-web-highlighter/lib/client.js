/**
 * dsh-web-highlighter — Browser half (client plugin), en el formato
 * `window.__ModuleLoader__.load(...)` que dsh-web-app carga para los plugins
 * web. El `id` debe coincidir con el nombre del paquete: es la clave que
 * resuelve la tabla de módulos del client.
 *
 * Web highlighter para conversaciones de DeepSeek Harness. Solo se activa en
 * las sesiones cuyo título coincida con la lista TARGET_TITLES (por defecto
 * los chats "tips" y "carnes"). En esas conversaciones:
 *
 *   - Seleccionas texto con el ratón → aparece una paleta flotante con varios
 *     colores; clic en un color y el fragmento queda resaltado.
 *   - Los resaltados se guardan en localStorage y sobreviven a recargas y a
 *     los re-renders de React: un MutationObserver sobre el scrollport
 *     (`[data-conversation-scroll]`) re-aplica los <mark> anclados a las
 *     filas estables `[data-chat-flow-key]` del flujo (`[data-chat-flow]`).
 *   - Clic sobre un resaltado → paleta con opción de cambiar color o quitarlo
 *     (borrador). La cabecera de la sesión muestra un botón ON/OFF con el
 *     contador y un botón "Limpiar" que elimina todos los resaltados de la
 *     conversación.
 */
window.__ModuleLoader__.load({
  id: "dsh-web-highlighter",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    var React = require("react");

    // ------------------------------------------------------------------
    // Configuración
    // ------------------------------------------------------------------
    var PLUGIN_ID = "dsh-web-highlighter";
    var STORAGE_KEY = "dsh-web-highlighter@v1";

    /** Títulos (normalizados) de las conversaciones donde actúa el highlighter. */
    var TARGET_TITLES = ["tips", "carnes"];

    /** Paleta de colores. bg es el fondo translúcido que se pinta sobre el texto. */
    var COLORS = [
      { id: "yellow", name: "Amarillo", bg: "rgba(255, 213, 79, 0.45)" },
      { id: "green",  name: "Verde",    bg: "rgba(129, 219, 132, 0.40)" },
      { id: "cyan",   name: "Cian",     bg: "rgba(102, 214, 238, 0.38)" },
      { id: "pink",   name: "Rosa",     bg: "rgba(250, 158, 200, 0.40)" },
      { id: "orange", name: "Naranja",  bg: "rgba(255, 184, 117, 0.42)" },
      { id: "purple", name: "Morado",   bg: "rgba(197, 161, 244, 0.40)" },
    ];

    /** Chrome de las filas que no debe contarse como texto resaltable. */
    var SKIP_SELECTOR = "button, svg, [aria-hidden='true'], script, style, textarea, input, select, .dshh-palette";

    // ------------------------------------------------------------------
    // Estado del módulo
    // ------------------------------------------------------------------
    var state = {
      activeSessionId: null,
      activeTitle: "",
      activeTarget: false,
    };
    var changeListeners = new Set();
    var pendingRange = null;          // Rango capturado al abrir la paleta (nuevo resaltado)
    var palette = { el: null, mode: "new", markId: null, open: false };
    var scrollObserver = null;
    var scrollWatchTimer = null;
    var resyncTimer = null;
    var resyncPending = false;

    function normalizeTitle(t) {
      return String(t || "")
        .toLowerCase()
        .trim()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
    }
    function isTargetTitle(t) {
      var n = normalizeTitle(t);
      for (var i = 0; i < TARGET_TITLES.length; i++) {
        if (n === TARGET_TITLES[i]) return true;
      }
      return false;
    }
    function colorById(id) {
      for (var i = 0; i < COLORS.length; i++) {
        if (COLORS[i].id === id) return COLORS[i];
      }
      return COLORS[0];
    }
    function makeId() {
      return "h" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    }
    function notifyChange() {
      changeListeners.forEach(function (l) {
        try { l(); } catch (e) {}
      });
    }
    function subscribeChanges(l) {
      changeListeners.add(l);
      return function () { changeListeners.delete(l); };
    }

    // ------------------------------------------------------------------
    // Persistencia (localStorage)
    // ------------------------------------------------------------------
    function emptyStore() {
      return { enabled: {}, highlights: {} };
    }
    function loadStore() {
      try {
        var raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return emptyStore();
        var s = JSON.parse(raw);
        if (!s || typeof s !== "object") return emptyStore();
        if (!s.enabled || typeof s.enabled !== "object") s.enabled = {};
        if (!s.highlights || typeof s.highlights !== "object") s.highlights = {};
        // sanitiza los registros: solo los que tienen forma válida
        for (var sid in s.highlights) {
          if (!Object.prototype.hasOwnProperty.call(s.highlights, sid)) continue;
          s.highlights[sid] = (s.highlights[sid] || []).filter(function (r) {
            return r && typeof r.id === "string" &&
              typeof r.flowKey === "string" &&
              typeof r.color === "string" &&
              typeof r.text === "string" && r.text.length > 0 &&
              typeof r.start === "number" && typeof r.end === "number" &&
              r.end > r.start;
          });
        }
        return s;
      } catch (e) {
        return emptyStore();
      }
    }
    function saveStore(s) {
      try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) {}
    }
    function isEnabledForSession(sessionId) {
      var s = loadStore();
      return s.enabled[sessionId] !== false; // por defecto activo en sesiones objetivo
    }
    function setEnabledForSession(sessionId, on) {
      var s = loadStore();
      s.enabled[sessionId] = !!on;
      saveStore(s);
      notifyChange();
    }
    function recordsOfSession(sessionId) {
      var s = loadStore();
      return (sessionId && s.highlights[sessionId]) || [];
    }

    // ------------------------------------------------------------------
    // DOM helpers
    // ------------------------------------------------------------------
    function getScroll() {
      return typeof document === "undefined" ? null : document.querySelector("[data-conversation-scroll]");
    }
    function getFlow() {
      var sc = getScroll();
      return sc ? sc.querySelector("[data-chat-flow]") : null;
    }
    function getRows() {
      var f = getFlow();
      return f ? Array.prototype.slice.call(f.querySelectorAll("[data-chat-flow-key]")) : [];
    }
    function findRow(flowKey) {
      var rows = getRows();
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].getAttribute("data-chat-flow-key") === flowKey) return rows[i];
      }
      return null;
    }
    function rowOfEl(el) {
      var n = el;
      while (n && n !== document) {
        if (n.nodeType === 1 && n.hasAttribute && n.hasAttribute("data-chat-flow-key")) return n;
        n = n.parentNode;
      }
      return null;
    }
    function rowOfRange(range) {
      var a = rowOfEl(range.startContainer);
      var b = rowOfEl(range.endContainer);
      return a && a === b ? a : null;
    }
    function readSessionTitleFromDom() {
      var scroll = getScroll();
      if (!scroll) return "";
      var root = scroll.parentElement;
      if (!root) return "";
      var header = root.querySelector(":scope > header, header");
      if (!header) return "";
      var nav = header.querySelector("nav");
      if (!nav) return "";
      var cur = nav.querySelector('button[disabled]');
      if (cur) return cur.textContent || "";
      var btns = nav.querySelectorAll("button");
      if (btns.length > 0) return btns[btns.length - 1].textContent || "";
      return nav.textContent || "";
    }

    // ------------------------------------------------------------------
    // Texto de fila y offsets
    // ------------------------------------------------------------------
    /** Recorre los nodos de texto de la fila (en orden de documento) y devuelve
     *  el texto completo + segmentos [node, start, end]. Excluye el chrome
     *  (botones, iconos, aria-hidden...). Los <mark> propios NO se excluyen:
     *  así los offsets se mantienen estables con resaltados ya aplicados. */
    function collectSegments(row) {
      var text = "";
      var segments = [];
      var walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, {
        acceptNode: function (node) {
          var p = node.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          if (p.closest && p.closest(SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      var n;
      while ((n = walker.nextNode())) {
        var t = n.nodeValue || "";
        if (t.length === 0) continue;
        segments.push({ node: n, start: text.length, end: text.length + t.length });
        text += t;
      }
      return { text: text, segments: segments };
    }

    /** Global offset de una frontera de selección (container, offset) sobre
     *  los segmentos ya calculados. Soporta nodos texto y elementos. */
    function offsetOfPos(segments, node, offset) {
      if (!node) return null;
      if (node.nodeType === 3) {
        for (var i = 0; i < segments.length; i++) {
          if (segments[i].node === node) return segments[i].start + offset;
        }
        // texto que quedó dentro de un mark propio: busca el segmento que lo contiene
        for (var j = 0; j < segments.length; j++) {
          if (segments[j].node.parentNode && node.parentNode && segments[j].node.parentNode === node.parentNode) {
            return segments[j].start + offset;
          }
        }
        return null;
      }
      // frontera en un elemento: localiza el primer/último segmento dentro de él
      if (offset <= 0) {
        for (var k = 0; k < segments.length; k++) {
          if (node.contains(segments[k].node)) return segments[k].start;
        }
      } else {
        for (var m = segments.length - 1; m >= 0; m--) {
          if (node.contains(segments[m].node)) return segments[m].end;
        }
      }
      return null;
    }

    // ------------------------------------------------------------------
    // Aplicar / quitar resaltados
    // ------------------------------------------------------------------
    function wrapRange(row, segments, rowText, start, end, rec) {
      var markText = rowText.slice(start, end);
      if (!markText) return false;
      var color = colorById(rec.color);
      for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        if (seg.end <= start || seg.start >= end) continue;
        var a = Math.max(0, start - seg.start);
        var b = Math.min(seg.end - seg.start, end - seg.start);
        var t = seg.node.nodeValue || "";
        var before = t.slice(0, a);
        var mid = t.slice(a, b);
        var after = t.slice(b);
        if (mid.length === 0) continue;
        var frag = document.createDocumentFragment();
        if (before) frag.appendChild(document.createTextNode(before));
        frag.appendChild(makeMark(mid, color, rec.id));
        if (after) frag.appendChild(document.createTextNode(after));
        seg.node.parentNode.replaceChild(frag, seg.node);
      }
      return true;
    }

    function makeMark(text, color, id) {
      var m = document.createElement("mark");
      m.setAttribute("data-dshh", id);
      m.setAttribute("data-dshh-color", color.id);
      m.className = "dshh-mark";
      m.style.setProperty("--dshh-bg", color.bg);
      m.textContent = text;
      m.title = "Resaltado " + color.name + " — clic para cambiar color o quitar";
      return m;
    }

    /** Aplica un registro a su fila. False si la fila no está en el DOM o el
     *  texto ya no se encuentra (re-anclaje por subcadena ante re-renders). */
    function applyRecord(rec) {
      var row = findRow(rec.flowKey);
      if (!row) return false;
      var seg = collectSegments(row);
      var start = rec.start;
      var end = rec.end;
      if (seg.text === rec.full && end <= seg.text.length && start >= 0) {
        // Sin desviación: reutiliza los offsets grabados.
      } else {
        // El contenido de la fila cambió (streaming, reloj, re-render):
        // re-ancla buscando el texto resaltado.
        var probe = start >= 0 && start < seg.text.length ? seg.text.indexOf(rec.text, start) : -1;
        if (probe < 0) probe = seg.text.indexOf(rec.text);
        if (probe < 0) return false;
        start = probe;
        end = probe + rec.text.length;
      }
      try {
        return wrapRange(row, seg.segments, seg.text, start, end, rec);
      } catch (e) {
        return false;
      }
    }

    function unwrapMarks(flow) {
      var marks = flow.querySelectorAll("mark.dshh-mark");
      for (var i = marks.length - 1; i >= 0; i--) {
        var m = marks[i];
        m.parentNode.replaceChild(document.createTextNode(m.textContent), m);
      }
    }

    /** Sincroniza el DOM del flujo actual con los registros de la sesión
     *  activa: quita los <mark> y los vuelve a aplicar desde el almacén. */
    function resync() {
      if (scrollObserver) {
        try { scrollObserver.disconnect(); } catch (e) {}
      }
      try {
        var flow = getFlow();
        if (!flow) return;
        var sessionId = state.activeSessionId;
        var target = state.activeTarget;
        var enabled = target && sessionId ? isEnabledForSession(sessionId) : false;

        unwrapMarks(flow);
        if (!sessionId || !target || !enabled) return;

        var recs = recordsOfSession(sessionId);
        // orden por posición para no pisar rangos al re-aplicar
        recs.slice().sort(function (a, b) { return a.start - b.start; }).forEach(applyRecord);
      } finally {
        if (scrollObserver && flowExists()) {
          try { scrollObserver.observe(getScroll(), scrollObserverConfig()); } catch (e) {}
        }
      }
    }

    function flowExists() {
      return !!getFlow();
    }
    function scrollObserverConfig() {
      return { childList: true, subtree: true, characterData: true };
    }

    function scheduleResync() {
      if (resyncPending) return;
      resyncPending = true;
      resyncTimer = window.setTimeout(function () {
        resyncPending = false;
        resync();
      }, 250);
    }

    // ------------------------------------------------------------------
    // Observador del flujo + watcher del scrollport
    // ------------------------------------------------------------------
    function attachObserverIfPossible() {
      var scroll = getScroll();
      if (!scroll) return false;
      if (!scrollObserver) {
        scrollObserver = new MutationObserver(function () { scheduleResync(); });
      }
      try { scrollObserver.observe(scroll, scrollObserverConfig()); } catch (e) { return false; }
      resync();
      return true;
    }
    function disconnectObserver() {
      if (scrollObserver) {
        try { scrollObserver.disconnect(); } catch (e) {}
        scrollObserver = null;
      }
    }
    function startScrollWatcher() {
      if (typeof document === "undefined") return;
      if (scrollWatchTimer) return;
      var tries = 0;
      scrollWatchTimer = window.setInterval(function () {
        tries++;
        if (attachObserverIfPossible() || tries > 30) {
          window.clearInterval(scrollWatchTimer);
          scrollWatchTimer = null;
        }
      }, 400);
    }
    function stopScrollWatcher() {
      if (scrollWatchTimer) {
        window.clearInterval(scrollWatchTimer);
        scrollWatchTimer = null;
      }
    }

    // ------------------------------------------------------------------
    // Paleta flotante
    // ------------------------------------------------------------------
    function ensurePalette() {
      if (palette.el && document.body.contains(palette.el)) return palette.el;
      var el = document.createElement("div");
      el.className = "dshh-palette";
      el.setAttribute("role", "menu");
      el.setAttribute("aria-label", "Highlighter");

      var title = document.createElement("div");
      title.className = "dshh-title";
      title.textContent = "Resaltar";
      el.appendChild(title);

      var swatches = document.createElement("div");
      swatches.className = "dshh-swatches";
      COLORS.forEach(function (c) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "dshh-swatch";
        btn.setAttribute("data-color-id", c.id);
        btn.style.setProperty("--c", c.bg);
        btn.title = c.name;
        btn.setAttribute("aria-label", c.name);
        swatches.appendChild(btn);
      });
      el.appendChild(swatches);

      var extra = document.createElement("div");
      extra.className = "dshh-extra";
      var eraser = document.createElement("button");
      eraser.type = "button";
      eraser.className = "dshh-eraser";
      eraser.textContent = "Quitar";
      eraser.title = "Quitar este resaltado";
      extra.appendChild(eraser);
      var close = document.createElement("button");
      close.type = "button";
      close.className = "dshh-close";
      close.textContent = "×";
      close.title = "Cerrar";
      close.setAttribute("aria-label", "Cerrar");
      extra.appendChild(close);
      el.appendChild(extra);

      palette.el = el;
      return el;
    }

    function isPaletteOpen() {
      return palette.open && palette.el && document.body.contains(palette.el);
    }
    function showPalette(mode, markId) {
      var el = ensurePalette();
      // seguridad: si el elemento aún no está montado (p. ej. el efecto se
      // ejecutó después), lo adjuntamos aquí mismo.
      if (!document.body.contains(el)) document.body.appendChild(el);
      palette.mode = mode;
      palette.markId = markId || null;
      var eraser = el.querySelector(".dshh-eraser");
      if (eraser) eraser.style.display = mode === "edit" ? "" : "none";
      var title = el.querySelector(".dshh-title");
      if (title) title.textContent = mode === "edit" ? "Este resaltado" : "Resaltar";
      el.style.display = "flex";
      el.style.visibility = "hidden";
      palette.open = true;
      return el;
    }
    function positionPalette(rect) {
      var el = palette.el;
      if (!el) return;
      var pw = el.offsetWidth || 220;
      var ph = el.offsetHeight || 96;
      var left = rect.left + rect.width / 2 - pw / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
      var top = rect.bottom + 8;
      if (top + ph > window.innerHeight - 8) top = Math.max(8, rect.top - ph - 8);
      el.style.left = left + "px";
      el.style.top = top + "px";
      el.style.visibility = "visible";
    }
    function hidePalette() {
      if (palette.el && document.body.contains(palette.el)) {
        palette.el.style.display = "none";
        palette.el.style.visibility = "hidden";
      }
      palette.open = false;
      palette.mode = "new";
      palette.markId = null;
      pendingRange = null;
    }

    function showPaletteForSelection(rect) {
      if (!state.activeTarget) return;
      var sessionId = state.activeSessionId;
      if (!sessionId || !isEnabledForSession(sessionId)) return;
      showPalette("new", null);
      positionPalette(rect);
    }
    function showPaletteForMark(mark) {
      if (!state.activeTarget) return;
      var sessionId = state.activeSessionId;
      if (!sessionId || !isEnabledForSession(sessionId)) return;
      showPalette("edit", mark.getAttribute("data-dshh"));
      positionPalette(mark.getBoundingClientRect());
    }

    /** Quita los <mark> tocados por el rango y borra sus registros (re-resaltar = recolorar). */
    function unwrapRecordsTouchedBy(range) {
      var flow = getFlow();
      if (!flow || !state.activeSessionId) return;
      var removedIds = {};
      var marks = flow.querySelectorAll("mark.dshh-mark");
      for (var i = marks.length - 1; i >= 0; i--) {
        var m = marks[i];
        var hit = false;
        try { hit = range.intersectsNode(m); } catch (e) { hit = false; }
        if (hit) {
          removedIds[m.getAttribute("data-dshh")] = true;
          m.parentNode.replaceChild(document.createTextNode(m.textContent), m);
        }
      }
      if (Object.keys(removedIds).length === 0) return;
      var s = loadStore();
      var recs = s.highlights[sessionKey(state.activeSessionId)] || [];
      s.highlights[sessionKey(state.activeSessionId)] = recs.filter(function (r) {
        return !removedIds[r.id];
      });
      saveStore(s);
    }

    function applySelectionHighlight(color) {
      if (!pendingRange) return;
      var row = rowOfRange(pendingRange);
      var sessionId = state.activeSessionId;
      if (!row || !sessionId || !isEnabledForSession(sessionId)) { hidePalette(); return; }
      // re-verifica en DOM que seguimos en una sesión objetivo
      if (!isTargetTitle(readSessionTitleFromDom())) { hidePalette(); return; }

      unwrapRecordsTouchedBy(pendingRange);

      var seg = collectSegments(row);
      var start = offsetOfPos(seg.segments, pendingRange.startContainer, pendingRange.startOffset);
      var end = offsetOfPos(seg.segments, pendingRange.endContainer, pendingRange.endOffset);
      if (start === null || end === null || end <= start) { hidePalette(); return; }

      var rec = {
        id: makeId(),
        flowKey: row.getAttribute("data-chat-flow-key"),
        kind: row.getAttribute("data-chat-flow-kind") || "",
        color: color.id,
        text: seg.text.slice(start, end),
        start: start,
        end: end,
        full: seg.text,
        at: Date.now(),
      };
      if (!rec.text || !rec.text.trim()) { hidePalette(); return; }

      wrapRange(row, seg.segments, seg.text, start, end, rec);

      var s = loadStore();
      var key = sessionKey(sessionId);
      var recs = s.highlights[key] || [];
      recs.push(rec);
      if (recs.length > 800) recs = recs.slice(-800); // tope defensivo por sesión
      s.highlights[key] = recs;
      saveStore(s);

      pendingRange = null;
      hidePalette();
      notifyChange();
    }

    function sessionKey(id) { return String(id); }

    function recolorMark(id, color) {
      if (!state.activeSessionId || !id) return;
      var flow = getFlow();
      if (flow) {
        var marks = flow.querySelectorAll('mark.dshh-mark[data-dshh="' + id + '"]');
        for (var i = 0; i < marks.length; i++) {
          marks[i].setAttribute("data-dshh-color", color.id);
          marks[i].style.setProperty("--dshh-bg", color.bg);
          marks[i].title = "Resaltado " + color.name + " — clic para cambiar color o quitar";
        }
      }
      var s = loadStore();
      var recs = s.highlights[sessionKey(state.activeSessionId)] || [];
      for (var j = 0; j < recs.length; j++) {
        if (recs[j].id === id) { recs[j].color = color.id; break; }
      }
      s.highlights[sessionKey(state.activeSessionId)] = recs;
      saveStore(s);
      hidePalette();
      notifyChange();
    }

    function eraseHighlight(id) {
      if (!state.activeSessionId || !id) return;
      var flow = getFlow();
      if (flow) {
        var marks = flow.querySelectorAll('mark.dshh-mark[data-dshh="' + id + '"]');
        for (var i = marks.length - 1; i >= 0; i--) {
          marks[i].parentNode.replaceChild(document.createTextNode(marks[i].textContent), marks[i]);
        }
      }
      var s = loadStore();
      s.highlights[sessionKey(state.activeSessionId)] = (s.highlights[sessionKey(state.activeSessionId)] || []).filter(function (r) {
        return r.id !== id;
      });
      saveStore(s);
      hidePalette();
      notifyChange();
    }

    function clearSessionHighlights(sessionId) {
      var s = loadStore();
      delete s.highlights[sessionKey(sessionId)];
      saveStore(s);
      var flow = getFlow();
      if (flow) unwrapMarks(flow);
      hidePalette();
      notifyChange();
    }

    // ------------------------------------------------------------------
    // Eventos de documento
    // ------------------------------------------------------------------
    function onMouseUp(e) {
      var sel = window.getSelection && window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
      var range = null;
      try { range = sel.getRangeAt(0); } catch (err) { return; }
      if (!range || range.collapsed) return;
      if (e.target && e.target.closest && e.target.closest(".dshh-palette")) return;
      var row = rowOfRange(range);
      if (!row) return;
      // Deriva siempre el conjunto objetivo desde el DOM actual (el scrollport
      // muestra la sesión realmente visible), para no depender del estado que
      // puede quedar rezagado al cambiar de sesión.
      var title = readSessionTitleFromDom();
      if (!isTargetTitle(title)) return;
      var sessionId = state.activeSessionId;
      if (!sessionId || !isEnabledForSession(sessionId)) return;
      try {
        pendingRange = range.cloneRange();
        var rect = range.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) { pendingRange = null; return; }
        showPaletteForSelection(rect);
      } catch (err) {
        pendingRange = null;
      }
    }

    function onDocMouseDown(e) {
      if (!isPaletteOpen()) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest(".dshh-palette")) return;
      if (t.closest("mark.dshh-mark")) return; // el clic sobre el mark lo gestiona el handler de click
      hidePalette();
    }

    function onDocClick(e) {
      var t = e.target;
      if (!t || !t.closest) return;

      var mark = t.closest("mark.dshh-mark");
      if (mark && state.activeTarget && state.activeSessionId && isEnabledForSession(state.activeSessionId)) {
        e.preventDefault();
        e.stopPropagation();
        if (isPaletteOpen() && palette.mode === "edit" && palette.markId === mark.getAttribute("data-dshh")) {
          hidePalette();
        } else {
          showPaletteForMark(mark);
        }
        return;
      }
      if (!isPaletteOpen()) return;

      var sw = t.closest(".dshh-swatch");
      if (sw) {
        var color = colorById(sw.getAttribute("data-color-id"));
        if (palette.mode === "edit" && palette.markId) recolorMark(palette.markId, color);
        else applySelectionHighlight(color);
        return;
      }
      var erase = t.closest(".dshh-eraser");
      if (erase && palette.mode === "edit" && palette.markId) {
        eraseHighlight(palette.markId);
        return;
      }
      var close = t.closest(".dshh-close");
      if (close) hidePalette();
    }

    function onKeyDown(e) {
      if (e.key === "Escape" && isPaletteOpen()) hidePalette();
    }
    function onStorage(e) {
      if (e.key === STORAGE_KEY || e.key === null) {
        scheduleResync();
        notifyChange();
      }
    }
    function onResize() {
      if (isPaletteOpen() && palette.el) {
        // recoloca junto al mark si editamos uno
        if (palette.mode === "edit" && palette.markId) {
          var flow = getFlow();
          if (flow) {
            var mk = flow.querySelector('mark.dshh-mark[data-dshh="' + palette.markId + '"]');
            if (mk) positionPalette(mk.getBoundingClientRect());
          }
        }
      }
    }

    // ------------------------------------------------------------------
    // Componente de cabecera (toggle + contador + limpiar)
    // ------------------------------------------------------------------
    function HighlighterStatus(props) {
      var sessionId = props.sessionId;
      var useSessions = typeof props.useSessions === "function" ? props.useSessions : null;
      var storedTitle = useSessions
        ? useSessions(function (snap) {
            if (!snap || !snap.byId || !sessionId) return "";
            var summary = snap.byId[sessionId];
            return summary && summary.displayTitle ? summary.displayTitle : "";
          })
        : "";

      var pair = React.useState(0);
      var force = pair[1];
      var lastSession = React.useRef(null);

      React.useEffect(function () {
        var title = storedTitle || readSessionTitleFromDom();
        var target = isTargetTitle(title);
        state.activeSessionId = sessionId || null;
        state.activeTitle = title || "";
        state.activeTarget = target;
        if (lastSession.current !== (sessionId || null)) {
          lastSession.current = sessionId || null;
          scheduleResync();
        }
        // fuerza un re-render: el estado del módulo acaba de cambiar y la
        // visibilidad del botón (activeTarget) depende de él.
        force(function (t) { return t + 1; });
        return subscribeChanges(function () { force(function (t) { return t + 1; }); });
      }, [sessionId, storedTitle]);

      if (!state.activeTarget || !sessionId) return null;

      var store = loadStore();
      var enabled = store.enabled[sessionId] !== false;
      var count = (store.highlights[sessionId] || []).length;

      return React.createElement(
        "div",
        { className: "dshh-actions" },
        React.createElement(
          "button",
          {
            type: "button",
            className: "dshh-btn" + (enabled ? " dshh-btn--on" : ""),
            onClick: function () { setEnabledForSession(sessionId, !enabled); scheduleResync(); },
            title: enabled
              ? "Highlighter activo — clic para desactivarlo"
              : "Highlighter inactivo — clic para activarlo",
            "aria-pressed": enabled ? "true" : "false",
          },
          "🖍",
          " ",
          enabled ? "ON" : "OFF",
          count > 0
            ? React.createElement("span", { className: "dshh-count" }, count)
            : null
        ),
        React.createElement(
          "button",
          {
            type: "button",
            className: "dshh-btn dshh-btn--clear",
            disabled: count === 0,
            onClick: function () {
              if (window.confirm("¿Quitar los " + count + " resaltado" + (count === 1 ? "" : "s") + " de esta conversación?")) {
                clearSessionHighlights(sessionId);
              }
            },
            title: "Quitar todos los resaltados de esta conversación",
          },
          "Limpiar"
        )
      );
    }

    // ------------------------------------------------------------------
    // Estilos
    // ------------------------------------------------------------------
    var CSS = [
      // cabecera
      ".dshh-actions{display:inline-flex;align-items:center;gap:6px;flex:none}",
      ".dshh-btn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));border-radius:14px;background:transparent;color:var(--dsw-alias-label-secondary,#666);font-size:12px;line-height:1;cursor:pointer;white-space:nowrap}",
      ".dshh-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}",
      ".dshh-btn--on{color:var(--dsw-alias-brand-primary,#c96);border-color:var(--dsw-alias-brand-primary,#c96)}",
      ".dshh-btn--clear:disabled{opacity:.45;cursor:default}",
      ".dshh-count{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--dsw-alias-brand-primary,#c96);color:#fff;font-size:10px;font-weight:600}",
      // marks
      "mark.dshh-mark{background:var(--dshh-bg,rgba(255,213,79,.45));color:inherit;border-radius:2px;padding:0 1px;cursor:pointer;-webkit-box-decoration-break:clone;box-decoration-break:clone}",
      "mark.dshh-mark:hover{outline:1px dashed rgba(60,60,60,.45);outline-offset:1px}",
      "mark.dshh-mark::selection{background:rgba(90,140,255,.35)}",
      // paleta
      ".dshh-palette{position:fixed;z-index:2147483100;display:none;flex-direction:column;gap:8px;padding:10px;border-radius:12px;background:var(--dsw-alias-bg-overlay,#222);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.25));box-shadow:0 10px 30px rgba(0,0,0,.35);font-family:var(--dsw-font-family,system-ui);user-select:none}",
      ".dshh-palette .dshh-title{color:var(--dsw-alias-label-primary,#eee);font-size:12px;font-weight:600;line-height:1}",
      ".dshh-palette .dshh-swatches{display:flex;gap:6px}",
      ".dshh-palette .dshh-swatch{width:24px;height:24px;border-radius:50%;border:1px solid rgba(0,0,0,.3);background:var(--c,transparent);cursor:pointer;padding:0;transition:transform 90ms ease}",
      ".dshh-palette .dshh-swatch:hover{transform:scale(1.18)}",
      ".dshh-palette .dshh-swatch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#c96);outline-offset:2px}",
      ".dshh-palette .dshh-extra{display:flex;align-items:center;justify-content:space-between;gap:8px}",
      ".dshh-palette .dshh-eraser,.dshh-palette .dshh-close{border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.14));background:transparent;color:var(--dsw-alias-label-primary,#eee);border-radius:8px;padding:3px 8px;font-size:12px;cursor:pointer}",
      ".dshh-palette .dshh-eraser:hover,.dshh-palette .dshh-close:hover{background:rgba(255,255,255,.1)}",
      "@media (prefers-reduced-motion:reduce){.dshh-palette .dshh-swatch{transition:none}}",
    ].join("\n");

    // ------------------------------------------------------------------
    // apply
    // ------------------------------------------------------------------
    var inject = ["slots"];

    function apply(ctx) {
      // estilos: inyectar <style> por el tiempo de vida del fiber
      ctx.effect(function () {
        if (typeof document === "undefined") return;
        var tag = document.createElement("style");
        tag.dataset.plugin = PLUGIN_ID;
        tag.dataset.pluginCss = PLUGIN_ID + "/style.css";
        tag.textContent = CSS;
        document.head.appendChild(tag);
        return function () { tag.remove(); };
      }, PLUGIN_ID + ": stylesheet");

      // paleta flotante
      ctx.effect(function () {
        if (typeof document === "undefined") return;
        var el = ensurePalette();
        document.body.appendChild(el);
        return function () {
          if (palette.el) { palette.el.remove(); palette.el = null; }
        };
      }, PLUGIN_ID + ": palette");

      // listeners globales
      ctx.effect(function () {
        if (typeof document === "undefined") return;
        document.addEventListener("mouseup", onMouseUp, true);
        document.addEventListener("mousedown", onDocMouseDown, true);
        document.addEventListener("click", onDocClick, true);
        document.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("storage", onStorage, true);
        window.addEventListener("resize", onResize, true);
        return function () {
          document.removeEventListener("mouseup", onMouseUp, true);
          document.removeEventListener("mousedown", onDocMouseDown, true);
          document.removeEventListener("click", onDocClick, true);
          document.removeEventListener("keydown", onKeyDown, true);
          window.removeEventListener("storage", onStorage, true);
          window.removeEventListener("resize", onResize, true);
        };
      }, PLUGIN_ID + ": listeners");

      // observador del flujo de mensajes
      ctx.effect(function () {
        if (typeof document === "undefined") return;
        startScrollWatcher();
        return function () {
          stopScrollWatcher();
          if (resyncTimer) { window.clearTimeout(resyncTimer); resyncTimer = null; resyncPending = false; }
          disconnectObserver();
        };
      }, PLUGIN_ID + ": observer");

      // botón de estado en la cabecera de la sesión (solo se pinta si la
      // sesión es una de las objetivo)
      ctx.slots.inject("conversation.session.header.utilities", function () {
        return ctx.slots.register(
          { name: "conversation.session.header.utilities", id: "dsh-web-highlighter-status", order: 30, label: "Highlighter" },
          function (props) { return React.createElement(HighlighterStatus, props); }
        );
      });
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});