// dsh-plugin-confetti — browser half.
//
// This file is served verbatim at `/plugins/dsh-plugin-confetti/client.js` and
// executed by the client module system as a classic script. It registers a
// factory whose materialized exports (`apply`, `inject`) are the Cordis client
// plugin the runner boots.
window.__ModuleLoader__.load({
  id: "dsh-plugin-confetti",
  factory: () => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const PLUGIN_ID = "dsh-plugin-confetti";

    const CSS = `
      .dsh-confetti-overlay {
        position: fixed;
        inset: 0;
        overflow: hidden;
        pointer-events: none;
        z-index: 2147483000;
      }
      .dsh-confetti-piece {
        position: absolute;
        top: -6%;
        will-change: transform, opacity;
        animation-name: dsh-confetti-fall;
        animation-timing-function: cubic-bezier(0.2, 0.6, 0.4, 1);
        animation-fill-mode: forwards;
      }
      @keyframes dsh-confetti-fall {
        0% {
          transform: translate3d(0, 0, 0) rotate3d(0, 0, 1, 0deg);
          opacity: 1;
        }
        100% {
          transform: translate3d(var(--dsh-confetti-dx, 0px), 118vh, 0) rotate3d(0, 0, 1, var(--dsh-confetti-rot, 540deg));
          opacity: 0;
        }
      }
    `;

    const COLORS = [
      "#ff4d6d", "#ff8c42", "#ffd166", "#06d6a0", "#4cc9f0",
      "#7b2ff7", "#f72585", "#38b000", "#ffb703", "#3a86ff"
    ];
    const ARIA_NAMES = ["new session", "新建会话"];
    const TEXTS = ["new session", "新会话", "新建会话"];

    // Whether a click landed on a New Session control. The sidebar renders two
    // such controls (the dedicated button and, when wide, the brand row); both
    // carry aria-label "New session" (locale-localized) and call startSession().
    function isNewSessionTarget(target) {
      if (!target) return false;
      const el = typeof target.closest === "function" ? target.closest("button") : null;
      if (!el) return false;
      const aria = (el.getAttribute("aria-label") || "").trim().toLowerCase();
      if (ARIA_NAMES.indexOf(aria) !== -1) return true;
      const text = (el.textContent || "").trim().toLowerCase();
      if (TEXTS.indexOf(text) !== -1) return true;
      return false;
    }

    // Required service: the Cordis timer mixin (ctx.timeout).
    const inject = ["timer"];

    function apply(ctx) {
      // Global confetti styles, owned for exactly this plugin run.
      ctx.effect(() => {
        const style = document.createElement("style");
        style.dataset.plugin = PLUGIN_ID;
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => style.remove();
      }, "dsh-plugin-confetti: styles");

      // Full-screen, click-through confetti layer.
      const overlay = document.createElement("div");
      overlay.className = "dsh-confetti-overlay";
      overlay.setAttribute("aria-hidden", "true");
      document.body.appendChild(overlay);
      ctx.effect(() => () => overlay.remove(), "dsh-plugin-confetti: overlay");

      function fire() {
        const count = 150 + Math.floor(Math.random() * 60);
        const burst = [];
        for (let i = 0; i < count; i++) {
          const piece = document.createElement("span");
          piece.className = "dsh-confetti-piece";
          piece.style.left = (Math.random() * 100) + "%";
          piece.style.width = (Math.random() > 0.8 ? 5 : 7) + "px";
          piece.style.height = (Math.random() > 0.8 ? 15 : 9) + "px";
          piece.style.backgroundColor = COLORS[(Math.random() * COLORS.length) | 0];
          piece.style.borderRadius = Math.random() < 0.16 ? "50%" : "1px";
          piece.style.setProperty("--dsh-confetti-dx", ((Math.random() * 2 - 1) * 150) + "px");
          piece.style.setProperty("--dsh-confetti-rot", ((Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 720)) + "deg");
          piece.style.animationDuration = (1.7 + Math.random() * 2.3) + "s";
          piece.style.animationDelay = (Math.random() * 0.5) + "s";
          burst.push(piece);
          overlay.appendChild(piece);
        }
        // Remove this burst's pieces after they have fallen and faded.
        ctx.timeout(() => {
          for (const piece of burst) piece.remove();
        }, 5200);
      }

      const onClick = (event) => {
        if (isNewSessionTarget(event.target)) fire();
      };
      document.addEventListener("click", onClick, true);
      ctx.effect(() => () => document.removeEventListener("click", onClick, true), "dsh-plugin-confetti: click");
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  }
});
