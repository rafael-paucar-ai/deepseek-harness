/**
 * smoke-test.cjs — prueba funcional de `dsh-notify-center` sin navegador y sin
 * servidor:
 *
 *   node smoke-test.cjs
 *
 * Cubre tres cosas que de otro modo solo se comprobarían a mano:
 *
 *   A. Mitad Host: eventos de fin de tarea → notificación con sesión, motivo,
 *      duración y extracto; rutas /notify/* (lectura incremental, códigos de
 *      error, vaciado) y persistencia en disco.
 *   B. Mitad navegador: el bundle se carga como lo haría el shell, registra sus
 *      tres huecos, sondea el Host, distingue historial de aviso nuevo, pinta
 *      toast/panel, marca leído y limpia.
 *   C. Precondiciones de descubrimiento: el paquete resuelve desde el perfil
 *      `web`, declara `dsh.client.platform = "web"` y exporta un `./client`
 *      existente (exactamente lo que exige `dsh-client-modules`).
 *
 * No sustituye a la verificación en la GUI: el reinicio de `dsh web` y el
 * refresco de la página siguen siendo necesarios (ver README).
 */
const assert = require("node:assert/strict");
const { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { tmpdir } = require("node:os");
const { dirname, join } = require("node:path");
const { pathToFileURL } = require("node:url");
const vm = require("node:vm");

const HERE = __dirname;

let passed = 0;
const failures = [];

async function check(name, body) {
  try {
    await body();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
    console.log(`  FAIL ${name}\n       ${error.message}`);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ====================================================================== *
 * A. Mitad Host
 * ====================================================================== */

async function hostTests() {
  console.log("\nA. Mitad Host");

  const home = mkdtempSync(join(tmpdir(), "dnc-home-"));
  const previousHome = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  mkdirSync(join(home, "storages"), { recursive: true });
  writeFileSync(
    join(home, "storages", "workspace.json"),
    JSON.stringify({
      unit: { name: "workspace", version: 2 },
      tables: { workspaces: { w1: { path: "C:\\proj\\dsh-testing", title: "dsh-testing" } } },
    }),
  );

  const routes = new Map();
  const listeners = new Map();
  const cleanups = [];
  let jobCallback;

  const webServer = {
    register(route) {
      routes.set(route.path, route);
      return () => routes.delete(route.path);
    },
  };
  const titleService = { get: () => ({ title: "Informe de clima" }) };
  const clientRegistry = {
    clientPath: () => join(HERE, "lib", "client.js"),
    graph: () => ({ rev: "deadbeefcafe", entries: [{ id: "otro-plugin" }] }),
  };
  const jobsService = {
    onJobDone(callback) {
      jobCallback = callback;
      return () => {
        jobCallback = undefined;
      };
    },
  };

  const ctx = {
    on(type, callback) {
      listeners.set(type, callback);
    },
    effect(callback) {
      const dispose = callback();
      if (typeof dispose === "function") cleanups.push(dispose);
      return dispose;
    },
    get(name) {
      if (name === "webServer") return webServer;
      if (name === "jobs") return jobsService;
      if (name === "sessionTitle") return titleService;
      if (name === "clientModules") return clientRegistry;
      return undefined;
    },
    inject(deps) {
      // Esta composición aporta todos los servicios desde el principio: si el
      // plugin espera por alguno, es que la vía rápida no está funcionando.
      throw new Error(`la prueba no esperaba esperar por: ${deps.join(", ")}`);
    },
  };

  const host = await import(pathToFileURL(join(HERE, "lib", "index.js")).href);
  assert.equal(typeof host.apply, "function", "el paquete debe exportar apply");
  assert.equal(host.name, "notify-center");

  // Silenciar el arranque del plugin durante la prueba.
  const realLog = console.log;
  console.log = () => {};
  host.apply(ctx);
  console.log = realLog;

  const call = (path, method = "GET", url) => {
    const route = routes.get(path);
    assert.ok(route, `ruta no registrada: ${path}`);
    let status;
    let body = "";
    const headers = {};
    const res = {
      writeHead(code, extra) {
        status = code;
        Object.assign(headers, extra || {});
      },
      setHeader(key, value) {
        headers[key] = value;
      },
      end(chunk) {
        if (chunk !== undefined) body += chunk;
      },
    };
    route.handler({ method, url: url === undefined ? path : url }, res);
    return { status, headers, body, json: body ? JSON.parse(body) : undefined };
  };

  const log = [
    { type: "step/start", data: { turn: 4, step: 3 } },
    { type: "tool/result", data: { turn: 4, step: 3, message: { role: "user", content: [] } } },
    { type: "turn/end", data: { turn: 4, reason: { kind: "completed" } } },
    {
      type: "assistant/message",
      data: {
        turn: 4,
        step: 3,
        message: { role: "assistant", content: [{ type: "text", text: "Listo: el informe quedó en informe.html" }] },
      },
    },
  ];
  const rootAgent = {
    id: "agent-1",
    session: {
      header: { id: "session-1b9a1c1b-1111-2222-3333-444455556666", cwd: "C:\\proj\\dsh-testing" },
      ownEvents: () => log,
    },
  };
  const childAgent = {
    id: "agent-2",
    session: {
      header: {
        id: "session-aaaa1111-1111-2222-3333-444455556666",
        cwd: "C:\\proj\\dsh-testing",
        parentSession: "session-1b9a1c1b-1111-2222-3333-444455556666",
      },
      ownEvents: () => log,
    },
  };

  await check("aplica y registra las tres rutas", () => {
    assert.ok(routes.has("/notify/list"));
    assert.ok(routes.has("/notify/state"));
    assert.ok(routes.has("/notify/clear"));
    for (const type of ["agent/status", "agent/error", "workflow/end", "subagent/end"]) {
      assert.ok(listeners.has(type), `falta el observador ${type}`);
    }
  });

  await check("servicios que llegan tarde: espera y registra al aparecer", () => {
    // Reproduce el arranque real: el Loader no garantiza el orden de montaje, así
    // que `webServer` y `jobs` pueden no existir todavía cuando este plugin aplica.
    // Antes de la corrección el plugin se quedaba SIN rutas (capturaba los eventos
    // y no los servía): esa es la regresión que se protege aquí.
    const lateRoutes = new Map();
    const pending = new Map();
    const lateCleanups = [];
    let serverReady = false;
    let jobsReady = false;
    let jobsSubscribed = false;

    const lateServer = {
      register(route) {
        lateRoutes.set(route.path, route);
        return () => lateRoutes.delete(route.path);
      },
    };
    const lateJobs = {
      onJobDone() {
        jobsSubscribed = true;
        return () => {
          jobsSubscribed = false;
        };
      },
    };
    const lateCtx = {
      on() {},
      effect(callback) {
        const dispose = callback();
        if (typeof dispose === "function") lateCleanups.push(dispose);
        return dispose;
      },
      get(name) {
        if (name === "webServer") return serverReady ? lateServer : undefined;
        if (name === "jobs") return jobsReady ? lateJobs : undefined;
        return undefined;
      },
      inject(deps, callback) {
        for (const dep of deps) {
          const list = pending.get(dep) ?? [];
          list.push(callback);
          pending.set(dep, list);
        }
        return () => {};
      },
    };

    const realLog = console.log;
    console.log = () => {};
    host.apply(lateCtx);
    console.log = realLog;

    assert.equal(lateRoutes.size, 0, "no debe inventarse rutas antes de que exista el servicio");
    assert.equal((pending.get("webServer") ?? []).length, 1, "debe esperar al webserver");
    assert.equal((pending.get("jobs") ?? []).length, 1, "debe esperar al servicio de jobs");
    assert.equal(jobsSubscribed, false);

    serverReady = true;
    // El harness entrega un contexto DERIVADO cuyo idioma es la propiedad
    // (`webCtx.webServer`), no `get()`: aquí se modela sin `get` para cubrir esa vía.
    const injectedServerCtx = { effect: lateCtx.effect, webServer: lateServer };
    for (const callback of pending.get("webServer")) callback(injectedServerCtx);
    assert.ok(lateRoutes.has("/notify/list"), "las rutas no llegaron al aparecer el webserver");
    assert.ok(lateRoutes.has("/notify/state"));
    assert.ok(lateRoutes.has("/notify/clear"));

    jobsReady = true;
    const injectedJobsCtx = { effect: lateCtx.effect, jobs: lateJobs };
    for (const callback of pending.get("jobs")) callback(injectedJobsCtx);
    assert.equal(jobsSubscribed, true, "no se suscribió a los trabajos al aparecer el servicio");

    let body = "";
    lateRoutes.get("/notify/state").handler(
      { method: "GET", url: "/notify/state" },
      {
        writeHead() {},
        setHeader() {},
        end(chunk) {
          if (chunk !== undefined) body += chunk;
        },
      },
    );
    assert.equal(JSON.parse(body).plugin, "notify-center");

    for (const dispose of lateCleanups) dispose();
    assert.equal(jobsSubscribed, false, "la descarga debe deshacer la suscripción");
  });

  await check("registro vacío al arrancar", () => {
    const list = call("/notify/list", "GET", "/notify/list?since=0");
    assert.equal(list.status, 200);
    assert.deepEqual(list.json.items, []);
    assert.equal(list.json.lastId, 0);
  });

  await check("fin de tarea: emite aviso con sesión, motivo, duración y extracto", async () => {
    listeners.get("agent/status")({ agent: rootAgent, status: "running" });
    await sleep(30);
    listeners.get("agent/status")({ agent: rootAgent, status: "idle" });
    const list = call("/notify/list", "GET", "/notify/list?since=0");
    assert.equal(list.json.items.length, 1);
    const item = list.json.items[0];
    assert.equal(item.kind, "task");
    assert.match(item.title, /Tarea terminada/);
    assert.equal(item.session.id, "session-1b9a1c1b-1111-2222-3333-444455556666");
    assert.equal(item.session.title, "Informe de clima");
    assert.equal(item.session.workspace, "dsh-testing");
    assert.equal(item.session.label, "Informe de clima");
    assert.equal(item.meta.reason, "completed");
    assert.ok(Number.isFinite(item.meta.durationMs) && item.meta.durationMs >= 0, "duración ausente");
    assert.match(item.detail, /informe\.html/);
  });

  await check("los subagentes no generan aviso de tarea", () => {
    listeners.get("agent/status")({ agent: childAgent, status: "running" });
    listeners.get("agent/status")({ agent: childAgent, status: "idle" });
    const list = call("/notify/list", "GET", "/notify/list?since=0");
    assert.equal(list.json.items.length, 1);
  });

  await check("un idle sin running previo también avisa (carga en caliente)", () => {
    const late = {
      id: "agent-late",
      session: {
        header: { id: "session-late0000-1111-2222-3333-444455556666", cwd: "C:\\proj\\dsh-testing" },
        ownEvents: () => log,
      },
    };
    // Sin `running` observado: es el turno que ya estaba en vuelo al cargar el plugin.
    listeners.get("agent/status")({ agent: late, status: "idle" });
    const list = call("/notify/list", "GET", "/notify/list?since=0");
    const item = list.json.items.find((entry) => entry.session && entry.session.id === "session-late0000-1111-2222-3333-444455556666");
    assert.ok(item, "no se emitió el aviso de fin de tarea");
    assert.equal(item.kind, "task");
    assert.equal(item.meta.durationMs, null, "sin `running` previo no hay duración");
    assert.match(item.detail, /informe\.html/);
  });

  await check("la lectura es incremental y no destructiva (dos cursores)", () => {
    const first = call("/notify/list", "GET", "/notify/list?since=0");
    assert.ok(first.json.items.length >= 1);
    const second = call("/notify/list", "GET", "/notify/list?since=0");
    assert.equal(second.json.items.length, first.json.items.length, "la segunda lectura perdió avisos");
    const lastId = second.json.items[second.json.items.length - 1].id;
    const third = call("/notify/list", "GET", `/notify/list?since=${lastId}`);
    assert.deepEqual(third.json.items, []);
    assert.equal(third.json.total, first.json.total);
    assert.equal(third.json.lastId, lastId);
  });

  await check("motivo aborted cambia el título", () => {
    const aborted = {
      id: "agent-3",
      session: {
        header: { id: "session-bbbb2222-1111-2222-3333-444455556666", cwd: "C:\\proj\\dsh-testing" },
        ownEvents: () => [{ type: "turn/end", data: { turn: 1, reason: { kind: "aborted" } } }],
      },
    };
    listeners.get("agent/status")({ agent: aborted, status: "running" });
    listeners.get("agent/status")({ agent: aborted, status: "idle" });
    const list = call("/notify/list", "GET", "/notify/list?since=0");
    const item = list.json.items[list.json.items.length - 1];
    assert.match(item.title, /interrumpida/i);
    assert.equal(item.kind, "task");
  });

  await check("agent/error, workflow/end, subagent/end y jobs producen avisos", () => {
    listeners.get("agent/error")({ agent: rootAgent, turn: 2, step: 5, error: new Error("429 rate limit") });
    listeners.get("workflow/end")({ id: "run-1", meta: { name: "auditoria" } }, { stopReason: "completed" });
    listeners.get("subagent/end")({ provider: "spawn", stopReason: "completed", childId: "child-1" });
    jobCallback({ id: "job-1", label: "servidor http", status: "completed" }, rootAgent);
    const list = call("/notify/list", "GET", "/notify/list?since=0");
    const kinds = list.json.items.map((item) => item.kind);
    assert.ok(kinds.includes("error"));
    assert.ok(kinds.includes("workflow"));
    assert.ok(kinds.includes("subagent"));
    assert.ok(kinds.includes("job"));
    const error = list.json.items.find((item) => item.kind === "error");
    assert.match(error.summary, /429 rate limit/);
    assert.match(error.summary, /turno 2, paso 5/);
  });

  await check("persistencia en disco (volcado agrupado)", async () => {
    await sleep(700);
    const file = join(home, "notify-center", "log.json");
    assert.ok(existsSync(file), "no se escribió el log");
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    assert.ok(parsed.items.length >= 5, `esperaba >= 5 avisos, hay ${parsed.items.length}`);
  });

  await check("/notify/state reporta contadores y el medio navegador", () => {
    const state = call("/notify/state", "GET");
    assert.equal(state.status, 200);
    assert.equal(state.json.plugin, "notify-center");
    assert.ok(state.json.counters.tasks >= 2);
    assert.equal(state.json.counters.rejected, 0, "hubo eventos rechazados por excepción");
    assert.equal(state.json.browserHalf.registered, false, "el registro simulado no contiene este plugin");
    assert.equal(state.json.browserHalf.bundlePath, join(HERE, "lib", "client.js"));
  });

  await check("browserHalf detecta el bundle cuando sí está registrado", () => {
    clientRegistry.graph = () => ({
      rev: "cafe",
      entries: [{ id: "dsh-notify-center", url: "/plugins/??dsh-notify-center/client.js&rev=cafe" }],
    });
    const state = call("/notify/state", "GET");
    assert.equal(state.json.browserHalf.registered, true);
    assert.match(state.json.browserHalf.url, /dsh-notify-center/);
  });

  await check("métodos incorrectos devuelven 405 con Allow", () => {
    const bad = call("/notify/list", "POST");
    assert.equal(bad.status, 405);
    assert.equal(bad.headers.allow, "GET");
    const badClear = call("/notify/clear", "GET");
    assert.equal(badClear.status, 405);
    assert.equal(badClear.headers.allow, "POST");
  });

  await check("POST /notify/clear vacía el registro", async () => {
    const cleared = call("/notify/clear", "POST");
    assert.equal(cleared.status, 200);
    assert.ok(cleared.json.cleared >= 5);
    const list = call("/notify/list", "GET", "/notify/list?since=0");
    assert.deepEqual(list.json.items, []);
    assert.equal(list.json.total, 0);
    await sleep(700);
    const parsed = JSON.parse(readFileSync(join(home, "notify-center", "log.json"), "utf8"));
    assert.deepEqual(parsed.items, []);
  });

  await check("el límite de la consulta se respeta", () => {
    for (let index = 0; index < 5; index += 1) {
      listeners.get("subagent/end")({ provider: "fork", stopReason: "completed", childId: `c${index}` });
    }
    const list = call("/notify/list", "GET", "/notify/list?since=0&limit=2");
    assert.equal(list.json.items.length, 2);
    assert.equal(list.json.total, 5);
  });

  await check("la descarga del plugin no lanza y limpia", () => {
    for (const dispose of cleanups) dispose();
  });

  if (previousHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = previousHome;
}

/* ====================================================================== *
 * B. Mitad navegador
 * ====================================================================== */

/** React mínimo: lo justo para ejecutar los componentes fuera del navegador. */
function createFakeReact() {
  return {
    effectCleanups: [],
    createElement(type, props, ...children) {
      const merged = Object.assign({}, props || {});
      if (children.length === 1) merged.children = children[0];
      else if (children.length > 1) merged.children = children;
      return { type, props: merged };
    },
    useState(initial) {
      return [typeof initial === "function" ? initial() : initial, () => {}];
    },
    useEffect(callback) {
      const cleanup = callback();
      if (typeof cleanup === "function") this.effectCleanups.push(cleanup);
    },
    useRef(initial) {
      return { current: initial === undefined ? null : initial };
    },
  };
}

/**
 * Concatena todo el texto de un árbol de elementos, **resolviendo** los
 * componentes (elemento con `type` función) igual que haría React: sin esto no
 * se vería el texto que devuelven NotificationRow/FilterChip.
 */
function textOf(node) {
  if (node === null || node === undefined || node === false) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (typeof node === "object" && node.props) {
    if (typeof node.type === "function") return textOf(node.type(node.props));
    return textOf(node.props.children);
  }
  return "";
}

/** Busca el primer elemento cuyo texto plano coincide (resolviendo componentes). */
function findByText(node, predicate) {
  if (node === null || node === undefined || node === false) return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findByText(child, predicate);
      if (found) return found;
    }
    return undefined;
  }
  if (typeof node === "object" && node.props) {
    if (predicate(textOf(node), node)) return node;
    if (typeof node.type === "function") return findByText(node.type(node.props), predicate);
    return findByText(node.props.children, predicate);
  }
  return undefined;
}

async function clientTests() {
  console.log("\nB. Mitad navegador");

  const fakeReact = createFakeReact();
  const styleTags = [];
  const storage = new Map();
  const documentListeners = new Map();

  const documentStub = {
    head: {
      appendChild(node) {
        styleTags.push(node);
      },
    },
    body: { appendChild() {} },
    createElement(tag) {
      return {
        tagName: tag,
        dataset: {},
        textContent: "",
        remove() {
          const index = styleTags.indexOf(this);
          if (index >= 0) styleTags.splice(index, 1);
        },
      };
    },
    addEventListener(type, handler) {
      documentListeners.set(type, handler);
    },
    removeEventListener(type) {
      documentListeners.delete(type);
    },
  };

  const windowStub = {
    location: { origin: "http://127.0.0.1:3080" },
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: (handle) => clearTimeout(handle),
    focus() {},
  };

  let captured;
  windowStub.__ModuleLoader__ = {
    load(spec) {
      captured = spec;
    },
  };

  // Host simulado: un sondeo sin respuesta encolada devuelve el mismo `lastId`
  // que el Host real (su registro no retrocede por no tener novedades).
  const payloads = [];
  const fetchCalls = [];
  let serverLastId = 0;
  const fetchStub = (url, init) => {
    fetchCalls.push({ url: String(url), method: (init && init.method) || "GET" });
    const payload =
      payloads.length > 0
        ? payloads.shift()
        : { plugin: "notify-center", items: [], total: 0, lastId: serverLastId };
    if (Number.isFinite(Number(payload.lastId))) serverLastId = Number(payload.lastId);
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(payload) });
  };

  const source = readFileSync(join(HERE, "lib", "client.js"), "utf8");
  const sandbox = {
    window: windowStub,
    document: documentStub,
    fetch: fetchStub,
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
  };

  const registrations = [];
  const clientCleanups = [];
  let intervalCallback;

  const clientCtx = {
    effect(callback) {
      const dispose = callback();
      if (typeof dispose === "function") clientCleanups.push(dispose);
      return dispose;
    },
    interval(callback) {
      intervalCallback = callback;
      return () => {};
    },
    slots: {
      register(options, component) {
        registrations.push({ options, component });
        return () => {};
      },
      inject(name, factory) {
        factory();
        return () => {};
      },
    },
  };

  const history = {
    id: 7,
    ts: Date.now() - 60_000,
    kind: "task",
    title: "✅ Tarea terminada",
    session: {
      id: "session-vieja",
      label: "Sesión antigua",
      title: "Sesión antigua",
      workspace: "dsh-testing",
      cwd: "C:\\proj",
    },
    summary: "El agente terminó de responder.",
    detail: "Historial previo",
    meta: { reason: "completed", durationMs: 4200 },
  };
  const fresh = {
    id: 9,
    ts: Date.now(),
    kind: "task",
    title: "✅ Tarea terminada",
    session: {
      id: "session-1b9a1c1b-1111-2222-3333-444455556666",
      label: "Informe de clima",
      title: "Informe de clima",
      workspace: "dsh-testing",
      cwd: "C:\\proj\\dsh-testing",
    },
    summary: "El agente terminó de responder.",
    detail: "Listo: el informe quedó en informe.html",
    meta: { reason: "completed", durationMs: 12_300, turn: 4 },
  };

  await check("el bundle se carga y exporta apply/inject", () => {
    vm.runInNewContext(source, sandbox, { filename: "client.js" });
    assert.ok(captured, "el bundle no llamó a __ModuleLoader__.load");
    assert.equal(captured.id, "dsh-notify-center");
    const exportsObject = captured.factory((name) => {
      if (name === "react") return fakeReact;
      throw new Error(`externo inesperado: ${name}`);
    });
    // `Array.from` normaliza el reino: los arrays creados dentro del contexto
    // `vm` tienen otro `Array.prototype` y deepStrictEqual exige misma identidad.
    assert.deepEqual(Array.from(exportsObject.inject), ["slots", "timer"]);
    assert.equal(typeof exportsObject.apply, "function");
    captured.exports = exportsObject;
  });

  await check("registra campana y capa flotante, e inyecta la hoja de estilos", () => {
    payloads.push({ plugin: "notify-center", items: [history], total: 1, lastId: 7 });
    captured.exports.apply(clientCtx);
    assert.equal(styleTags.length, 1, "no se inyectó el <style>");
    assert.equal(styleTags[0].dataset.plugin, "dsh-notify-center");
    const slots = registrations.map((entry) => entry.options.name).sort();
    assert.deepEqual(slots, ["shell.overlay", "shell.overlay", "sidebar.footer.action"]);
    const options = registrations.map((entry) => entry.options.id).sort();
    assert.deepEqual(options, ["notify-center-bell", "notify-center-panel", "notify-center-toasts"]);
    assert.ok(fetchCalls.length >= 1, "no se sondeó el Host al arrancar");
    assert.match(fetchCalls[0].url, /\/notify\/list\?since=0/);
  });

  const findRegistration = (id) => {
    const found = registrations.find((entry) => entry.options.id === id);
    assert.ok(found, `no hay registro ${id}`);
    return found.component;
  };

  const bellProps = () => ({
    wide: true,
    useSessions: (selector) => selector({ current: "session-1b9a1c1b-1111-2222-3333-444455556666" }),
  });

  /** Abre el panel si hace falta: los checks no dependen del orden. */
  const openPanel = () => {
    const Bell = findRegistration("notify-center-bell");
    const NotifyPanel = findRegistration("notify-center-panel");
    if (!NotifyPanel()) Bell(bellProps()).props.onClick();
    return NotifyPanel();
  };

  await check("el historial no dispara avisos flotantes", async () => {
    await sleep(10);
    const ToastStack = findRegistration("notify-center-toasts");
    assert.equal(ToastStack(), null, "el historial generó un toast");
    const Bell = findRegistration("notify-center-bell");
    const badge = findByText(Bell(bellProps()), (text) => text === "1");
    assert.ok(badge, "la campana no muestra 1 pendiente por el aviso histórico");
  });

  await check("un aviso nuevo produce toast, insignia y marca la sesión actual", async () => {
    payloads.push({ plugin: "notify-center", items: [history, fresh], total: 2, lastId: 9 });
    intervalCallback();
    await sleep(20);
    const toasts = findRegistration("notify-center-toasts")();
    assert.ok(toasts, "no apareció el toast");
    const text = textOf(toasts);
    assert.match(text, /Tarea terminada/);
    assert.match(text, /Informe de clima/);
    assert.match(text, /esta sesión/);
    const Bell = findRegistration("notify-center-bell");
    const badge = findByText(Bell(bellProps()), (value) => value === "2");
    assert.ok(badge, "la insignia no subió a 2 pendientes");
  });

  await check("el cursor avanza: no se repiten avisos ya vistos", async () => {
    payloads.push({ plugin: "notify-center", items: [], total: 2, lastId: 9 });
    intervalCallback();
    await sleep(20);
    assert.match(fetchCalls[fetchCalls.length - 1].url, /since=9/);
  });

  await check("el panel lista los avisos, marca leído y limpia la insignia", () => {
    const Bell = findRegistration("notify-center-bell");
    const panel = openPanel();
    assert.ok(panel, "el panel no se abrió");
    const text = textOf(panel);
    assert.match(text, /Centro de notificaciones/);
    assert.match(text, /Informe de clima/);
    assert.match(text, /Listo: el informe quedó en informe\.html/);
    assert.match(text, /sin leer/);

    const markAll = findByText(panel, (value, node) => value === "Marcar leídas" && node.type === "button");
    assert.ok(markAll, "no se encontró el botón Marcar leídas");
    markAll.props.onClick();
    assert.match(textOf(findRegistration("notify-center-panel")()), /todo leído/);
    assert.equal(findByText(Bell(bellProps()), (value) => value === "2"), undefined, "la insignia no se limpió");
  });

  await check("los filtros cambian el conjunto visible", () => {
    let panel = openPanel();
    const unreadChip = findByText(panel, (value, node) => value === "Sin leer" && node.type === "button");
    assert.ok(unreadChip, "no se encontró el chip Sin leer");
    unreadChip.props.onClick();
    panel = findRegistration("notify-center-panel")();
    assert.match(textOf(panel), /Ningún aviso para este filtro/);

    const sessionChip = findByText(panel, (value, node) => value === "Esta sesión" && node.type === "button");
    assert.ok(sessionChip, "no se encontró el chip Esta sesión");
    sessionChip.props.onClick();
    panel = findRegistration("notify-center-panel")();
    assert.match(textOf(panel), /Informe de clima/);
    assert.ok(!textOf(panel).includes("Sesión antigua"), "el filtro de sesión no excluyó la otra sesión");

    const allChip = findByText(panel, (value, node) => value === "Todas" && node.type === "button");
    assert.ok(allChip, "no se encontró el chip Todas");
    allChip.props.onClick();
    assert.match(textOf(findRegistration("notify-center-panel")()), /Sesión antigua/);
  });

  await check("Esc cierra el panel", () => {
    openPanel();
    assert.ok(documentListeners.has("keydown"), "no se registró el atajo de teclado");
    documentListeners.get("keydown")({ key: "Escape" });
    assert.equal(findRegistration("notify-center-panel")(), null, "el panel siguió abierto tras Esc");
  });

  await check("limpiar todo llama al Host con POST y vacía el panel", async () => {
    const panel = openPanel();
    const clearButton = findByText(panel, (value, node) => value === "Limpiar todo" && node.type === "button");
    assert.ok(clearButton, "no se encontró el botón Limpiar todo");
    payloads.push({ plugin: "notify-center", items: [], total: 0, lastId: 9 });
    clearButton.props.onClick();
    await sleep(20);
    const clearCall = fetchCalls.find((entry) => entry.url.endsWith("/notify/clear"));
    assert.ok(clearCall, "no se llamó a /notify/clear");
    assert.equal(clearCall.method, "POST");
    assert.match(textOf(findRegistration("notify-center-panel")()), /Sin avisos todavía/);
  });

  await check("un Host reiniciado con registro nuevo resincroniza sin avisos falsos", async () => {
    // El Host vuelve a empezar (ids desde 1) mientras nuestro cursor está en 9.
    payloads.push({ plugin: "notify-center", items: [], total: 0, lastId: 0 });
    intervalCallback();
    await sleep(20);
    assert.match(textOf(findRegistration("notify-center-panel")()), /Sin avisos todavía/);

    // La tanda siguiente entra como historial: se muestra, pero no genera toast.
    payloads.push({
      plugin: "notify-center",
      items: [{ ...fresh, id: 1, session: { ...fresh.session, id: "session-nueva" } }],
      total: 1,
      lastId: 1,
    });
    intervalCallback();
    await sleep(20);
    assert.equal(findRegistration("notify-center-toasts")(), null, "la resincronización generó un toast");
    assert.match(textOf(findRegistration("notify-center-panel")()), /Informe de clima/);

    // Y a partir de ahí vuelve a avisar con normalidad.
    payloads.push({ plugin: "notify-center", items: [{ ...fresh, id: 2 }], total: 2, lastId: 2 });
    intervalCallback();
    await sleep(20);
    assert.ok(findRegistration("notify-center-toasts")(), "no volvió a avisar tras resincronizar");
  });

  await check("las preferencias locales se guardan con el cursor al día", () => {
    assert.ok(storage.has("dsh-notify-center:v1"), "no se persistieron las preferencias");
    const saved = JSON.parse(storage.get("dsh-notify-center:v1"));
    assert.equal(saved.lastId, 2);
    assert.equal(saved.filter, "all");
  });

  await check("la descarga retira la hoja de estilos", () => {
    for (const dispose of clientCleanups) dispose();
    assert.equal(styleTags.length, 0, "el <style> sobrevivió a la descarga");
  });
}

/* ====================================================================== *
 * C. Precondiciones de descubrimiento
 * ====================================================================== */

async function discoveryTests() {
  console.log("\nC. Descubrimiento desde el perfil web");

  const profileDir = join(process.env.USERPROFILE || process.env.HOME || "", ".dsh", "profiles", "web");
  if (!existsSync(join(profileDir, "package.json"))) {
    console.log("  --   perfil web no encontrado; se omite esta sección");
    return;
  }

  const requireFromProfile = createRequire(join(profileDir, "package.json"));

  await check("el perfil declara el bundle y lo resuelve", () => {
    const manifest = JSON.parse(readFileSync(join(profileDir, "package.json"), "utf8"));
    assert.ok(
      manifest.dsh.profile.bundles.includes("dsh-notify-center"),
      "dsh.profile.bundles no incluye dsh-notify-center",
    );
    assert.ok(manifest.dependencies["dsh-notify-center"], "falta la dependencia");
  });

  await check("el paquete declara dsh.client y exporta ./client", () => {
    const pkgPath = requireFromProfile.resolve("dsh-notify-center/package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    assert.equal(pkg.name, "dsh-notify-center");
    assert.equal(pkg.dsh.client.platform, "web");
    assert.equal(typeof pkg.exports["./client"], "string");
    assert.equal(typeof pkg.dsh.bundle.patch, "string");
    const clientPath = join(dirname(pkgPath), pkg.exports["./client"]);
    assert.ok(existsSync(clientPath), `no existe el bundle ${clientPath}`);
    assert.match(readFileSync(clientPath, "utf8"), /__ModuleLoader__\.load/);
    const patchPath = join(dirname(pkgPath), pkg.dsh.bundle.patch);
    assert.ok(existsSync(patchPath), `no existe el parche ${patchPath}`);
  });
}

/* ====================================================================== *
 * Runner
 * ====================================================================== */

(async () => {
  console.log("dsh-notify-center — prueba funcional");
  await hostTests();
  await clientTests();
  await discoveryTests();

  console.log(`\n${passed} comprobación(es) correcta(s), ${failures.length} fallo(s)`);
  for (const failure of failures) console.log(` - ${failure}`);
  // Los temporizadores de toast siguen vivos: se sale explícitamente.
  process.exit(failures.length === 0 ? 0 : 1);
})();
