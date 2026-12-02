// Smoke test: carga lib/client.js como lo haría dsh-web-app (window.__ModuleLoader__)
// con stubs mínimos de navegador, ejecuta apply(ctx) y comprueba exportaciones.
const fs = require("fs");
const path = require("path");

let moduleExports = null;

// ---- stubs de navegador ----
function fakeStyle() {
  return { dataset: {}, style: {}, textContent: "", remove() {} };
}
function fakeEl(tag) {
  const el = {
    tagName: (tag || "div").toUpperCase(),
    className: "",
    dataset: {},
    style: { setProperty(k, v) { this[k] = v; } },
    attrs: {},
    children: [],
    textContent: "",
    parentNode: null,
    setAttribute(k, v) { el.attrs[k] = String(v); },
    getAttribute(k) { return k in el.attrs ? el.attrs[k] : null; },
    hasAttribute(k) { return k in el.attrs; },
    appendChild(c) { el.children.push(c); if (c) c.parentNode = el; return c; },
    contains() { return false; },
    remove() {},
    closest() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; },
    setProperty() {},
  };
  return el;
}
const documentStub = {
  body: Object.assign(fakeEl("body"), { contains: () => false, remove: () => {} }),
  head: fakeEl("head"),
  createElement: (tag) => fakeEl(tag),
  createTextNode: (t) => ({ nodeType: 3, textContent: String(t), nodeValue: String(t), parentNode: null }),
  createTreeWalker() { return { nextNode: () => null }; },
  addEventListener() {},
  removeEventListener() {},
  querySelector: () => null,
};
globalThis.window = {
  localStorage: {
    _m: {},
    getItem(k) { return Object.prototype.hasOwnProperty.call(this._m, k) ? this._m[k] : null; },
    setItem(k, v) { this._m[k] = String(v); },
    removeItem(k) { delete this._m[k]; },
  },
  addEventListener() {},
  removeEventListener() {},
  getSelection: () => null,
  innerWidth: 1280,
  innerHeight: 800,
  setTimeout: () => 1,
  clearTimeout() {},
  setInterval: () => 1,
  clearInterval() {},
  confirm: () => true,
};
globalThis.document = documentStub;
globalThis.NodeFilter = { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 };
globalThis.MutationObserver = class {
  constructor() {}
  observe() {}
  disconnect() {}
};

// ---- React stub mínimo ----
globalThis.__ModuleLoader__ = {
  load(entry) {
    const store = { exports: {} };
    const fakeRequire = (name) => {
      if (name === "react") {
        return {
          useState: (init) => [typeof init === "function" ? init() : init, () => {}],
          useEffect: (fn) => { const d = fn(); if (typeof d === "function") d(); },
          useRef: (init) => ({ current: init }),
          createElement: () => ({ type: "element" }),
        };
      }
      throw new Error("require no resuelto en stub: " + name);
    };
    moduleExports = entry.factory(fakeRequire);
  },
};
globalThis.window.__ModuleLoader__ = globalThis.__ModuleLoader__;

const clientPath = path.join(__dirname, "lib", "client.js");
const src = fs.readFileSync(clientPath, "utf8");
eval(src);

if (!moduleExports) throw new Error("El loader no produjo exports");
if (typeof moduleExports.apply !== "function") throw new Error("apply no es función");
if (!Array.isArray(moduleExports.inject)) throw new Error("inject no es array");

// ---- ctx stub: efectos síncronos, slots que registran sin más ----
const registered = [];
const ctx = {
  effect(fn) {
    const disposer = fn();
    if (typeof disposer === "function") disposer();
  },
  slots: {
    inject(key, cb) {
      const disposer = cb();
      if (typeof disposer === "function") disposer();
    },
    register(spec, comp) {
      registered.push({ spec, comp });
      return () => {};
    },
  },
};

moduleExports.apply(ctx);

console.log("smoke OK:");
console.log("  inject:", JSON.stringify(moduleExports.inject));
console.log("  slots registrados:", registered.map((r) => r.spec.id).join(", "));