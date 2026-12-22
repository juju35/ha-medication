// Evaluates the assembled cards (test/source.mjs) in a sandbox with minimal DOM stand-ins, and returns the names the
// tests need. No browser.
import vm from "node:vm";
import { source } from "./source.mjs";

// Shadow root / element stand-in: enough for the cards' render and event wiring.
export const fakeNode = () => ({
  innerHTML: "",
  hidden: false,
  style: {},
  children: [],
  className: "",
  classList: { add() {}, remove() {}, toggle() {} },
  querySelector() {
    return null;
  },
  querySelectorAll() {
    return [];
  },
  // The last listener of each type, for the tests to call (the editors' value-changed).
  addEventListener(type, fn) {
    this.listeners ||= {};
    this.listeners[type] = fn;
  },
  appendChild(el) {
    this.children.push(el);
  },
});

// `now` (ms): the clock the cards see (Date.now() and new Date() without arguments).
export const load = ({ now } = {}) => {
  const registry = new Map();
  class HTMLElement {
    constructor() {
      this.style = {};
      this.isConnected = true;
      this.children = [];
    }
    appendChild(el) {
      this.children.push(el);
    }
    attachShadow() {
      this.shadowRoot = fakeNode();
      return this.shadowRoot;
    }
    dispatchEvent() {}
  }
  const sandbox = {
    HTMLElement,
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    CustomEvent: class {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
    console: { info() {} },
    customElements: { get: (t) => registry.get(t), define: (t, c) => registry.set(t, c) },
    document: {
      createElement: (t) => (registry.has(t) ? new (registry.get(t))() : fakeNode()),
      addEventListener() {},
      removeEventListener() {},
    },
    history: { pushState() {} },
    // Looked up at each call, so a test's mock timers (t.mock.timers) apply.
    setTimeout: (...a) => globalThis.setTimeout(...a),
    clearTimeout: (id) => globalThis.clearTimeout(id),
  };
  // window-level listeners (Escape on the confirmation popup), fired by hand with window.fire(type, ev).
  const winListeners = {};
  sandbox.addEventListener = (type, fn) => (winListeners[type] ||= new Set()).add(fn);
  sandbox.removeEventListener = (type, fn) => winListeners[type]?.delete(fn);
  sandbox.fire = (type, ev) => {
    for (const fn of winListeners[type] || []) fn(ev);
  };
  // Interval timers (the cards' timers) are kept, not run: fired by hand with window.tick().
  const intervals = new Map();
  let nextInterval = 0;
  sandbox.setInterval = (fn) => {
    intervals.set(++nextInterval, fn);
    return nextInterval;
  };
  sandbox.clearInterval = (id) => intervals.delete(id);
  sandbox.tick = () => {
    for (const fn of intervals.values()) fn();
  };
  sandbox.intervals = intervals;
  if (now != null) {
    const Real = Date;
    sandbox.Date = class extends Real {
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
      static now() {
        return now;
      }
    };
  }
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  return vm.runInContext(
    `${source}
    ({ RC_I18N, MD_I18N, mdMoment, mdDay, mdStatus, mdPillbox, mdNext, mdToCheck, mdToday, mdLowest, mdPeople, customElements, window,
       cards: Object.fromEntries(["medication-card", "medication-mini-card"].map((t) => [t, customElements.get(t)])) })`,
    ctx,
  );
};
