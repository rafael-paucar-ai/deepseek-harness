/**
 * dsh-notify-center — mitad navegador (GUI web de DeepSeek Harness).
 *
 * Este bundle es el artefacto que espera `window.__ModuleLoader__`: una factory
 * en forma CJS cuyo `id` DEBE coincidir con el nombre del paquete, porque es la
 * clave con la que la tabla de módulos del cliente resuelve el bundle servido en
 * `/plugins/dsh-notify-center/client.js`.
 *
 * Qué añade a la interfaz (y por qué en esos huecos):
 *
 * 1. **Campana en `sidebar.footer.action`** (list, scope root). El pie del
 *    sidebar existe en TODAS las pantallas —incluida la de "sesión nueva"—, así
 *    que el contador de pendientes está siempre a la vista, sin importar en qué
 *    sesión estés.
 *
 * 2. **Panel y avisos flotantes en `shell.overlay`** (list, scope root). Es la
 *    capa flotante del marco, por encima de todas las columnas: cualquier sesión
 *    ve los mismos avisos. La capa es click-through, así que el panel y los
 *    toasts se re-activan con `pointer-events: auto`.
 *
 * 3. **Lectura no destructiva.** Se sondea `GET /notify/list?since=<id>` con un
 *    cursor propio guardado en `localStorage`. Consecuencia importante: dos
 *    pestañas abiertas (o dos sesiones distintas) ven el MISMO aviso; ninguna se
 *    lo "roba" a la otra.
 *
 * 4. **El estado de leído vive en el navegador** (localStorage), no en el Host:
 *    es una preferencia de presentación por navegador y no debe ensuciar el
 *    registro compartido, que es la fuente de verdad de "qué pasó".
 *
 * 5. **Sin dependencias ni build**: solo `react` (módulo baseline del shell).
 *    Todo el CSS viaja en un `<style data-plugin>` que se retira al descargar el
 *    plugin, igual que las hojas de los plugins del producto.
 */
window.__ModuleLoader__.load({
  id: "dsh-notify-center",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    var React = require("react");

    /* ================================================================ *
     * Constantes
     * ================================================================ */

    /** Servicios del cliente: slots (registro) y timer (timeout/interval). */
    var inject = ["slots", "timer"];

    var ENDPOINT_LIST = "/notify/list";
    var ENDPOINT_CLEAR = "/notify/clear";
    /** Cadencia del sondeo del registro compartido. */
    var POLL_MS = 2500;
    /** Vida de un aviso flotante. */
    var TOAST_MS = 9000;
    /** Avisos flotantes simultáneos. */
    var MAX_TOASTS = 4;
    /** Tope de avisos conservados en memoria del navegador. */
    var MAX_ITEMS = 300;
    /** Clave de preferencias locales (cursor, leídos, filtros, avisos del sistema). */
    var STORAGE_KEY = "dsh-notify-center:v1";
    /** Tope de ids marcados individualmente como leídos. */
    var MAX_READ_IDS = 500;

    /* ================================================================ *
     * Estado + suscripción (store mínimo con useSyncExternalStore casero)
     * ================================================================ */

    var store = {
      /** Revisión monótona: sube en cada emisión (diagnóstico). */
      rev: 0,
      /** Avisos ordenados del más antiguo al más reciente. */
      items: [],
      /** Primera lectura hecha: el historial no genera avisos flotantes. */
      booted: false,
      /** Cursor local: id del último aviso ya visto. */
      lastId: 0,
      /** Todo aviso con id <= readThrough está leído. */
      readThrough: 0,
      /** Ids leídos por encima del agua (lectura individual). */
      readIds: Object.create(null),
      toasts: [],
      panelOpen: false,
      filter: "all",
      desktop: false,
      permission: "unsupported",
      connected: true,
      error: "",
      /** Sesión que el usuario está viendo ahora mismo (la publica la campana). */
      current: undefined,
      /** El sidebar está en modo carril (56 px): mueve el anclaje del panel. */
      rail: false,
      /** Id del aviso desplegado. */
      expanded: "",
    };

    var listeners = new Set();
    var cachedSnapshot = null;

    function emit() {
      cachedSnapshot = null;
      store.rev += 1;
      listeners.forEach(function (listener) {
        try {
          listener();
        } catch (error) {
          console.error("[notify-center] suscriptor roto", error);
        }
      });
    }

    function subscribe(listener) {
      listeners.add(listener);
      return function () {
        listeners.delete(listener);
      };
    }

    function unreadCount() {
      var total = 0;
      for (var index = 0; index < store.items.length; index += 1) {
        var item = store.items[index];
        if (item.id > store.readThrough && !store.readIds[item.id]) total += 1;
      }
      return total;
    }

    function snapshot() {
      if (!cachedSnapshot) {
        cachedSnapshot = Object.assign({}, store, { unread: unreadCount() });
      }
      return cachedSnapshot;
    }

    /** Hook de suscripción al store del plugin. */
    function useStore() {
      var pair = React.useState(snapshot);
      React.useEffect(function () {
        return subscribe(function () {
          pair[1](snapshot());
        });
      }, []);
      return pair[0];
    }

    /* ================================================================ *
     * Preferencias locales
     * ================================================================ */

    function loadPrefs() {
      try {
        if (typeof window === "undefined" || !window.localStorage) return;
        var raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return;
        if (Number.isFinite(parsed.lastId) && parsed.lastId > 0) store.lastId = Math.floor(parsed.lastId);
        if (Number.isFinite(parsed.readThrough) && parsed.readThrough > 0) store.readThrough = Math.floor(parsed.readThrough);
        if (parsed.readIds && typeof parsed.readIds === "object") {
          var ids = Object.keys(parsed.readIds);
          for (var index = 0; index < ids.length; index += 1) {
            var id = Number(ids[index]);
            if (Number.isFinite(id) && id > 0) store.readIds[id] = true;
          }
        }
        if (parsed.filter === "all" || parsed.filter === "unread" || parsed.filter === "session") store.filter = parsed.filter;
        if (parsed.desktop === true) store.desktop = true;
      } catch (error) {
        console.warn("[notify-center] preferencias locales ilegibles", error);
      }
    }

    function savePrefs() {
      try {
        if (typeof window === "undefined" || !window.localStorage) return;
        var ids = Object.keys(store.readIds);
        if (ids.length > MAX_READ_IDS) {
          ids.sort(function (left, right) {
            return Number(left) - Number(right);
          });
          var drop = ids.slice(0, ids.length - MAX_READ_IDS);
          for (var index = 0; index < drop.length; index += 1) delete store.readIds[drop[index]];
        }
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            lastId: store.lastId,
            readThrough: store.readThrough,
            readIds: store.readIds,
            filter: store.filter,
            desktop: store.desktop,
          }),
        );
      } catch (error) {
        console.warn("[notify-center] no se pudieron guardar las preferencias", error);
      }
    }

    /* ================================================================ *
     * Avisos del sistema (opt-in explícito del usuario)
     * ================================================================ */

    var hasWindow = typeof window !== "undefined";
    var NotificationCtor = hasWindow && typeof window.Notification !== "undefined" ? window.Notification : undefined;

    function currentPermission() {
      if (!NotificationCtor) return "unsupported";
      return typeof NotificationCtor.permission === "string" ? NotificationCtor.permission : "unknown";
    }

    function requestDesktopPermission() {
      if (!NotificationCtor) return Promise.resolve("unsupported");
      if (NotificationCtor.permission === "granted") return Promise.resolve("granted");
      if (NotificationCtor.permission === "denied") return Promise.resolve("denied");
      try {
        var result = NotificationCtor.requestPermission();
        if (result && typeof result.then === "function") return result;
        return new Promise(function (resolve) {
          NotificationCtor.requestPermission(function (value) {
            resolve(value);
          });
        });
      } catch (error) {
        console.warn("[notify-center] requestPermission falló", error);
        return Promise.resolve("denied");
      }
    }

    function showDesktop(item) {
      if (!store.desktop || !NotificationCtor || NotificationCtor.permission !== "granted") return;
      try {
        var notification = new NotificationCtor(item.title, {
          body: desktopBody(item),
          tag: "dsh-notify-center-" + (item.kind || "info"),
        });
        notification.onclick = function () {
          try {
            window.focus();
          } catch (error) {
            /* la ventana no se puede enfocar: se ignora */
          }
          markRead(item.id);
          setPanel(true);
        };
      } catch (error) {
        console.warn("[notify-center] aviso del sistema falló", error);
      }
    }

    function desktopBody(item) {
      var parts = [sessionLabel(item)];
      if (item.summary) parts.push(item.summary);
      else if (item.detail) parts.push(item.detail);
      return parts.filter(Boolean).join(" · ");
    }

    /* ================================================================ *
     * Formato (español, sin dependencias)
     * ================================================================ */

    function shortId(id) {
      var raw = typeof id === "string" ? id : "";
      var match = /([0-9a-f]{8})/i.exec(raw);
      return match ? match[1] : raw.slice(0, 12);
    }

    function pad(value) {
      return value < 10 ? "0" + value : String(value);
    }

    function clockTime(ts) {
      try {
        var date = new Date(ts);
        return pad(date.getHours()) + ":" + pad(date.getMinutes()) + ":" + pad(date.getSeconds());
      } catch (error) {
        return "";
      }
    }

    function relativeTime(ts) {
      var delta = Date.now() - Number(ts || 0);
      if (!Number.isFinite(delta) || delta < 0) return "ahora";
      var seconds = Math.round(delta / 1000);
      if (seconds < 45) return "hace unos segundos";
      var minutes = Math.round(seconds / 60);
      if (minutes < 60) return "hace " + minutes + " min";
      var hours = Math.round(minutes / 60);
      if (hours < 24) return "hace " + hours + " h";
      var days = Math.round(hours / 24);
      return days === 1 ? "hace 1 día" : "hace " + days + " días";
    }

    function formatDuration(ms) {
      var value = Number(ms);
      if (!Number.isFinite(value) || value < 0) return "";
      if (value < 1000) return Math.round(value) + " ms";
      var seconds = value / 1000;
      if (seconds < 60) return (Math.round(seconds * 10) / 10).toFixed(1).replace(".", ",") + " s";
      var minutes = Math.floor(seconds / 60);
      var rest = Math.round(seconds - minutes * 60);
      if (minutes < 60) return minutes + " min " + rest + " s";
      var hours = Math.floor(minutes / 60);
      return hours + " h " + (minutes - hours * 60) + " min";
    }

    /** Etiqueta legible de la sesión de origen ("esta sesión" si es la visible). */
    function sessionLabel(item) {
      var session = item && item.session;
      if (!session || (!session.label && !session.id)) return "origen desconocido";
      var name = session.title || session.label || shortId(session.id);
      var workspace = session.workspace ? "📁 " + session.workspace : "";
      var heading = workspace ? workspace + " · " + name : name;
      if (store.current && session.id && store.current === session.id) return heading + " · (esta sesión)";
      return heading;
    }

    function isCurrentSession(item) {
      return Boolean(store.current && item && item.session && item.session.id === store.current);
    }

    function filterItems(items, filter, current) {
      if (filter === "unread") {
        return items.filter(function (item) {
          return item.id > store.readThrough && !store.readIds[item.id];
        });
      }
      if (filter === "session") {
        if (!current) return items;
        return items.filter(function (item) {
          return item.session && item.session.id === current;
        });
      }
      return items;
    }

    /* ================================================================ *
     * Acciones
     * ================================================================ */

    function pushToast(item) {
      store.toasts = store.toasts.concat([item]).slice(-MAX_TOASTS);
      emit();
    }

    function dismissToast(id) {
      store.toasts = store.toasts.filter(function (toast) {
        return toast.id !== id;
      });
      emit();
    }

    function markRead(id) {
      var value = Number(id);
      if (!Number.isFinite(value) || value <= 0) return;
      if (value <= store.readThrough) return;
      if (store.readIds[value]) return;
      store.readIds[value] = true;
      savePrefs();
      emit();
    }

    function markAllRead() {
      var max = 0;
      for (var index = 0; index < store.items.length; index += 1) {
        if (store.items[index].id > max) max = store.items[index].id;
      }
      if (max > store.readThrough) store.readThrough = max;
      store.readIds = Object.create(null);
      savePrefs();
      emit();
    }

    function setFilter(filter) {
      store.filter = filter;
      savePrefs();
      emit();
    }

    function setPanel(open) {
      if (store.panelOpen === open) return;
      store.panelOpen = open;
      emit();
      if (open) poll();
    }

    function togglePanel() {
      setPanel(!store.panelOpen);
    }

    function toggleExpanded(id) {
      var next = store.expanded === id ? "" : id;
      store.expanded = next;
      if (next) markRead(id);
      else emit();
    }

    function setDesktop(enabled) {
      if (!enabled) {
        store.desktop = false;
        savePrefs();
        emit();
        return;
      }
      requestDesktopPermission().then(function (permission) {
        store.permission = permission;
        store.desktop = permission === "granted";
        savePrefs();
        emit();
      });
    }

    function clearAll() {
      var origin = window.location.origin;
      fetch(origin + ENDPOINT_CLEAR, { method: "POST", cache: "no-store" })
        .catch(function (error) {
          console.warn("[notify-center] no se pudo vaciar el registro del Host", error);
        })
        .then(function () {
          store.items = [];
          store.toasts = [];
          store.expanded = "";
          store.readIds = Object.create(null);
          emit();
        });
    }

    /* ================================================================ *
     * Sondeo del Host
     * ================================================================ */

    function ingest(payload) {
      var incoming = payload && Array.isArray(payload.items) ? payload.items : [];
      var isFirst = !store.booted;

      // El registro del Host puede retroceder: el proceso se reinició con un log
      // nuevo (o alguien borró `$DSH_HOME/notify-center/log.json`) y sus ids
      // vuelven a empezar. Si nuestro cursor quedó por delante del suyo, se
      // resincroniza: se descarta el historial local (sus ids son homónimos de
      // otro registro y confundirían la deduplicación) y la próxima tanda entra
      // como historial, para no disparar una tormenta de avisos.
      var serverLast = Number(payload && payload.lastId);
      if (Number.isFinite(serverLast) && serverLast < store.lastId) {
        store.items = [];
        store.toasts = [];
        store.readIds = Object.create(null);
        store.readThrough = 0;
        store.lastId = serverLast > 0 ? serverLast : 0;
        store.booted = false;
        emit();
        return;
      }

      var byId = Object.create(null);
      var index;
      for (index = 0; index < store.items.length; index += 1) byId[store.items[index].id] = true;

      var previousLastId = store.lastId;
      var fresh = [];
      for (index = 0; index < incoming.length; index += 1) {
        var item = incoming[index];
        if (!item || typeof item !== "object") continue;
        var id = Number(item.id);
        if (!Number.isFinite(id) || id <= 0) continue;
        if (byId[id]) continue;
        byId[id] = true;
        store.items.push(item);
        if (id > store.lastId) store.lastId = id;
        if (!isFirst) fresh.push(item);
      }

      if (store.items.length > MAX_ITEMS) {
        store.items = store.items.slice(-MAX_ITEMS);
      }
      if (isFirst) {
        // Primera lectura: es historial. El cursor arranca al día para no
        // disparar una tormenta de avisos por lo que ya pasó antes de abrir.
        store.booted = true;
      }
      // El cursor se persiste en cuanto avanza: si el navegador se cierra justo
      // después de un aviso, al reabrir no se vuelve a contar como pendiente.
      if (store.lastId !== previousLastId) savePrefs();

      store.connected = true;
      store.error = "";
      emit();

      for (index = 0; index < fresh.length; index += 1) {
        announce(fresh[index]);
      }
    }

    /** Aviso nuevo: toast + (opcional) notificación del sistema. */
    function announce(item) {
      pushToast(item);
      showDesktop(item);
      toastsTimers.push(
        window.setTimeout(function () {
          dismissToast(item.id);
        }, TOAST_MS),
      );
      // Cota de la lista de temporizadores (los que ya vencieron no hacen daño).
      if (toastsTimers.length > 64) toastsTimers = toastsTimers.slice(-64);
    }

    var toastsTimers = [];

    function poll() {
      if (!hasWindow || typeof fetch !== "function") return;
      var origin = window.location && window.location.origin ? window.location.origin : "";
      var url = origin + ENDPOINT_LIST + "?since=" + encodeURIComponent(String(store.lastId));
      fetch(url, { cache: "no-store" })
        .then(function (response) {
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.json();
        })
        .then(function (payload) {
          ingest(payload);
        })
        .catch(function (error) {
          if (store.connected || store.error === "") {
            store.connected = false;
            store.error = String((error && error.message) || error);
            emit();
          }
        });
    }

    /* ================================================================ *
     * Componentes
     * ================================================================ */

    /** Campana del pie del sidebar, con contador de pendientes. */
    function BellButton(props) {
      var snap = useStore();
      var current = props.useSessions
        ? props.useSessions(function (state) {
            return state.current;
          })
        : undefined;
      var wide = props.wide !== false;

      React.useEffect(
        function () {
          var changed = false;
          if (store.current !== current) {
            store.current = current;
            changed = true;
          }
          if (store.rail === wide) {
            store.rail = !wide;
            changed = true;
          }
          if (changed) emit();
        },
        [current, wide],
      );

      return React.createElement(
        "button",
        {
          type: "button",
          className: "dnc-bell" + (wide ? "" : " dnc-bell-rail"),
          onClick: togglePanel,
          title: snap.unread > 0 ? "Notificaciones (" + snap.unread + " sin leer)" : "Notificaciones",
          "aria-label": "Centro de notificaciones",
          "aria-expanded": snap.panelOpen ? "true" : "false",
        },
        React.createElement("span", { className: "dnc-bell-icon", "aria-hidden": "true" }, "🔔"),
        wide ? React.createElement("span", { className: "dnc-bell-text" }, "Notificaciones") : null,
        snap.unread > 0
          ? React.createElement(
              "span",
              { className: "dnc-bell-badge" },
              snap.unread > 99 ? "99+" : String(snap.unread),
            )
          : null,
      );
    }

    /** Pila de avisos flotantes (abajo a la derecha). */
    function ToastStack() {
      var snap = useStore();
      if (!snap.toasts.length) return null;
      return React.createElement(
        "div",
        { className: "dnc-toasts" },
        snap.toasts.map(function (item) {
          return React.createElement(
            "div",
            {
              key: "toast-" + item.id,
              className: "dnc-toast dnc-kind-" + (item.kind || "info"),
              onClick: function () {
                markRead(item.id);
                dismissToast(item.id);
                setPanel(true);
              },
            },
            React.createElement("div", { className: "dnc-toast-head" },
              React.createElement("span", { className: "dnc-toast-title" }, item.title),
              React.createElement("span", { className: "dnc-toast-time" }, clockTime(item.ts)),
            ),
            React.createElement("div", { className: "dnc-toast-session" }, sessionLabel(item)),
            item.summary
              ? React.createElement("div", { className: "dnc-toast-body" }, item.summary)
              : null,
            React.createElement(
              "button",
              {
                type: "button",
                className: "dnc-toast-close",
                onClick: function (event) {
                  event.stopPropagation();
                  dismissToast(item.id);
                },
                "aria-label": "Cerrar aviso",
              },
              "×",
            ),
          );
        }),
      );
    }

    function FilterChip(props) {
      var active = props.active;
      return React.createElement(
        "button",
        {
          type: "button",
          className: "dnc-chip" + (active ? " dnc-chip-active" : ""),
          onClick: function () {
            setFilter(props.value);
          },
        },
        props.label,
      );
    }

    function NotificationRow(props) {
      var item = props.item;
      var snap = props.snap;
      var unread = item.id > snap.readThrough && !snap.readIds[item.id];
      var expanded = snap.expanded === item.id;
      var meta = item.meta || {};
      var facts = [];
      if (Number.isFinite(Number(meta.durationMs))) facts.push("duración " + formatDuration(meta.durationMs));
      if (meta.reason && meta.reason !== "completed") facts.push("motivo " + meta.reason);
      if (meta.interrupted === true) facts.push("respuesta interrumpida");

      return React.createElement(
        "div",
        {
          className:
            "dnc-item dnc-kind-" + (item.kind || "info") + (unread ? " dnc-item-unread" : "") + (expanded ? " dnc-item-open" : ""),
          onClick: function () {
            toggleExpanded(item.id);
          },
        },
        React.createElement(
          "div",
          { className: "dnc-item-head" },
          React.createElement("span", { className: "dnc-item-title" }, item.title),
          React.createElement("span", { className: "dnc-item-time", title: clockTime(item.ts) }, relativeTime(item.ts)),
        ),
        React.createElement(
          "div",
          { className: "dnc-item-session" + (isCurrentSession(item) ? " dnc-item-session-current" : "") },
          sessionLabel(item),
        ),
        item.summary ? React.createElement("div", { className: "dnc-item-summary" }, item.summary) : null,
        item.detail
          ? React.createElement(
              "div",
              { className: "dnc-item-detail" + (expanded ? "" : " dnc-clamp") },
              item.detail,
            )
          : null,
        facts.length > 0 ? React.createElement("div", { className: "dnc-item-facts" }, facts.join(" · ")) : null,
        unread ? React.createElement("span", { className: "dnc-item-dot", "aria-label": "sin leer" }) : null,
      );
    }

    /** Panel del centro de notificaciones, anclado al pie del sidebar. */
    function NotifyPanel() {
      var snap = useStore();
      var panelRef = React.useRef(null);

      React.useEffect(
        function () {
          if (!snap.panelOpen) return undefined;
          function onKeyDown(event) {
            if (event.key === "Escape") setPanel(false);
          }
          function onPointerDown(event) {
            var node = panelRef.current;
            if (!node) return;
            if (node.contains(event.target)) return;
            var target = event.target;
            // La campana es quien alterna: que el clic en ella no cierre y reabra.
            if (target && typeof target.closest === "function" && target.closest(".dnc-bell")) return;
            setPanel(false);
          }
          document.addEventListener("keydown", onKeyDown);
          document.addEventListener("mousedown", onPointerDown, true);
          return function () {
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("mousedown", onPointerDown, true);
          };
        },
        [snap.panelOpen],
      );

      if (!snap.panelOpen) return null;

      var ordered = snap.items.slice().reverse();
      var visible = filterItems(ordered, snap.filter, snap.current);
      var updated = snap.items.length > 0 ? snap.items[snap.items.length - 1].ts : 0;

      return React.createElement(
        "div",
        {
          className: "dnc-panel " + (snap.rail ? "dnc-panel-rail" : "dnc-panel-wide"),
          ref: panelRef,
          role: "dialog",
          "aria-label": "Centro de notificaciones",
        },
        React.createElement(
          "div",
          { className: "dnc-panel-head" },
          React.createElement(
            "div",
            { className: "dnc-panel-headline" },
            React.createElement("span", { className: "dnc-panel-title" }, "🔔 Centro de notificaciones"),
            React.createElement(
              "span",
              { className: "dnc-panel-count" },
              snap.unread > 0 ? snap.unread + " sin leer · " + snap.items.length + " en total" : snap.items.length + " avisos · todo leído",
            ),
          ),
          React.createElement(
            "button",
            {
              type: "button",
              className: "dnc-icon-button",
              onClick: function () {
                setPanel(false);
              },
              "aria-label": "Cerrar",
            },
            "×",
          ),
        ),
        React.createElement(
          "div",
          { className: "dnc-filters" },
          React.createElement(FilterChip, { value: "all", label: "Todas", active: snap.filter === "all" }),
          React.createElement(FilterChip, { value: "unread", label: "Sin leer", active: snap.filter === "unread" }),
          React.createElement(FilterChip, {
            value: "session",
            label: snap.current ? "Esta sesión" : "Sesión actual",
            active: snap.filter === "session",
          }),
          React.createElement(
            "button",
            {
              type: "button",
              className: "dnc-link",
              onClick: markAllRead,
              disabled: snap.unread === 0,
            },
            "Marcar leídas",
          ),
        ),
        React.createElement(
          "div",
          { className: "dnc-list" },
          visible.length === 0
            ? React.createElement(
                "div",
                { className: "dnc-empty" },
                snap.items.length === 0
                  ? "Sin avisos todavía. Cuando el agente termine una tarea —en esta o en cualquier otra sesión— aparecerá aquí."
                  : "Ningún aviso para este filtro.",
              )
            : visible.map(function (item) {
                return React.createElement(NotificationRow, { key: "item-" + item.id, item: item, snap: snap });
              }),
        ),
        React.createElement(
          "div",
          { className: "dnc-panel-foot" },
          React.createElement(
            "label",
            { className: "dnc-toggle", title: NotificationCtor ? "Permiso: " + currentPermission() : "El navegador no soporta avisos del sistema" },
            React.createElement("input", {
              type: "checkbox",
              checked: snap.desktop,
              disabled: !NotificationCtor || snap.permission === "denied",
              onChange: function (event) {
                setDesktop(event.target.checked);
              },
            }),
            "Avisos del sistema",
          ),
          React.createElement(
            "span",
            { className: "dnc-status " + (snap.connected ? "dnc-status-ok" : "dnc-status-bad") },
            snap.connected ? "Host conectado" : "Sin conexión con el Host",
          ),
          React.createElement(
            "button",
            { type: "button", className: "dnc-link", onClick: clearAll, disabled: snap.items.length === 0 },
            "Limpiar todo",
          ),
        ),
        React.createElement(
          "div",
          { className: "dnc-panel-meta" },
          updated > 0 ? "Último aviso: " + clockTime(updated) : "Sin actividad registrada",
        ),
      );
    }

    /* ================================================================ *
     * Estilos (se retiran al descargar el plugin)
     * ================================================================ */

    var CSS = [
      // Las variables se declaran en cada superficie propia (la campana vive en el
      // sidebar y el panel/toasts en la capa flotante: no comparten contenedor).
      ".dnc-bell,.dnc-toast,.dnc-panel{--dnc-bg:#ffffff;--dnc-fg:#1f2430;--dnc-muted:#6b7488;--dnc-border:#e2e6ef;--dnc-soft:#f6f7fb;--dnc-accent:#4f7cff;--dnc-shadow:0 18px 44px rgba(18,24,40,.18)}",
      "body[data-ds-dark-theme] .dnc-bell,body[data-ds-dark-theme] .dnc-toast,body[data-ds-dark-theme] .dnc-panel{--dnc-bg:#1b1f2a;--dnc-fg:#e9edf6;--dnc-muted:#9aa4bd;--dnc-border:#333b4d;--dnc-soft:#232936;--dnc-accent:#6b93ff;--dnc-shadow:0 18px 44px rgba(0,0,0,.55)}",
      ".dnc-bell{position:relative;display:inline-flex;align-items:center;gap:7px;background:transparent;border:1px solid transparent;border-radius:8px;color:inherit;cursor:pointer;font:inherit;font-size:13px;padding:6px 8px;line-height:1}",
      ".dnc-bell:hover{background:rgba(127,140,170,.14)}",
      ".dnc-bell-rail{justify-content:center;padding:6px}",
      ".dnc-bell-icon{font-size:15px}",
      ".dnc-bell-text{font-size:13px}",
      ".dnc-bell-badge{position:absolute;top:-2px;right:-2px;min-width:16px;height:16px;padding:0 4px;border-radius:9px;background:#e5484d;color:#fff;font-size:10px;font-weight:700;line-height:16px;text-align:center;box-shadow:0 0 0 2px var(--dnc-bg,rgba(0,0,0,.15))}",
      ".dnc-toasts{position:fixed;right:16px;bottom:16px;z-index:70;display:flex;flex-direction:column;gap:8px;width:340px;max-width:calc(100vw - 24px);pointer-events:none}",
      ".dnc-toast{pointer-events:auto;position:relative;cursor:pointer;background:var(--dnc-bg);color:var(--dnc-fg);border:1px solid var(--dnc-border);border-left:4px solid var(--dnc-accent);border-radius:10px;box-shadow:var(--dnc-shadow);padding:10px 28px 10px 12px}",
      ".dnc-toast-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}",
      ".dnc-toast-title{font-weight:600;font-size:13px}",
      ".dnc-toast-time{font-size:11px;color:var(--dnc-muted);font-variant-numeric:tabular-nums}",
      ".dnc-toast-session{margin-top:2px;font-size:11px;color:var(--dnc-muted)}",
      ".dnc-toast-body{margin-top:4px;font-size:12px;color:var(--dnc-fg);opacity:.85}",
      ".dnc-toast-close{position:absolute;top:4px;right:6px;background:none;border:none;color:var(--dnc-muted);cursor:pointer;font-size:15px;line-height:1;padding:2px}",
      ".dnc-panel{position:fixed;bottom:64px;z-index:71;display:flex;flex-direction:column;width:410px;max-width:calc(100vw - 24px);max-height:min(74vh,660px);background:var(--dnc-bg);color:var(--dnc-fg);border:1px solid var(--dnc-border);border-radius:12px;box-shadow:var(--dnc-shadow);pointer-events:auto;overflow:hidden;font-size:13px}",
      ".dnc-panel-wide{left:12px}",
      ".dnc-panel-rail{left:64px}",
      ".dnc-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:12px 12px 8px}",
      ".dnc-panel-headline{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".dnc-panel-title{font-weight:600}",
      ".dnc-panel-count{font-size:11px;color:var(--dnc-muted)}",
      ".dnc-icon-button{background:none;border:none;color:var(--dnc-muted);cursor:pointer;font-size:16px;line-height:1;padding:2px 4px}",
      ".dnc-filters{display:flex;align-items:center;gap:6px;padding:0 12px 8px;flex-wrap:wrap}",
      ".dnc-chip{border:1px solid var(--dnc-border);background:transparent;color:inherit;border-radius:999px;padding:3px 9px;font-size:11px;cursor:pointer}",
      ".dnc-chip-active{background:var(--dnc-accent);border-color:var(--dnc-accent);color:#fff}",
      ".dnc-link{margin-left:auto;background:none;border:none;color:var(--dnc-accent);cursor:pointer;font-size:11px;padding:2px 0}",
      ".dnc-link:disabled{color:var(--dnc-muted);cursor:default;opacity:.6}",
      ".dnc-list{overflow-y:auto;padding:0 8px 8px;display:flex;flex-direction:column;gap:6px}",
      ".dnc-item{position:relative;background:var(--dnc-soft);border:1px solid transparent;border-left:3px solid var(--dnc-border);border-radius:9px;padding:8px 10px;cursor:pointer}",
      ".dnc-item:hover{border-color:var(--dnc-border)}",
      ".dnc-item-unread{border-left-color:var(--dnc-accent)}",
      ".dnc-item-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}",
      ".dnc-item-title{font-weight:600;font-size:12.5px}",
      ".dnc-item-time{font-size:10.5px;color:var(--dnc-muted);white-space:nowrap}",
      ".dnc-item-session{margin-top:3px;font-size:11px;color:var(--dnc-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dnc-item-session-current{color:var(--dnc-accent)}",
      ".dnc-item-summary{margin-top:4px;font-size:12px}",
      ".dnc-item-detail{margin-top:4px;font-size:11.5px;color:var(--dnc-muted);white-space:pre-wrap}",
      ".dnc-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}",
      ".dnc-item-facts{margin-top:4px;font-size:10.5px;color:var(--dnc-muted)}",
      ".dnc-item-dot{position:absolute;top:8px;right:8px;width:7px;height:7px;border-radius:50%;background:var(--dnc-accent)}",
      ".dnc-kind-task{border-left-color:#3fb950}",
      ".dnc-kind-error{border-left-color:#e5484d}",
      ".dnc-kind-job{border-left-color:#d29922}",
      ".dnc-kind-workflow{border-left-color:#a371f7}",
      ".dnc-kind-subagent{border-left-color:#58a6ff}",
      ".dnc-empty{padding:22px 12px;text-align:center;color:var(--dnc-muted);font-size:12px;line-height:1.5}",
      ".dnc-panel-foot{display:flex;align-items:center;gap:10px;padding:8px 12px;border-top:1px solid var(--dnc-border);font-size:11px;color:var(--dnc-muted)}",
      ".dnc-toggle{display:inline-flex;align-items:center;gap:5px;cursor:pointer}",
      ".dnc-status-ok{color:#3fb950}",
      ".dnc-status-bad{color:#e5484d}",
      ".dnc-panel-meta{padding:0 12px 8px;font-size:10.5px;color:var(--dnc-muted)}",
    ].join("");

    /* ================================================================ *
     * Cuerpo del plugin
     * ================================================================ */

    function apply(ctx) {
      loadPrefs();
      store.permission = currentPermission();
      if (store.desktop && store.permission !== "granted") store.desktop = false;

      // Hoja de estilos atada al tiempo de vida del fiber.
      ctx.effect(function () {
        if (typeof document === "undefined") return undefined;
        var tag = document.createElement("style");
        tag.dataset.plugin = "dsh-notify-center";
        tag.textContent = CSS;
        document.head.appendChild(tag);
        return function () {
          tag.remove();
        };
      }, "dsh-notify-center: hoja de estilos");

      // Campana con contador, en el pie del sidebar (visible en toda la app).
      ctx.slots.inject("sidebar.footer.action", function () {
        return ctx.slots.register(
          { name: "sidebar.footer.action", id: "notify-center-bell", order: 50, label: "Notificaciones" },
          BellButton,
        );
      });

      // Avisos flotantes y panel, en la capa flotante del marco.
      ctx.slots.inject("shell.overlay", function () {
        return ctx.slots.register({ name: "shell.overlay", id: "notify-center-toasts", order: 1500 }, ToastStack);
      });
      ctx.slots.inject("shell.overlay", function () {
        return ctx.slots.register({ name: "shell.overlay", id: "notify-center-panel", order: 40 }, NotifyPanel);
      });

      // Sondeo inicial + cadencia. `ctx.interval` queda atado al fiber.
      poll();
      ctx.interval(poll, POLL_MS);

      // Limpieza de temporizadores de toast al descargar el plugin.
      ctx.effect(
        () => () => {
          for (var index = 0; index < toastsTimers.length; index += 1) window.clearTimeout(toastsTimers[index]);
          toastsTimers = [];
        },
        "dsh-notify-center: temporizadores",
      );

      console.log("[notify-center] activo —", store.items.length, "aviso(s) en el panel");
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
