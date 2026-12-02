window.__ModuleLoader__.load({
  id: "dsh-shimmer-plugin",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    // Shimmer over the title text of running sessions in the workspace sidebar.
    //
    // The browser roster marks a running session with a status dot rendered as
    // `svg[data-state="ongoing"]` inside the row (`div[role="treeitem"]`), and
    // the title lives in a sibling span whose hashed CSS-module class ends in
    // `_title`. The selector keys off those stable semantic hooks rather than
    // the hashed class prefix, so it survives a ui-workspace rebuild.
    const CSS = [
      "@keyframes dsh-running-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}",
      "@supports ((-webkit-background-clip: text) or (background-clip: text)){",
      '[role="treeitem"]:has(svg[data-state="ongoing"]) span[class$="_title"]{background-image:linear-gradient(100deg,var(--dsw-alias-label-primary) 0%,var(--dsw-alias-label-primary) 30%,var(--dsw-alias-state-business-primary) 50%,var(--dsw-alias-label-primary) 70%,var(--dsw-alias-label-primary) 100%);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:var(--dsw-alias-label-primary);animation:dsh-running-shimmer 2.2s linear infinite}',
      "}",
      '@media (prefers-reduced-motion:reduce){[role="treeitem"]:has(svg[data-state="ongoing"]) span[class$="_title"]{background-image:none;-webkit-text-fill-color:currentColor;color:var(--dsw-alias-label-primary);animation:none}}'
    ].join("\n");

    /**
     * Browser plugin body: inject the shimmer stylesheet for the lifetime of
     * this plugin's fiber, removing it again on stop / update.
     */
    function apply(ctx) {
      ctx.effect(() => {
        if (typeof document === "undefined") return;
        const tag = document.createElement("style");
        tag.dataset.plugin = "dsh-shimmer-plugin";
        tag.dataset.pluginCss = "dsh-shimmer-plugin/style.css";
        tag.textContent = CSS;
        document.head.appendChild(tag);
        return () => tag.remove();
      }, "dsh-shimmer-plugin: stylesheet");
    }

    exports.apply = apply;
    return module.exports;
  }
});
