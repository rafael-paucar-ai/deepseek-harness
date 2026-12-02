/**
 * dsh-notify-center — mitad Host (se ejecuta dentro del proceso de `dsh web`).
 *
 * Responsabilidad: convertir los eventos de "fin de tarea" del harness en una
 * lista de notificaciones **única para todo el proceso**, y servirla por HTTP
 * para que cualquier pestaña y cualquier sesión de la GUI pueda leerla.
 *
 * Diseño (y por qué):
 *
 * 1. **Cola compartida, lectura no destructiva.** El Host guarda un registro
 *    append-only con ids crecientes (`id`) y el navegador pide
 *    `GET /notify/list?since=<id>`. Cada pestaña avanza su propio cursor, así que
 *    un aviso NO se lo lleva la primera sesión que pregunta: todas las sesiones
 *    abiertas ven el mismo aviso. (El patrón alternativo —`drain` que vacía la
 *    cola— rompería justamente el requisito de "visible en cada sesión".)
 *
 * 2. **Identidad de sesión en cada aviso.** Cada notificación lleva la sesión de
 *    origen (id, título real del log vía el servicio `sessionTitle`, workspace y
 *    cwd), para que el panel pueda decir QUÉ sesión terminó la tarea.
 *
 * 3. **Contexto útil, no solo "terminó".** Al pasar a `idle` se lee la cola del
 *    log de la sesión para adjuntar el motivo real de fin de turno
 *    (`completed` | `aborted` | `blocked` | `max-tokens` | `error`), la duración
 *    del turno y un extracto del último mensaje del asistente.
 *
 * 4. **Persistencia best-effort.** El registro se vuelca en
 *    `$DSH_HOME/notify-center/log.json` para que el historial sobreviva al
 *    reinicio del proceso. Cualquier fallo de disco se ignora: nunca puede tumbar
 *    el plugin ni el arranque.
 *
 * 5. **Sin servicios @Remote nuevos.** Igual que otros plugins de este repo, se
 *    usan rutas HTTP sobre `ctx.webServer` en vez de typert (que exigiría
 *    codegen del monorepo). Son rutas de solo-lectura local: el webserver es de
 *    loopback y no lleva autenticación propia.
 */
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

/** Nombre lógico del plugin (diagnóstico). */
const PLUGIN = "notify-center";
/** Rutas servidas al navegador. */
const ROUTE_LIST = "/notify/list";
const ROUTE_STATE = "/notify/state";
const ROUTE_CLEAR = "/notify/clear";
/** Tope del registro en memoria (y del fichero persistido). */
const MAX_ITEMS = 300;
/** Máximo de caracteres del extracto del asistente. */
const MAX_PREVIEW = 400;
/** Máximo de eventos del log que se recorren hacia atrás buscando el cierre. */
const SCAN_LIMIT = 400;
/** Retardo del volcado a disco (agrupa ráfagas de eventos). */
const SAVE_DEBOUNCE_MS = 400;
/** Ventana de reutilización del índice de workspaces en memoria. */
const WORKSPACE_CACHE_MS = 15_000;
/** Tope de elementos devueltos en una sola lectura. */
const MAX_LIMIT = 300;
/** Límite por defecto de una lectura. */
const DEFAULT_LIMIT = 200;

/** Texto seguro: nunca `undefined`/`null`, nunca un objeto. */
function text(value) {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

/** Identificador corto y legible de una sesión (`session-1b9a1c1b-...` → `1b9a1c1b`). */
function shortSessionId(id) {
  const raw = text(id);
  const match = /([0-9a-f]{8})/i.exec(raw);
  return match ? match[1] : raw.slice(0, 12);
}

/** Resumen de un error desconocido, sin arriesgar un `toString` que lance. */
function errorText(error) {
  try {
    if (error === undefined || error === null) return "sin detalle";
    if (typeof error === "string") return error;
    if (typeof error === "object") {
      const message = text(error.message);
      if (message) return message;
      const code = text(error.code);
      if (code) return code;
    }
    return String(error);
  } catch {
    return "error no representable";
  }
}

/** ¿Es un agente raíz (y no un subagente)? Se lee de la cabecera de sesión. */
function isRootAgent(agent) {
  try {
    const header = agent && agent.session && agent.session.header;
    if (!header) return true;
    if (header.parentSession) return false;
    if (header.origin === "subagent") return false;
    return true;
  } catch {
    return true;
  }
}

/** Cabecera de la sesión de un agente, sin lanzar. */
function headerOf(agent) {
  try {
    const header = agent && agent.session && agent.session.header;
    return header && typeof header === "object" ? header : undefined;
  } catch {
    return undefined;
  }
}

/** Extrae el texto de un mensaje del asistente (`Message.content`). */
function previewOf(message) {
  try {
    const content = message && message.content;
    if (!Array.isArray(content)) return "";
    const parts = [];
    for (const block of content) {
      if (block && typeof block === "object" && typeof block.text === "string" && block.text.trim()) {
        parts.push(block.text);
      }
    }
    const joined = parts.join(" ").replace(/\s+/g, " ").trim();
    return joined.length > MAX_PREVIEW ? `${joined.slice(0, MAX_PREVIEW - 1)}…` : joined;
  } catch {
    return "";
  }
}

/** Inicio del cuerpo del plugin. */
function apply(ctx) {
  const home = text(process.env.DSH_HOME) || join(homedir(), ".dsh");
  const logDir = join(home, "notify-center");
  const logPath = join(logDir, "log.json");

  const state = {
    /** Notificaciones en orden de llegada (la más reciente al final). */
    items: [],
    /** Siguiente id a asignar (monótono, nunca se reutiliza). */
    nextId: 1,
    /** Marca de arranque del plugin (diagnóstico). */
    startedAt: Date.now(),
    counters: {
      /** Eventos del harness observados, por tipo. */
      events: Object.create(null),
      statusTransitions: 0,
      tasks: 0,
      errors: 0,
      jobs: 0,
      workflows: 0,
      subagents: 0,
      listCalls: 0,
      stateCalls: 0,
      clearCalls: 0,
      served: 0,
      evicted: 0,
      rejected: 0,
    },
    persistence: { path: logPath, loaded: 0, savedAt: 0, error: null, dirty: false },
  };

  /** Último estado observado por agente, para detectar `running → idle`. */
  const lastStatus = new Map();
  /** Instante de inicio del turno en curso, por sesión. */
  const runningSince = new Map();

  /** Índice `cwd → título` del registro de workspaces (con caché por mtime). */
  let workspaceIndex = { at: 0, mtimeMs: -1, byPath: new Map() };

  let saveTimer;
  let disposed = false;

  // ---------------------------------------------------------------- utilidades

  const count = (key) => {
    state.counters.events[key] = (state.counters.events[key] || 0) + 1;
  };

  /** Título real de la sesión (servicio `sessionTitle`, autoridad del log). */
  function sessionTitleOf(agent) {
    try {
      const service = ctx.get("sessionTitle");
      const session = agent && agent.session;
      if (!service || typeof service.get !== "function" || !session) return "";
      const snapshot = service.get(session);
      const title = snapshot && typeof snapshot.title === "string" ? snapshot.title.trim() : "";
      return title;
    } catch {
      return "";
    }
  }

  /** Título del workspace dueño de un `cwd`, leído del registro durable. */
  function workspaceTitleFor(cwd) {
    const key = text(cwd);
    if (!key) return "";
    try {
      const file = join(home, "storages", "workspace.json");
      const stat = statSync(file);
      const stale = stat.mtimeMs !== workspaceIndex.mtimeMs || Date.now() - workspaceIndex.at > WORKSPACE_CACHE_MS;
      if (stale) {
        const parsed = JSON.parse(readFileSync(file, "utf8"));
        const table = parsed && parsed.tables && parsed.tables.workspaces;
        const byPath = new Map();
        if (table && typeof table === "object") {
          for (const entry of Object.values(table)) {
            if (entry && typeof entry.path === "string") {
              byPath.set(entry.path.toLowerCase(), text(entry.title));
            }
          }
        }
        workspaceIndex = { at: Date.now(), mtimeMs: stat.mtimeMs, byPath };
      }
    } catch {
      /* sin registro legible: se cae al nombre del directorio */
    }
    const found = workspaceIndex.byPath.get(key.toLowerCase());
    if (found) return found;
    return basename(key) || "";
  }

  /** Descriptor de la sesión de origen que viaja en cada notificación. */
  function sessionDescriptor(agent) {
    const header = headerOf(agent);
    const id = text(header && header.id);
    const cwd = text(header && header.cwd);
    const title = sessionTitleOf(agent);
    const workspace = workspaceTitleFor(cwd);
    const label = title || workspace || (cwd ? basename(cwd) : "") || shortSessionId(id) || "sesión desconocida";
    return { id, label, title, workspace, cwd };
  }

  /** Cierre del último turno en el log de la sesión: motivo + extracto. */
  function readSessionTail(agent) {
    const out = { reason: "", preview: "", interrupted: false, turn: undefined };
    try {
      const session = agent && agent.session;
      if (!session || typeof session.ownEvents !== "function") return out;
      const events = session.ownEvents();
      if (!Array.isArray(events) || events.length === 0) return out;
      const from = Math.max(0, events.length - SCAN_LIMIT);
      for (let index = events.length - 1; index >= from; index -= 1) {
        const event = events[index];
        if (!event || typeof event !== "object") continue;
        const data = event.data;
        if (!out.preview && event.type === "assistant/message" && data) {
          out.preview = previewOf(data.message);
          if (data.interrupted === true) out.interrupted = true;
          if (out.turn === undefined && typeof data.turn === "number") out.turn = data.turn;
        }
        if (!out.reason && event.type === "turn/end" && data) {
          const reason = data.reason;
          if (reason && typeof reason === "object" && typeof reason.kind === "string") out.reason = reason.kind;
          else out.reason = text(reason);
          if (out.turn === undefined && typeof data.turn === "number") out.turn = data.turn;
        }
        if (out.preview && out.reason) break;
      }
    } catch {
      /* log no disponible: la notificación sale sin contexto */
    }
    return out;
  }

  /** Frase corta en español para el motivo de fin de turno. */
  function reasonSummary(reason, interrupted) {
    switch (reason) {
      case "completed":
        return interrupted ? "El turno terminó con la respuesta interrumpida." : "El agente terminó de responder.";
      case "aborted":
        return "El turno se canceló antes de terminar.";
      case "blocked":
        return "El turno quedó bloqueado por un hook o por política.";
      case "max-tokens":
        return "Se agotó el presupuesto de tokens del turno.";
      case "error":
        return "El turno terminó con un error del modelo.";
      default:
        return reason ? `Fin de turno: ${reason}.` : "El agente terminó de responder.";
    }
  }

  // ------------------------------------------------------------- persistencia

  function loadLog() {
    try {
      const parsed = JSON.parse(readFileSync(logPath, "utf8"));
      const items = Array.isArray(parsed && parsed.items) ? parsed.items : [];
      const restored = [];
      let maxId = 0;
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const id = Number(item.id);
        if (!Number.isFinite(id) || id <= 0) continue;
        restored.push(item);
        if (id > maxId) maxId = id;
      }
      state.items = restored.slice(-MAX_ITEMS);
      state.nextId = Math.max(maxId + 1, 1);
      state.persistence.loaded = state.items.length;
    } catch (error) {
      if (error && error.code !== "ENOENT") state.persistence.error = errorText(error);
    }
  }

  function saveLog() {
    state.persistence.dirty = false;
    try {
      mkdirSync(logDir, { recursive: true });
      const payload = JSON.stringify({ version: 1, plugin: PLUGIN, items: state.items });
      const temporary = `${logPath}.tmp`;
      writeFileSync(temporary, payload, "utf8");
      renameSync(temporary, logPath);
      state.persistence.savedAt = Date.now();
      state.persistence.error = null;
    } catch (error) {
      state.persistence.error = errorText(error);
    }
  }

  function scheduleSave() {
    if (disposed) return;
    state.persistence.dirty = true;
    if (saveTimer !== undefined) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = undefined;
      saveLog();
    }, SAVE_DEBOUNCE_MS);
  }

  // ------------------------------------------------------------- notificaciones

  /** Añade una notificación al registro compartido y la devuelve. */
  function push(kind, title, fields) {
    const item = {
      id: state.nextId,
      ts: Date.now(),
      kind,
      title,
      session: fields.session || null,
      summary: text(fields.summary),
      detail: text(fields.detail),
      meta: fields.meta || {},
    };
    state.nextId += 1;
    state.items.push(item);
    if (state.items.length > MAX_ITEMS) {
      const overflow = state.items.length - MAX_ITEMS;
      state.items.splice(0, overflow);
      state.counters.evicted += overflow;
    }
    scheduleSave();
    return item;
  }

  // --------------------------------------------------------------- observadores

  // (1) Fin de tarea: transición `running → idle` de un agente raíz.
  ctx.on("agent/status", (payload) => {
    try {
      count("agent/status");
      state.counters.statusTransitions += 1;
      const agent = payload && payload.agent;
      const status = text(payload && payload.status);
      if (!agent || !status) return;
      const header = headerOf(agent);
      const sessionId = text(header && header.id) || text(agent.id);
      const previous = lastStatus.get(agent);
      lastStatus.set(agent, status);

      if (!isRootAgent(agent)) return;

      if (status === "running") {
        if (previous !== "running") runningSince.set(sessionId, Date.now());
        return;
      }
      if (status !== "idle") return;
      // `agent/status` solo se emite cuando cambia el estado y la creación de un
      // agente NO emite `idle`. Por tanto un `idle` observado sin `running` previo
      // significa que el turno terminó mientras el plugin aún no miraba (carga en
      // caliente); también es un fin de tarea legítimo, solo que sin duración.
      if (previous !== "running" && previous !== undefined) return;

      const startedAt = runningSince.get(sessionId);
      runningSince.delete(sessionId);
      const durationMs = typeof startedAt === "number" ? Math.max(0, Date.now() - startedAt) : undefined;
      const tail = readSessionTail(agent);
      const failed = tail.reason === "error";
      const title =
        tail.reason === "aborted"
          ? "⏹️ Tarea interrumpida"
          : tail.reason === "blocked"
            ? "🚧 Tarea bloqueada"
            : tail.reason === "max-tokens"
              ? "⚠️ Tarea cortada por límite de tokens"
              : failed
                ? "⚠️ Tarea terminada con error"
                : "✅ Tarea terminada";
      const item = push(failed ? "error" : "task", title, {
        session: sessionDescriptor(agent),
        summary: reasonSummary(tail.reason, tail.interrupted),
        detail: tail.preview,
        meta: {
          reason: tail.reason || "unknown",
          durationMs: durationMs === undefined ? null : durationMs,
          turn: tail.turn === undefined ? null : tail.turn,
          interrupted: tail.interrupted === true,
        },
      });
      if (failed) state.counters.errors += 1;
      else state.counters.tasks += 1;
      return item;
    } catch (error) {
      state.counters.rejected += 1;
      state.persistence.error = errorText(error);
      return undefined;
    }
  });

  // (2) Error explícito del agente (turno/paso).
  ctx.on("agent/error", (payload) => {
    try {
      count("agent/error");
      const agent = payload && payload.agent;
      if (!agent || !isRootAgent(agent)) return;
      state.counters.errors += 1;
      const where = [];
      if (payload && typeof payload.turn === "number") where.push(`turno ${payload.turn}`);
      if (payload && typeof payload.step === "number") where.push(`paso ${payload.step}`);
      push("error", "⚠️ Error del agente", {
        session: sessionDescriptor(agent),
        summary: `${where.length > 0 ? `${where.join(", ")}: ` : ""}${errorText(payload && payload.error)}`,
        meta: { reason: "agent-error" },
      });
    } catch {
      state.counters.rejected += 1;
    }
  });

  // (3) Workflows.
  ctx.on("workflow/end", (info, result) => {
    try {
      count("workflow/end");
      state.counters.workflows += 1;
      const name =
        info && info.meta && typeof info.meta.name === "string" && info.meta.name
          ? info.meta.name
          : info && info.id
            ? String(info.id)
            : "Workflow";
      const stopReason = text(result && result.stopReason) || "terminado";
      const failure = result && result.error ? ` — ${errorText(result.error)}` : "";
      push("workflow", "🔁 Workflow terminado", {
        session: null,
        summary: `${name} (${stopReason})${failure}`,
        meta: { reason: stopReason },
      });
    } catch {
      state.counters.rejected += 1;
    }
  });

  // (4) Subagentes.
  ctx.on("subagent/end", (info) => {
    try {
      count("subagent/end");
      state.counters.subagents += 1;
      if (!info) return;
      const provider = text(info.provider) || "Subagente";
      const stopReason = text(info.stopReason) || "terminado";
      const label = text(info.label) || text(info.childId) || "";
      push("subagent", "🤖 Subagente terminado", {
        session: null,
        summary: `${provider}${label ? ` (${label})` : ""} — ${stopReason}`,
        meta: { reason: stopReason },
      });
    } catch {
      state.counters.rejected += 1;
    }
  });

  // (5) Trabajos en segundo plano (servicio de jobs, si está compuesto). Igual
  // que el webserver, el servicio de jobs puede activarse más tarde.
  whenService("jobs", (jobsCtx) => {
    const jobs = serviceFrom(jobsCtx, "jobs");
    if (!jobs || typeof jobs.onJobDone !== "function") return;
    jobsCtx.effect(
      () =>
        jobs.onJobDone((snapshot, owner) => {
          try {
            count("jobs/onJobDone");
            if (owner && !isRootAgent(owner)) return;
            state.counters.jobs += 1;
            if (!snapshot) return;
            const label = text(snapshot.label) || text(snapshot.id) || "Trabajo";
            const status = text(snapshot.status) || "finalizado";
            push("job", "⚙️ Trabajo en segundo plano terminado", {
              session: owner ? sessionDescriptor(owner) : null,
              summary: `${label} — ${status}`,
              meta: { reason: status },
            });
          } catch {
            state.counters.rejected += 1;
          }
        }),
      "notify-center: trabajos en segundo plano",
    );
  });

  // -------------------------------------------------------------------- rutas

  /**
   * Engancha trabajo a un servicio que puede activarse **después** que este
   * plugin. Al arrancar, el Loader monta las filas del perfil sin orden de
   * dependencias garantizado y `ctx.get()` no espera a nadie: leer el servicio
   * en línea al aplicar hacía que, en un arranque real, `webServer` todavía no
   * existiera y el plugin quedara sin rutas (los eventos sí se registraban, así
   * que notificaba "a medias": todo se guardaba y nada llegaba al navegador).
   * `ctx.inject(deps, cb)` ejecuta el callback cuando el servicio existe y
   * deshace su registro si desaparece — el idioma que usan los plugins del
   * propio harness para exactamente este caso.
   */
  function whenService(name, setup) {
    if (ctx.get(name) !== undefined) {
      setup(ctx);
      return;
    }
    ctx.inject([name], setup);
  }

  /**
   * Resuelve un servicio desde el contexto propio o desde el que entrega
   * `ctx.inject`. En el contexto propio funciona `get()`; en el inyectado, el
   * idioma del harness es la propiedad (`webCtx.webServer`). Se prueban los dos
   * para no depender de cuál sea el contexto.
   */
  function serviceFrom(serviceCtx, name) {
    try {
      if (typeof serviceCtx.get === "function") {
        const viaGet = serviceCtx.get(name);
        if (viaGet !== undefined) return viaGet;
      }
    } catch {
      /* contexto sin `get`: se resuelve por propiedad */
    }
    try {
      return serviceCtx[name];
    } catch {
      return undefined;
    }
  }

  function sendJson(res, status, value) {
    const body = JSON.stringify(value);
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "content-length": Buffer.byteLength(body),
    });
    res.end(body);
  }

  function methodNotAllowed(res, allowed) {
    res.setHeader("allow", allowed);
    sendJson(res, 405, { error: "method-not-allowed", allowed });
  }

  /**
   * ¿El bundle de navegador quedó registrado en la tabla de módulos del cliente?
   * Es el diagnóstico que responde a "he instalado el plugin pero no veo la
   * campana": si `registered` es false, falta el reinicio de `dsh web`, porque
   * la lista de bundles se compone solo al arrancar.
   */
  function browserHalfStatus() {
    const id = "dsh-notify-center";
    try {
      const registry = ctx.get("clientModules");
      if (!registry || typeof registry.graph !== "function") return { available: false, id, registered: false };
      const graph = registry.graph();
      const rows = graph && Array.isArray(graph.entries) ? graph.entries : [];
      const row = rows.find((entry) => entry && entry.id === id);
      return {
        available: true,
        id,
        registered: row !== undefined,
        graphRev: text(graph && graph.rev),
        url: row ? text(row.url) : "",
        bundlePath: typeof registry.clientPath === "function" ? text(registry.clientPath(id)) : "",
        graphEntries: rows.length,
      };
    } catch (error) {
      return { available: false, id, registered: false, error: errorText(error) };
    }
  }

  /** Registra las tres rutas en el webserver ya disponible. */
  function registerRoutes(serverCtx) {
    const server = serviceFrom(serverCtx, "webServer");
    if (!server || typeof server.register !== "function") return;

    // Lectura incremental y NO destructiva: cada pestaña mantiene su cursor.
    serverCtx.effect(
      () =>
        server.register({
          kind: "exact",
          path: ROUTE_LIST,
          handler: (req, res) => {
            if (req.method !== "GET") {
              methodNotAllowed(res, "GET");
              return;
            }
            state.counters.listCalls += 1;
            let since = 0;
            let limit = DEFAULT_LIMIT;
            try {
              const url = new URL(String(req.url), "http://127.0.0.1");
              const rawSince = Number(url.searchParams.get("since"));
              if (Number.isFinite(rawSince) && rawSince > 0) since = Math.floor(rawSince);
              const rawLimit = Number(url.searchParams.get("limit"));
              if (Number.isFinite(rawLimit) && rawLimit > 0) limit = Math.min(Math.floor(rawLimit), MAX_LIMIT);
            } catch {
              /* parámetros ilegibles: se usan los valores por defecto */
            }
            const matching = [];
            for (const item of state.items) {
              if (item.id > since) matching.push(item);
            }
            const page = matching.length > limit ? matching.slice(matching.length - limit) : matching;
            const lastId = state.items.length > 0 ? state.items[state.items.length - 1].id : 0;
            state.counters.served += page.length;
            sendJson(res, 200, {
              plugin: PLUGIN,
              items: page,
              total: state.items.length,
              lastId,
              since,
              now: Date.now(),
            });
          },
        }),
      `notify-center: GET ${ROUTE_LIST}`,
    );

    // Diagnóstico (no consume nada).
    serverCtx.effect(
      () =>
        server.register({
          kind: "exact",
          path: ROUTE_STATE,
          handler: (req, res) => {
            if (req.method !== "GET") {
              methodNotAllowed(res, "GET");
              return;
            }
            state.counters.stateCalls += 1;
            sendJson(res, 200, {
              plugin: PLUGIN,
              version: 1,
              startedAt: state.startedAt,
              uptimeMs: Date.now() - state.startedAt,
              total: state.items.length,
              lastId: state.items.length > 0 ? state.items[state.items.length - 1].id : 0,
              counters: state.counters,
              persistence: {
                path: state.persistence.path,
                loaded: state.persistence.loaded,
                savedAt: state.persistence.savedAt,
                dirty: state.persistence.dirty,
                error: state.persistence.error,
              },
              workspacesIndexed: workspaceIndex.byPath.size,
              tracking: { sessions: runningSince.size, agents: lastStatus.size },
              browserHalf: browserHalfStatus(),
              tail: state.items.slice(-3),
            });
          },
        }),
      `notify-center: GET ${ROUTE_STATE}`,
    );

    // Vaciar el registro compartido (acción explícita del usuario desde el panel).
    serverCtx.effect(
      () =>
        server.register({
          kind: "exact",
          path: ROUTE_CLEAR,
          handler: (req, res) => {
            if (req.method !== "POST") {
              methodNotAllowed(res, "POST");
              return;
            }
            state.counters.clearCalls += 1;
            const removed = state.items.length;
            state.items = [];
            scheduleSave();
            sendJson(res, 200, { cleared: removed, lastId: state.nextId - 1 });
          },
        }),
      `notify-center: POST ${ROUTE_CLEAR}`,
    );
  }

  whenService("webServer", registerRoutes);

  // ------------------------------------------------------------------ arranque

  loadLog();

  ctx.effect(
    () => () => {
      disposed = true;
      if (saveTimer !== undefined) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
      }
      if (state.persistence.dirty) saveLog();
      runningSince.clear();
      lastStatus.clear();
    },
    "notify-center: limpieza",
  );

  // eslint-disable-next-line no-console -- arranque observable en la consola del host
  console.log(
    `[${PLUGIN}] activo — ${state.items.length} aviso(s) restaurado(s), rutas ${ROUTE_LIST} / ${ROUTE_STATE} / ${ROUTE_CLEAR}`,
  );
}

export { apply, PLUGIN as name };
