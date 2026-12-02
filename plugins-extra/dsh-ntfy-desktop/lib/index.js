/**
 * dsh-ntfy-desktop — Host half (runs in the dsh profile process).
 *
 * Escucha los eventos de fin de tarea del harness y encola notificaciones.
 * El Client (navegador) las recoge sondeando la ruta HTTP /ntfy/drain, servida
 * aquí mismo vía el servicio webServer (no existe push Host→Client; crear un
 * servicio @Remote nuevo exigiría typert codegen del monorepo).
 *
 * A diferencia del plugin dinámico, esta mitad se aplica al arrancar el perfil,
 * así que no puede filtrar por "la sesión que lo definió": notifica para todos
 * los agentes raíz del proceso (excluye subagentes, que ya avisan por
 * subagent/end).
 */
const name = "ntfy-desktop";

/** ¿Es un agente raíz (no un subagente)? Se lee de la cabecera de sesión. */
function isRootAgent(agent) {
  if (!agent) return false;
  try {
    const header = agent.session && agent.session.header;
    return !(header && header.parentSession);
  } catch (error) {
    return true;
  }
}

function apply(ctx) {
  const queue = [];
  const MAX_QUEUE = 100;
  const push = (item) => {
    queue.push(Object.assign({ ts: Date.now() }, item));
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
  };

  // Contadores para diagnóstico (se leen vía la ruta /ntfy/debug o la consola).
  const counters = {
    drainCalls: 0,
    drainItems: 0,
    agentStatusEvents: 0,
    idleNotifications: 0,
    agentErrors: 0,
    workflowEnds: 0,
    subagentEnds: 0,
    jobDones: 0,
  };

  // ---------- Tarea terminada: transición running -> idle ----------
  const statuses = new Map();
  ctx.on("agent/status", (payload) => {
    if (!payload || !payload.agent) return;
    counters.agentStatusEvents += 1;
    if (!isRootAgent(payload.agent)) return;
    const prev = statuses.get(payload.agent.id);
    statuses.set(payload.agent.id, payload.status);
    if (payload.status === "idle" && prev === "running") {
      counters.idleNotifications += 1;
      push({ kind: "task", title: "✅ Tarea terminada", body: "El agente terminó de responder." });
    }
  });

  // ---------- Error del agente ----------
  ctx.on("agent/error", (payload) => {
    if (!payload || !payload.agent) return;
    if (!isRootAgent(payload.agent)) return;
    counters.agentErrors += 1;
    const where = "Turno " + payload.turn + ", paso " + payload.step;
    const detail = payload.error === undefined || payload.error === null
      ? "sin detalle"
      : (typeof payload.error === "string" ? payload.error : String(payload.error));
    push({ kind: "error", title: "⚠️ Error del agente", body: where + ": " + detail });
  });

  // ---------- Workflow terminado ----------
  ctx.on("workflow/end", (info, result) => {
    counters.workflowEnds += 1;
    const wname = info && info.meta && typeof info.meta.name === "string" && info.meta.name
      ? info.meta.name
      : (info && info.id ? String(info.id) : "Workflow");
    const reason = result && result.stopReason ? String(result.stopReason) : "terminado";
    const err = result && result.error ? " — " + String(result.error) : "";
    push({ kind: "workflow", title: "🔁 Workflow terminado", body: wname + ": " + reason + err });
  });

  // ---------- Subagente terminado ----------
  ctx.on("subagent/end", (info) => {
    counters.subagentEnds += 1;
    if (!info) return;
    const provider = typeof info.provider === "string" && info.provider ? info.provider : "Subagente";
    const reason = info.stopReason ? String(info.stopReason) : "terminado";
    push({ kind: "subagent", title: "🤖 Subagente terminó", body: provider + ": " + reason });
  });

  // ---------- Trabajos en segundo plano ----------
  const jobs = ctx.get("jobs");
  if (jobs !== undefined && typeof jobs.onJobDone === "function") {
    ctx.effect(() => jobs.onJobDone((snapshot, owner) => {
      if (owner && !isRootAgent(owner)) return;
      counters.jobDones += 1;
      if (!snapshot) return;
      const label = snapshot.label || String(snapshot.id || "Trabajo");
      const status = snapshot.status ? String(snapshot.status) : "finalizado";
      push({ kind: "job", title: "⚙️ Trabajo terminado", body: label + " — " + status });
    }));
  }

  // ---------- Ruta HTTP: el navegador sondea la cola ----------
  const webServer = ctx.get("webServer");
  if (webServer !== undefined && typeof webServer.register === "function") {
    ctx.effect(() => webServer.register({
      kind: "exact",
      path: "/ntfy/drain",
      handler: (req, res) => {
        counters.drainCalls += 1;
        const out = queue.splice(0, queue.length); // copia: vaciar la cola
        counters.drainItems += out.length;
        res.writeHead(200, {
          "content-type": "application/json",
          "cache-control": "no-store",
        });
        res.end(JSON.stringify(out));
      },
    }));
    // Ruta de diagnóstico (estado, sin consumir la cola).
    ctx.effect(() => webServer.register({
      kind: "exact",
      path: "/ntfy/debug",
      handler: (req, res) => {
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify({
          counters,
          queueLength: queue.length,
          queueTail: queue.slice(-5),
        }));
      },
    }));
  }
}

export { apply, name };
