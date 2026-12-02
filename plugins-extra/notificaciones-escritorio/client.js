// ============================================================================
// Notificaciones de escritorio — MITAD CLIENT (navegador)
// Plugin dinámico de Cordis. Cuerpo de la función que devuelve el plugin Client:
// `return { inject: ['timer'], apply(ctx) { ... } }`.
//
// Qué hace:
//  - Sondea el Host ('ntfy.drain') cada ~1,2 s y muestra lo que encuentre.
//  - Notificación de escritorio real con la API Notification del navegador
//    (probada con `typeof window` para ser segura en el sandbox).
//  - Toast de respaldo en pantalla (esquina inferior derecha, vía shell.overlay)
//    por si la API de escritorio no está disponible o el permiso está denegado.
//  - Tarjeta en el Run card (tool.view.cordis) con el estado del permiso y el
//    botón "Permitir notificaciones".
// ============================================================================
return {
  inject: ['timer'],
  apply(ctx) {
    // ---------- store local mínimo (JSON plano, sin objetos vivos) ----------
    const store = { toasts: [], shown: 0, permission: 'default' }
    const listeners = new Set()
    const emit = () => { listeners.forEach((fn) => { try { fn() } catch (e) {} }) }
    const subscribe = (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } }
    const snapshot = () => ({ toasts: store.toasts, shown: store.shown, permission: store.permission })
    const setPermission = (p) => { if (store.permission !== p) { store.permission = p; emit() } }
    const pushToast = (item) => {
      store.toasts = store.toasts.concat(item).slice(-5)
      store.shown += 1
      emit()
    }
    const removeToast = (id) => {
      store.toasts = store.toasts.filter((t) => t.id !== id)
      emit()
    }

    // ---------- API Notification del navegador (sonda segura) ----------
    const hasWindow = typeof window !== 'undefined'
    const NotificationCtor = hasWindow && typeof window.Notification !== 'undefined' ? window.Notification : undefined
    if (NotificationCtor) {
      setPermission(typeof NotificationCtor.permission === 'string' ? NotificationCtor.permission : 'unsupported')
    }

    const requestPermission = () => {
      if (!NotificationCtor) return Promise.resolve('unsupported')
      if (NotificationCtor.permission === 'granted') return Promise.resolve('granted')
      if (NotificationCtor.permission === 'denied') return Promise.resolve('denied')
      try {
        const p = NotificationCtor.requestPermission()
        if (p && typeof p.then === 'function') return p
        return new Promise((resolve) => {
          NotificationCtor.requestPermission((r) => resolve(r))
        })
      } catch (e) {
        return Promise.resolve('denied')
      }
    }

    const showDesktop = (item) => {
      if (!NotificationCtor || NotificationCtor.permission !== 'granted') return false
      try {
        const n = new NotificationCtor(item.title, {
          body: item.body,
          tag: 'dsh-ntfy-' + item.kind,
        })
        if (hasWindow && typeof window.focus === 'function') {
          n.onclick = () => { try { window.focus() } catch (e) {} }
        }
        return true
      } catch (e) {
        console.error('notification failed', e)
        return false
      }
    }

    const handleItem = (item) => {
      try {
        if (!item || typeof item.title !== 'string') return
        const toast = {
          id: String(item.ts) + '-' + item.kind,
          kind: item.kind,
          title: item.title,
          body: typeof item.body === 'string' ? item.body : '',
        }
        showDesktop(toast)
        pushToast(toast)
        if (typeof ctx.timeout === 'function') {
          ctx.timeout(() => removeToast(toast.id), 8000)
        }
        console.log('[ntfy] mostrada', toast.kind)
      } catch (e) {
        console.error('[ntfy] handleItem error', e)
      }
    }

    const poll = () => {
      host.call('ntfy.drain').then((items) => {
        let arr = null
        if (Array.isArray(items)) arr = items
        else if (items && typeof items === 'object' && Array.isArray(items.value)) arr = items.value
        if (arr) arr.forEach(handleItem)
      }).catch((e) => console.error('drain failed', e))
    }

    // ---------- UI: toasts de respaldo y tarjeta del Run ----------
    const ToastStack = () => {
      const [snap, setSnap] = React.useState(snapshot)
      React.useEffect(() => subscribe(() => setSnap(snapshot())), [])
      if (snap.toasts.length === 0) return null
      return React.createElement('div', { className: 'ntfy-stack' },
        snap.toasts.map((t) => React.createElement('div', { key: t.id, className: 'ntfy-toast ntfy-toast-' + t.kind },
          React.createElement('div', { className: 'ntfy-toast-title' }, t.title),
          React.createElement('div', { className: 'ntfy-toast-body' }, t.body),
          React.createElement('button', { className: 'ntfy-toast-close', onClick: () => removeToast(t.id) }, '×'),
        )))
    }

    const RunCard = () => {
      const [snap, setSnap] = React.useState(snapshot)
      React.useEffect(() => subscribe(() => setSnap(snapshot())), [])
      const labels = { granted: '✅ Permitidas', denied: '⛔ Denegadas', default: '⏳ Sin decidir', unsupported: '🚫 No soportado' }
      const perm = labels[snap.permission] || String(snap.permission)
      const ask = () => { requestPermission().then((r) => setPermission(r)) }
      return React.createElement('div', { className: 'ntfy-card' },
        React.createElement('div', { className: 'ntfy-card-title' }, '🔔 Notificaciones de escritorio'),
        React.createElement('div', { className: 'ntfy-card-line' }, 'Permiso: ', perm, ' · Notificaciones mostradas: ', String(snap.shown)),
        (snap.permission === 'default' || snap.permission === 'unsupported')
          ? React.createElement('button', { className: 'ntfy-card-btn', onClick: ask }, 'Permitir notificaciones')
          : null,
      )
    }

    const slots = ctx.get('slots')
    if (slots !== undefined) {
      slots.inject('shell.overlay', () => slots.register(
        { name: 'shell.overlay', id: 'ntfy-toasts', order: 2000 },
        () => React.createElement(ToastStack, null),
      ))
      slots.inject('tool.view.cordis', () => slots.register(
        { name: 'tool.view.cordis', key: 'self' },
        () => React.createElement(RunCard, null),
      ))
    }

    poll()
    ctx.interval(poll, 1200)
    styles.insert('.ntfy-stack{position:fixed;right:16px;bottom:16px;z-index:9999;display:flex;flex-direction:column;gap:8px;pointer-events:none;max-width:340px}.ntfy-toast{pointer-events:auto;background:#1e2430;color:#e8ecf4;border:1px solid #38415a;border-left:4px solid #4f7cff;border-radius:10px;padding:10px 12px;box-shadow:0 6px 18px rgba(0,0,0,.35);display:flex;gap:8px;align-items:flex-start}.ntfy-toast-error{border-left-color:#ff5f5f}.ntfy-toast-workflow{border-left-color:#ffb454}.ntfy-toast-subagent{border-left-color:#c678dd}.ntfy-toast-job{border-left-color:#98c379}.ntfy-toast-title{font-weight:600}.ntfy-toast-body{color:#aab2c5;font-size:12px}.ntfy-toast-close{background:none;border:none;color:#aab2c5;cursor:pointer;font-size:14px;margin-left:auto;padding:0 2px}.ntfy-card{font-size:13px;line-height:1.5}.ntfy-card-title{font-weight:600;margin-bottom:4px}.ntfy-card-line{color:#aab2c5}.ntfy-card-btn{margin-top:6px;padding:4px 10px;border-radius:6px;border:1px solid #38415a;background:#2a3247;color:#e8ecf4;cursor:pointer}')
  },
}
