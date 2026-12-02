/* ============================================================================
   90-app.js — Fase 6 · Motor de interacción de Wellora
   Un único IIFE, sin dependencias, sin frameworks ni CDNs.
   Implementa EXACTAMENTE los hooks de CONTRACT §3:
     §3.1 revelado con IntersectionObserver + stagger de 70 ms (off con reduced-motion)
     §3.4 navegación móvil (hidden, aria-expanded, aria-label, body.nav-open, Escape,
          overlay, clic en link y devolución del foco)
     §3.5 carril del blog (solo si .rail-prev / .rail-next existen)
     §3.6 validación real del formulario (aria-invalid, mensajes, botón deshabilitado)
     §3.7 acordeón de FAQ sobre <details>
   Y scroll suave para enlaces internos, respetando prefers-reduced-motion, más
   la pausa de la deriva decorativa cuando el hero o el CTA salen del viewport
   (SPEC §4). Todo es defensivo: si un elemento no existe, el módulo se salta y
   la página sigue completa y usable con JS desactivado.
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------- ayudas -- */

  function prefersReducedMotion() {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  /** Ejecuta un módulo sin que un fallo aislado rompa el resto de la página. */
  function safely(init) {
    try {
      init();
    } catch (err) {
      if (window.console && typeof window.console.warn === 'function') {
        window.console.warn('[wellora] módulo omitido:', err);
      }
    }
  }

  /* ------------------------------------------- §3.1 · Revelado por scroll -- */

  function safelyInitReveal() {
    var groups = document.querySelectorAll('.js-reveal-group');
    var singles = document.querySelectorAll('.js-reveal');
    if (!groups.length && !singles.length) return;

    // Con reduced-motion el estado final ya lo fija 05-base.css: todo visible,
    // sin transición y sin observers.
    if (prefersReducedMotion() || typeof window.IntersectionObserver !== 'function') return;

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

    Array.prototype.forEach.call(groups, function (group) {
      var children = group.children;
      var step = 0;
      for (var i = 0; i < children.length; i += 1) {
        // Solo elementos: nodos de texto no admiten transitionDelay.
        if (children[i].nodeType === 1) {
          children[i].style.transitionDelay = (step * 70) + 'ms';
          step += 1;
        }
      }
      observer.observe(group);
    });

    Array.prototype.forEach.call(singles, function (el) {
      observer.observe(el);
    });
  }

  /* --------------- deriva decorativa fuera del viewport (SPEC §4, cierre) -- */

  function safelyInitDriftPause() {
    var heroClouds = document.querySelector('.hero-clouds');
    var ctaClouds = document.querySelector('.cta-clouds');
    var layers = [];
    if (heroClouds) layers.push(heroClouds);
    if (ctaClouds) layers.push(ctaClouds);
    if (!layers.length || typeof window.IntersectionObserver !== 'function') return;

    // SPEC §4 pide no dejar animaciones continuas fuera del viewport: cuando la
    // capa de nubes sale de pantalla se pausa su deriva (solo `transform`).
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        entry.target.classList.toggle('is-paused', !entry.isIntersecting);
      });
    }, { threshold: 0 });

    layers.forEach(function (layer) {
      observer.observe(layer);
    });
  }

  /* ------------------------------------------------ §3.4 · Navegación móvil -- */

  function safelyInitNav() {
    var toggle = document.querySelector('.nav-toggle');
    if (!toggle) return;

    var nav = document.getElementById('mobile-nav');

    function setLabel(open) {
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    }

    function openNav() {
      if (!nav) return;
      nav.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      document.body.classList.add('nav-open');
      setLabel(true);
    }

    function closeNav() {
      if (nav) nav.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('nav-open');
      setLabel(false);
    }

    function isOpen() {
      return !!nav && nav.hidden === false;
    }

    toggle.addEventListener('click', function () {
      if (isOpen()) closeNav();
      else openNav();
    });

    if (nav) {
      // Clic en un link del drawer: cierra el menú sin secuestrar la navegación.
      nav.addEventListener('click', function (event) {
        var target = event.target;
        if (target && target.closest && target.closest('a[href]')) closeNav();
      });
    }

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || !isOpen()) return;
      closeNav();
      toggle.focus();
    });

    // Al cruzar el breakpoint de desktop (1024px, el mismo que usa
    // 14-hero.css para ocultar el botón y 35-mid2.css para el carril) el
    // drawer deja de tener sentido. Cierre (QA M4): antes era 768px y en la
    // franja 768–1023px el panel se cerraba sin devolver el foco al botón.
    if (typeof window.matchMedia === 'function') {
      var wide = window.matchMedia('(min-width: 1024px)');
      var onWide = function (event) {
        if (event.matches && isOpen()) closeNav();
      };
      if (typeof wide.addEventListener === 'function') wide.addEventListener('change', onWide);
      else if (typeof wide.addListener === 'function') wide.addListener(onWide);
    }
  }

  /* ---------------------------------------- scroll suave (enlaces internos) -- */

  function safelyInitSmoothScroll() {
    document.addEventListener('click', function (event) {
      var node = event.target;
      var anchor = node && node.closest ? node.closest('a[href]') : null;
      if (!anchor || anchor.hasAttribute('download')) return;

      var href = anchor.getAttribute('href');
      if (!href || href.charAt(0) !== '#' || href === '#') return;

      var target = document.getElementById(href.slice(1));
      if (!target) return;

      event.preventDefault();
      var reduced = prefersReducedMotion();

      // El target puede venir de un <details> recién abierto: dejamos que el
      // layout se asiente antes de medir su posición.
      window.setTimeout(function () {
        target.scrollIntoView({
          behavior: reduced ? 'auto' : 'smooth',
          block: 'start'
        });
      }, reduced ? 0 : 20);

      if (window.history && typeof window.history.pushState === 'function') {
        window.history.pushState(null, '', href);
      }
    });
  }

  /* --------------------------------------------------- §3.5 · Carril blog -- */

  function safelyInitRail() {
    var rail = document.querySelector('.blog-rail');
    var prev = document.querySelector('.rail-prev');
    var next = document.querySelector('.rail-next');
    if (!rail || (!prev && !next)) return;

    var STEP = 340; /* ancho de card de escritorio (--rail-card-w) */

    /* Los botones son honestos: cada uno se oculta cuando ya no queda recorrido
       en su dirección. Antes ambos quedaban visibles a 1024px, donde el carril
       sólo tiene 36px de recorrido, así que «anterior» no hacía nada. */
    function syncButtons() {
      var max = rail.scrollWidth - rail.clientWidth;
      if (prev) prev.hidden = rail.scrollLeft <= 1;
      if (next) next.hidden = max <= 1 || rail.scrollLeft >= max - 1;
    }

    function bind(button, direction) {
      if (!button) return;
      button.addEventListener('click', function () {
        var amount = direction * STEP;
        var behavior = prefersReducedMotion() ? 'auto' : 'smooth';
        if (typeof rail.scrollBy === 'function') {
          rail.scrollBy({ left: amount, behavior: behavior });
        } else {
          rail.scrollLeft += amount;
        }
      });
    }

    bind(prev, -1);
    bind(next, 1);

    rail.addEventListener('scroll', syncButtons, { passive: true });
    window.addEventListener('resize', syncButtons);
    window.addEventListener('load', syncButtons);
    syncButtons();
  }

  /* ----------------------------------------------- §3.6 · Newsletter form -- */

  function safelyInitNewsletter() {
    var form = document.querySelector('.newsletter-form');
    var input = document.getElementById('newsletter-email');
    var msg = document.getElementById('newsletter-msg');
    if (!form || !input) return;

    var button = form.querySelector('button[type="submit"]');
    var resetLabel = button ? button.textContent : '';
    var timer = null;

    function setState(state) {
      if (!msg) return;
      if (state) msg.setAttribute('data-state', state);
      else msg.removeAttribute('data-state');
    }

    function setInvalid(invalid) {
      if (invalid) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }

    function endPending() {
      if (!button) return;
      button.removeAttribute('aria-busy');
      button.removeAttribute('aria-disabled');
      button.textContent = resetLabel;
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();

      var value = typeof input.value === 'string' ? input.value.trim() : '';
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }

      var valid = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(value);
      if (!valid) {
        endPending();
        setInvalid(true);
        setState('error');
        if (msg) msg.textContent = 'Please enter a valid email address.';
        input.focus();
        return;
      }

      // Éxito simulado (no hay backend): bloquea el botón mientras "envía".
      setInvalid(false);
      setState('');
      if (msg) msg.textContent = '';
      if (button) {
        button.setAttribute('aria-busy', 'true');
        button.setAttribute('aria-disabled', 'true');
        button.textContent = 'Subscribing…';
      }

      timer = window.setTimeout(function () {
        timer = null;
        endPending();
        setInvalid(false);
        setState('success');
        if (msg) msg.textContent = "Thanks — you're on the list. (Demo)";
        input.value = '';
      }, 900);
    });

    input.addEventListener('input', function () {
      if (input.getAttribute('aria-invalid') !== 'true') return;
      setInvalid(false);
      setState('');
      if (msg) msg.textContent = '';
    });

    form.addEventListener('reset', function () {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      endPending();
      setInvalid(false);
      setState('');
      if (msg) msg.textContent = '';
    });
  }

  /* ----------------------------------------------------- §3.7 · FAQ acordeón -- */

  function safelyInitFaq() {
    var items = document.querySelectorAll('.faq-item');
    if (!items.length) return;

    // Solo uno abierto a la vez. La apertura por teclado del elemento activo
    // nunca se interrumpe: solo se cierran sus hermanos.
    Array.prototype.forEach.call(items, function (item) {
      item.addEventListener('toggle', function () {
        if (!item.open) return;
        Array.prototype.forEach.call(items, function (other) {
          if (other !== item && other.open) other.open = false;
        });
      });
    });

    // Sin estado inicial forzado: SPEC §2/S9 pide las respuestas colapsadas por
    // defecto, y así el estado con JS coincide con el de sin JS, donde ningún
    // <details> lleva `open`. (Antes el JS abría el primero al cargar, de modo
    // que el primer clic del usuario lo cerraba en vez de abrirlo: verificado en
    // Chrome, al cargar quedaba 1 abierto y el clic lo dejaba en 0, mientras que
    // los otros cuatro sí abrían.)
  }

  /* --------------------------------------------------------------- arranque -- */

  function boot() {
    // De "no-js" a "js": el revelado solo puede ocultar nada si hay JS.
    document.documentElement.classList.remove('no-js');
    document.documentElement.classList.add('js');

    safely(safelyInitReveal);
    safely(safelyInitDriftPause);
    safely(safelyInitNav);
    safely(safelyInitSmoothScroll);
    safely(safelyInitRail);
    safely(safelyInitNewsletter);
    safely(safelyInitFaq);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
