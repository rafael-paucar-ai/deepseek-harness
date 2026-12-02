/**
 * Client half of the integrated browser sidebar, in the `window.__ModuleLoader__`
 * bundle format dsh-web-app loads client plugins with. The `id` must match the
 * package name — that's the key the client module table resolves.
 */
window.__ModuleLoader__.load({
  id: "dsh-browser-sidebar",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    var React = require("react");

    // ---- module store shared by the header button and the sidebar ----
    var store = { open: false, url: "http://localhost:3000", src: "", frameKey: 0, opening: false, status: "", sessionId: "" };
    var listeners = new Set();
    function writeStore(patch) { Object.assign(store, patch); listeners.forEach(function (l) { l(); }); }
    function subscribeStore(l) { listeners.add(l); return function () { listeners.delete(l); }; }
    function useBrowserStore() {
      var pair = React.useState(0);
      var setTick = pair[1];
      React.useEffect(function () { return subscribeStore(function () { setTick(function (t) { return t + 1; }); }); }, []);
      return store;
    }

    function normalizeUrl(u) { u = (u || "").trim(); if (!u) return ""; if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(u)) u = "http://" + u; return u; }
    function browserGo() { var n = normalizeUrl(store.url); if (!n) return; writeStore({ url: n, src: n, status: "" }); }
    function browserRefresh() { if (!store.src) return; writeStore({ frameKey: store.frameKey + 1 }); }
    function browserOpenExternal(remote) {
      var n = normalizeUrl(store.url);
      if (!n) return;
      writeStore({ opening: true, status: "" });
      if (!remote || !remote.commands || !remote.commands.execute) {
        writeStore({ opening: false, status: "Open-in-browser unavailable (no host remotes)." });
        return;
      }
      if (!store.sessionId) {
        writeStore({ opening: false, status: "Open-in-browser unavailable (no active session)." });
        return;
      }
      remote.commands.execute(store.sessionId, "/open-browser " + n, []).then(function (result) {
        if (result && result.ok === false) {
          writeStore({ opening: false, status: "Could not open: " + ((result.error && result.error.message) || "command failed") });
        } else {
          writeStore({ opening: false, status: "Opened in your default browser" });
        }
      }).catch(function (e) {
        writeStore({ opening: false, status: "Could not open: " + ((e && e.message) || String(e)) });
      });
    }
    function browserToggle() { writeStore({ open: !store.open }); }
    function browserClose() { writeStore({ open: false }); }

    function BrowserIcon(props) {
      var size = (props && props.size) || 16;
      return React.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
        React.createElement("circle", { cx: 12, cy: 12, r: 10 }),
        React.createElement("path", { d: "M2 12h20" }),
        React.createElement("path", { d: "M12 2a15.3 15.3 0 0 1 0 20 15.3 15.3 0 0 1 0-20z" }));
    }

    function ExternalIcon() {
      return React.createElement("svg", { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
        React.createElement("path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }),
        React.createElement("polyline", { points: "15 3 21 3 21 9" }),
        React.createElement("line", { x1: 10, y1: 14, x2: 21, y2: 3 }));
    }

    function BrowserHeaderButton(props) {
      var s = useBrowserStore();
      React.useEffect(function () {
        if (props && typeof props.sessionId === "string" && props.sessionId !== store.sessionId) writeStore({ sessionId: props.sessionId });
      }, [props && props.sessionId]);
      return React.createElement("button", { type: "button", className: "dshb-hbtn", onClick: browserToggle, title: s.open ? "Close browser" : "Open browser" },
        React.createElement("span", null, "Browser"),
        React.createElement(BrowserIcon, { size: 12 }));
    }

    function BrowserSidebar(props) {
      var s = useBrowserStore();
      var remote = props && props.remote;
      var widthPair = React.useState(560);
      var width = widthPair[0];
      var setWidth = widthPair[1];
      var drag = React.useRef(null);
      function clampW(w) { if (w < 340) w = 340; if (w > 1280) w = 1280; return Math.round(w); }
      function onResizeDown(e) { drag.current = { x: e.clientX, w: width }; if (e.currentTarget && e.currentTarget.setPointerCapture) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {} } }
      function onResizeMove(e) { if (!drag.current) return; setWidth(clampW(drag.current.w + (drag.current.x - e.clientX))); }
      function onResizeUp() { drag.current = null; }
      return React.createElement("div", { className: s.open ? "dshb-sidebar dshb-sidebar--open" : "dshb-sidebar", style: { width: width + "px" } },
        React.createElement("div", { className: "dshb-resizer", title: "Drag to resize", onPointerDown: onResizeDown, onPointerMove: onResizeMove, onPointerUp: onResizeUp, onPointerCancel: onResizeUp }),
        React.createElement("div", { className: "dshb-head" },
          React.createElement("input", { className: "dshb-url", value: s.url, onChange: function (e) { writeStore({ url: e.target.value }); }, onKeyDown: function (e) { if (e.key === "Enter") browserGo(); }, placeholder: "http://localhost:3000", spellCheck: false }),
          React.createElement("button", { type: "button", className: "dshb-btn", onClick: browserGo }, "Go"),
          React.createElement("button", { type: "button", className: "dshb-btn", onClick: browserRefresh }, "Reload"),
          React.createElement("button", { type: "button", className: "dshb-btn dshb-btn--icon", onClick: function () { browserOpenExternal(remote); }, disabled: s.opening, title: "Open in default browser", "aria-label": "Open in default browser" }, React.createElement(ExternalIcon)),
          React.createElement("button", { type: "button", className: "dshb-btn dshb-btn--ghost", onClick: browserClose, "aria-label": "Close" }, "×")),
        s.status ? React.createElement("div", { className: "dshb-status" }, s.status) : null,
        s.open ? (s.src ? React.createElement("iframe", { key: s.frameKey, className: "dshb-frame", src: s.src, title: "Integrated browser", allowFullScreen: true }) : React.createElement("div", { className: "dshb-empty" }, React.createElement("div", null, "Enter a URL and press Go"), React.createElement("div", { className: "dshb-empty-sub" }, "Try http://localhost:3000 or your dev-server port"))) : null);
    }

    var CSS = `.dshb-hbtn{border:1px solid var(--dsw-alias-border-l2);height:32px;color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family);cursor:pointer;background:0 0;border-radius:18px;justify-content:center;align-items:center;gap:4px;padding:6px 12px;font-size:13px;font-weight:400;line-height:20px;display:inline-flex}.dshb-hbtn:hover{background:var(--dsw-alias-interactive-bg-hover)}.dshb-hbtn span,.dshb-hbtn svg{flex:none}.dshb-hbtn span{white-space:nowrap}.dshb-sidebar{position:fixed;top:0;right:0;bottom:0;z-index:10001;max-width:94vw;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#fff);border-left:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));box-shadow:-12px 0 40px rgba(0,0,0,.22);transform:translateX(105%);transition:transform .22s ease;pointer-events:none;overflow:hidden}.dshb-sidebar--open{transform:translateX(0);pointer-events:auto}.dshb-resizer{position:absolute;top:0;bottom:0;left:0;width:8px;cursor:ew-resize;touch-action:none;z-index:5;user-select:none}.dshb-resizer::after{content:'';position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:3px;height:44px;border-radius:2px;background:var(--dsw-alias-border-l2,rgba(0,0,0,.25));opacity:.5;transition:opacity .15s ease}.dshb-resizer:hover{background:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}.dshb-resizer:hover::after{opacity:1}.dshb-head{display:flex;align-items:center;gap:6px;padding:10px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff)}.dshb-url{flex:1;min-width:0;height:34px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.15));border-radius:8px;font-size:13px;color:var(--dsw-alias-label-primary,#111);background:var(--dsw-alias-bg-base,#fff)}.dshb-btn{height:34px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.15));background:var(--dsw-alias-bg-layer-2,#f2f2f2);color:var(--dsw-alias-label-primary,#111);font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center}.dshb-btn:hover{filter:brightness(.97)}.dshb-btn:disabled{opacity:.55;cursor:default}.dshb-btn--icon{padding:0;width:34px}.dshb-btn--ghost{border-color:transparent;background:transparent;font-size:18px;line-height:1}.dshb-status{padding:8px 10px;font-size:12px;color:var(--dsw-alias-label-secondary,#555);border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}.dshb-frame{flex:1;width:100%;border:0;background:#fff}.dshb-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;padding:24px;color:var(--dsw-alias-label-primary,#111)}.dshb-empty-sub{font-size:12px;color:var(--dsw-alias-label-secondary,#555)}`;

    function ensureCss() {
      if (typeof document === "undefined") return;
      if (document.querySelector("style[data-dshb]")) return;
      var tag = document.createElement("style");
      tag.setAttribute("data-dshb", "1");
      tag.textContent = CSS;
      document.head.appendChild(tag);
    }

    var inject = ["slots", "remote", "remote.commands"];

    function apply(ctx) {
      ensureCss();
      var remote = ctx.remote;
      ctx.slots.inject("conversation.session.header.utilities", function () {
        return ctx.slots.register(
          { name: "conversation.session.header.utilities", id: "integrated-browser", order: 10, label: "Browser" },
          function (props) { return React.createElement(BrowserHeaderButton, props); },
        );
      });
      ctx.slots.inject("shell.overlay", function () {
        return ctx.slots.register(
          { name: "shell.overlay", id: "integrated-browser-sidebar", order: 1000, label: "Browser" },
          function () { return React.createElement(BrowserSidebar, { remote: remote }); },
        );
      });
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
