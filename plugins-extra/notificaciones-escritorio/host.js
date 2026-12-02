// ============================================================================
// Notificaciones de escritorio — MITAD HOST (proceso de DSH)
// Plugin dinámico de Cordis. Este archivo es el cuerpo de la función que
// devuelve el plugin Host: `return { apply(ctx) { ... } }`.
//
// Qué hace:
//  - Detecta eventos de fin de tarea y los encola como notificaciones.
//  - El Client (navegador) las recoge sondeando 'ntfy.drain' (no existe push
//    Host→Client, así que el navegador sondea cada ~1,2 s).
//
// Tipos de notificación generados:
//  - task       ✅ Tarea terminada        (agente running → idle)
//  - error      ⚠️ Error del agente
//  - workflow   🔁 Workflow terminado
//  - subagent   🤖 Subagente terminó
//  - job        ⚙️ Trabajo en segundo plano terminado
// ============================================================================
return {
  apply(ctx) {
    // Cola acotada de notificaciones pendientes (JSON plano, sin objetos vivos).
    const queue = []
    const MAX_QUEUE = 100
    const push = (item) => {
      queue.push(Object.assign({ ts: Date.now() }, item))
      if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE)
    }

    // Identificar la sesión dueña del plugin para filtrar eventos de otros agentes.
    // Si no se puede capturar (currentInitiator undefined), se notifica para todos.
    let myId = null
    let myStatus = null
    const agents = ctx.get('agents')
    if (agents !== undefined && typeof agents.currentInitiator === 'function') {
      const me = agents.currentInitiator()
      if (me && me.id) {
        myId = me.id
        myStatus = me.status || null
      }
    }
    const isMine = (agent) => !myId || !agent || agent.id === myId

    // El Client sondea este método. IMPORTANTE: devolver una COPIA (splice),
    // nunca la referencia a la cola vaciada antes de serializar (bug clásico:
    // el Client recibía [] siempre).
    harness.handle('ntfy.drain', () => {
      return queue.splice(0, queue.length)
    })

    // Tarea terminada: transición running -> idle del agente.
    const statuses = new Map()
    if (myId && myStatus) statuses.set(myId, myStatus)
    ctx.on('agent/status', (payload) => {
      if (!payload || !payload.agent) return
      if (!isMine(payload.agent)) return
      const prev = statuses.get(payload.agent.id)
      statuses.set(payload.agent.id, payload.status)
      if (payload.status === 'idle' && prev === 'running') {
        push({ kind: 'task', title: '✅ Tarea terminada', body: 'El agente terminó de responder.' })
      }
    })

    // Error del agente.
    ctx.on('agent/error', (payload) => {
      if (!payload || !payload.agent) return
      if (!isMine(payload.agent)) return
      const where = 'Turno ' + payload.turn + ', paso ' + payload.step
      const detail = payload.error === undefined || payload.error === null
        ? 'sin detalle'
        : (typeof payload.error === 'string' ? payload.error : String(payload.error))
      push({ kind: 'error', title: '⚠️ Error del agente', body: where + ': ' + detail })
    })

    // Workflow terminado.
    ctx.on('workflow/end', (info, result) => {
      const name = info && info.meta && typeof info.meta.name === 'string' && info.meta.name
        ? info.meta.name
        : (info && info.id ? String(info.id) : 'Workflow')
      const reason = result && result.stopReason ? String(result.stopReason) : 'terminado'
      const err = result && result.error ? ' — ' + String(result.error) : ''
      push({ kind: 'workflow', title: '🔁 Workflow terminado', body: name + ': ' + reason + err })
    })

    // Subagente terminado.
    ctx.on('subagent/end', (info) => {
      if (!info) return
      const provider = typeof info.provider === 'string' && info.provider ? info.provider : 'Subagente'
      const reason = info.stopReason ? String(info.stopReason) : 'terminado'
      push({ kind: 'subagent', title: '🤖 Subagente terminó', body: provider + ': ' + reason })
    })

    // Trabajos en segundo plano terminados (solo de nuestra sesión).
    const jobs = ctx.get('jobs')
    if (jobs !== undefined && typeof jobs.onJobDone === 'function') {
      ctx.effect(() => jobs.onJobDone((snapshot, owner) => {
        if (owner && myId && owner.id !== myId) return
        if (!snapshot) return
        const label = snapshot.label || String(snapshot.id || 'Trabajo')
        const status = snapshot.status ? String(snapshot.status) : 'finalizado'
        push({ kind: 'job', title: '⚙️ Trabajo terminado', body: label + ' — ' + status })
      }))
    }
  },
}
