/**
 * dsh-ntfy-desktop — Client half (browser), en el formato
 * `window.__ModuleLoader__.load(...)` que dsh-web-app carga para los plugins
 * web. El `id` debe coincidir con el nombre del paquete: es la clave que
 * resuelve la tabla de módulos del client.
 *
 * Sondea la cola del Host en /ntfy/drain (fetch), muestra notificaciones de
 * escritorio con la API Notification y toasts de respaldo en shell.overlay.
 */
window.__ModuleLoader__.load({
  id: "dsh-ntfy-desktop",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    var React = require("react");

    // ---- store local (JSON plano) ----
    var store = { toasts: [], shown: 0, permission: "default" };
    var listeners = new Set();
    function emit() { listeners.forEach(function (l) { try { l(); } catch (e) {} }); }
    function subscribe(l) { listeners.add(l); return function () { listeners.delete(l); }; }
    function snapshot() { return { toasts: store.toasts, shown: store.shown, permission: store.permission }; }
    function setPermission(p) { if (store.permission !== p) { store.permission = p; emit(); } }
    function pushToast(item) {
      store.toasts = store.toasts.concat(item).slice(-5);
      store.shown += 1;
      emit();
    }
    function removeToast(id) {
      store.toasts = store.toasts.filter(function (t) { return t.id !== id; });
      emit();
    }

    // ---- Notification API ----
    var hasWindow = typeof window !== "undefined";
    var NotificationCtor = hasWindow && typeof window.Notification !== "undefined" ? window.Notification : undefined;
    if (NotificationCtor) setPermission(typeof NotificationCtor.permission === "string" ? NotificationCtor.permission : "unsupported");

    function requestPermission() {
      if (!NotificationCtor) return Promise.resolve("unsupported");
      if (NotificationCtor.permission === "granted") return Promise.resolve("granted");
      if (NotificationCtor.permission === "denied") return Promise.resolve("denied");
      try {
        var p = NotificationCtor.requestPermission();
        if (p && typeof p.then === "function") return p;
        return new Promise(function (resolve) { NotificationCtor.requestPermission(function (r) { resolve(r); }); });
      } catch (e) {
        return Promise.resolve("denied");
      }
    }

    function showDesktop(item) {
      if (!NotificationCtor || NotificationCtor.permission !== "granted") return false;
      try {
        var n = new NotificationCtor(item.title, {
          body: item.body,
          tag: "dsh-ntfy-" + item.kind,
        });
        if (hasWindow && typeof window.focus === "function") {
          n.onclick = function () { try { window.focus(); } catch (e) {} };
        }
        return true;
      } catch (e) {
        console.error("[ntfy] notification failed", e);
        return false;
      }
    }

    function handleItem(item) {
      try {
        if (!item || typeof item.title !== "string") return;
        var toast = {
          id: String(item.ts) + "-" + item.kind,
          kind: item.kind,
          title: item.title,
          body: typeof item.body === "string" ? item.body : "",
        };
        showDesktop(toast);
        pushToast(toast);
        ctx.timeout(function () { removeToast(toast.id); }, 8000);
        console.log("[ntfy] mostrada", toast.kind);
      } catch (e) {
        console.error("[ntfy] handleItem error", e);
      }
    }

    // ---- sondeo del Host ----
    function poll() {
      var origin = hasWindow && window.location && window.location.origin ? window.location.origin : "";
      fetch(origin + "/ntfy/drain", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (items) {
          if (Array.isArray(items)) items.forEach(handleItem);
        })
        .catch(function (e) { console.error("[ntfy] drain failed", e); });
    }

    // ---- UI: toasts ----
    function ToastStack() {
      var pair = React.useState(snapshot);
      var snap = pair[0];
      React.useEffect(function () { return subscribe(function () { pair[1](snapshot()); }); }, []);
      if (!snap.toasts || snap.toasts.length === 0) return null;
      return React.createElement("div", { className: "ntfy-stack" },
        snap.toasts.map(function (t) {
          return React.createElement("div", { key: t.id, className: "ntfy-toast ntfy-toast-" + t.kind },
            React.createElement("div", { className: "ntfy-toast-title" }, t.title),
            React.createElement("div", { className: "ntfy-toast-body" }, t.body),
            React.createElement("button", { className: "ntfy-toast-close", onClick: function () { removeToast(t.id); } }, "×"));
        }));
    }

    var CSS = ".ntfy-stack{position:fixed;right:16px;bottom:16px;z-index:9999;display:flex;flex-direction:column;gap:8px;pointer-events:none;max-width:340px}.ntfy-toast{pointer-events:auto;background:#1e2430;color:#e8ecf4;border:1px solid #38415a;border-left:4px solid #4f7cff;border-radius:10px;padding:10px 12px;box-shadow:0 6px 18px rgba(0,0,0,.35);display:flex;gap:8px;align-items:flex-start}.ntfy-toast-error{border-left-color:#ff5f5f}.ntfy-toast-workflow{border-left-color:#ffb454}.ntfy-toast-subagent{border-left-color:#c678dd}.ntfy-toast-job{border-left-color:#98c379}.ntfy-toast-title{font-weight:600}.ntfy-toast-body{color:#aab2c5;font-size:12px}.ntfy-toast-close{background:none;border:none;color:#aab2c5;cursor:pointer;font-size:14px;margin-left:auto;padding:0 2px}";

    var inject = ["slots", "timer"];

    function apply(ctx) {
      // estilos: inyectar <style> por el tiempo de vida del fiber
      ctx.effect(function () {
        if (typeof document === "undefined") return;
        var tag = document.createElement("style");
        tag.dataset.plugin = "dsh-ntfy-desktop";
        tag.textContent = CSS;
        document.head.appendChild(tag);
        return function () { tag.remove(); };
      }, "dsh-ntfy-desktop: stylesheet");

      // toasts en shell.overlay
      ctx.slots.inject("shell.overlay", function () {
        return ctx.slots.register(
          { name: "shell.overlay", id: "ntfy-toasts", order: 2000 },
          function () { return React.createElement(ToastStack, null); },
        );
      });

      // arranque: estado del permiso + sondeo
      requestPermission().then(function (perm) {
        setPermission(perm);
        var labels = { granted: "✅ Permitidas", denied: "⛔ Denegadas (revisa ajustes del navegador)", default: "⏳ Sin decidir", unsupported: "🚫 No soportado" };
        var startId = "start-" + Date.now();
        pushToast({
          id: startId,
          kind: "info",
          title: "🔔 Notificaciones de escritorio activas",
          body: "Permiso: " + (labels[perm] || perm) + ". Avisaré al terminar cada tarea.",
        });
        ctx.timeout(function () { removeToast(startId); }, 9000);
      });

      poll();
      ctx.interval(poll, 1500);
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
