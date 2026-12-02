window.__ModuleLoader__.load({
  id: "dsh-client-ui-theme-claude",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    var React = require("react");

    // Claude Code dark theme mapped onto the harness's alias tokens. Most of
    // the harness UI reads --dsw-alias-*; a few shipped components (the running
    // session spinner and the "Deep diving..." status shimmer) hard-code the
    // static DeepSeek palette, so those three statics are overridden too.
    const CLAUDE_TOKENS = {
      // surfaces
      "--dsw-alias-bg-base": "#1c1b1a",
      "--dsw-alias-bg-layer-1": "#262523",
      "--dsw-alias-bg-layer-2": "#2e2d2b",
      "--dsw-alias-bg-overlay": "#383735",
      "--dsw-specific-sidebar-fill": "#1c1b1a",
      // borders
      "--dsw-alias-border-l1": "rgba(255, 255, 255, 0.06)",
      "--dsw-alias-border-l2": "rgba(255, 255, 255, 0.09)",
      // brand + primary accents (terracotta)
      "--dsw-alias-brand-primary": "#d97757",
      "--dsw-alias-state-business-primary": "#d97757",
      "--dsw-alias-state-business-tertiary": "rgba(217, 119, 87, 0.14)",
      "--dsw-alias-button-info-fill": "#d97757",
      "--dsw-alias-button-info-hover": "#e08a6c",
      "--dsw-alias-brand-primary-new-colorprimary-new-color": "#d97757",
      // activity / thinking indicators (hard-coded static blue in shipped components)
      "--dsw-static-deepseek-450": "#d97757",
      "--dsw-static-deepseek-500": "#8f8d86",
      "--dsw-static-deepseek-200": "#f1efe9",
      // text (warm)
      "--dsw-alias-label-primary": "#f1efe9",
      "--dsw-alias-label-secondary": "#b4b2ab",
      "--dsw-alias-label-tertiary": "#8f8d86",
      "--dsw-alias-label-caption": "#8f8d86",
      "--dsw-alias-label-dimmed": "#5f5d58",
      "--dsw-alias-label-primary-bluish": "#f1efe9",
      // semantic
      "--dsw-alias-state-error-primary": "#d16b6b",
      "--dsw-alias-state-success-primary": "#6faa7a",
      "--dsw-alias-state-warn-primary": "#d4a04f",
    };

    const CSS = [
      ".ctheme-root{display:flex;flex-direction:column;gap:10px;padding:4px 0}",
      ".ctheme-sub{margin:0 0 2px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}",
      ".ctheme-card{display:flex;align-items:center;gap:12px;width:100%;padding:12px;text-align:left;cursor:pointer;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;color:var(--dsw-alias-label-primary);font:inherit;transition:border-color 120ms ease,background 120ms ease}",
      ".ctheme-card:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}",
      ".ctheme-card:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}",
      ".ctheme-card[data-active=\"true\"]{border-color:var(--dsw-alias-brand-primary)}",
      ".ctheme-preview{display:flex;gap:4px;flex:none}",
      ".ctheme-swatch{width:18px;height:18px;border-radius:6px;border:1px solid rgba(255,255,255,0.08);box-shadow:inset 0 0 0 1px rgba(0,0,0,0.12)}",
      ".ctheme-body{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}",
      ".ctheme-name{font-weight:600;font-size:15px;line-height:20px}",
      ".ctheme-desc{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:18px}",
      ".ctheme-state{flex:none;display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-brand-primary);font-size:12px;font-weight:500}",
      ".ctheme-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-brand-primary)}",
      "@media (prefers-reduced-motion:reduce){.ctheme-card{transition:none}}",
    ].join("\n");

    function Swatch(props) {
      return React.createElement("span", {
        className: "ctheme-swatch",
        style: { background: props.color },
      });
    }

    function ThemePicker(props) {
      var theme = props.theme;
      var ctx = props.ctx;
      var state = React.useState(() => theme.getTheme());
      var snapshot = state[0];
      var setSnapshot = state[1];

      React.useEffect(() => {
        setSnapshot(theme.getTheme());
        return ctx.on("theme/change", (next) => setSnapshot(next));
      }, []);

      var activeId = snapshot.preference === "claude" ? "claude" : "deepseek";

      var themes = [
        {
          id: "deepseek",
          value: "system",
          name: "Deep Seek Harness",
          desc: "The built-in harness look, following your system light/dark setting.",
          swatches: ["#0f1115", "#4176e6", "#5686fe", "#f9fafb"],
        },
        {
          id: "claude",
          value: "claude",
          name: "Claude",
          desc: "Warm terminal charcoal with terracotta accents.",
          swatches: ["#1c1b1a", "#262523", "#f1efe9", "#d97757"],
        },
      ];

      return React.createElement(
        "div",
        { className: "ctheme-root" },
        React.createElement("p", { className: "ctheme-sub" }, "Choose a theme. It applies immediately."),
        themes.map((t) => {
          var isActive = t.id === activeId;
          return React.createElement(
            "button",
            {
              key: t.id,
              type: "button",
              className: "ctheme-card",
              "data-active": isActive ? "true" : "false",
              onClick: () => theme.setTheme(t.value),
            },
            React.createElement(
              "span",
              { className: "ctheme-preview", "aria-hidden": "true" },
              t.swatches.map((c) => React.createElement(Swatch, { key: c, color: c })),
            ),
            React.createElement(
              "span",
              { className: "ctheme-body" },
              React.createElement("span", { className: "ctheme-name" }, t.name),
              React.createElement("span", { className: "ctheme-desc" }, t.desc),
            ),
            isActive
              ? React.createElement(
                  "span",
                  { className: "ctheme-state" },
                  React.createElement("span", { className: "ctheme-dot" }),
                  "Active",
                )
              : null,
          );
        }),
      );
    }

    var inject = ["theme", "slots"];

    function apply(ctx) {
      var theme = ctx.theme;
      var slots = ctx.slots;

      var disposeTheme = theme.register({
        id: "claude",
        colorScheme: "dark",
        tokens: CLAUDE_TOKENS,
      });
      ctx.effect(() => disposeTheme, "dsh-client-ui-theme-claude: theme registry");

      ctx.effect(() => {
        if (typeof document === "undefined") return;
        var tag = document.createElement("style");
        tag.dataset.plugin = "dsh-client-ui-theme-claude";
        tag.dataset.pluginCss = "dsh-client-ui-theme-claude/picker.css";
        tag.textContent = CSS;
        document.head.appendChild(tag);
        return () => tag.remove();
      }, "dsh-client-ui-theme-claude: stylesheet");

      slots.inject("settings.section", () =>
        slots.register(
          { name: "settings.section", id: "theme", order: 5, label: "Theme" },
          (props) => React.createElement(ThemePicker, { theme, ctx }),
        ),
      );
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
