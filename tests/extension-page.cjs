const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseHTML } = require("linkedom");
const { BiliLoader, patchConfig, loadPluginsIfEnabled, startPreloads } = require("./helpers.cjs");

const id = "bililoader-extension";

const flush = () => new Promise(resolve => setImmediate(resolve));

async function page(t, html, pageName = "index.html", hash = "") {
  fs.cpSync(path.resolve(__dirname, "../plugins", id), path.join(BiliLoader.path.plugins, id), { recursive: true });
  loadPluginsIfEnabled();
  const { runtime } = await startPreloads(t, { pageName });
  const { document, Event } = parseHTML("<html><head></head><body>" + html + "</body></html>");
  // 离线 DOM 不实现原生对话框和系统剪贴板。
  const create = document.createElement.bind(document);
  const inputPrototype = Object.getPrototypeOf(create("input"));
  if (!inputPrototype.select) {
    inputPrototype.select = function() { this.selected = true; };
    t.after(() => { delete inputPrototype.select; });
  }
  document.createElement = tag => {
    const node = create(tag);
    if (tag === "dialog") {
      node.showModal = () => { node.open = true; };
      node.close = () => { node.open = false; };
    }
    return node;
  };
  const copied = [];
  const clipboard = { writeText: async value => copied.push(value) };
  const frames = new Map(), store = new Map();
  let next = 0;
  const window = Object.assign(new EventTarget(), { localStorage: {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  } });
  const globals = { document, window, MutationObserver: document.defaultView.MutationObserver,
    requestAnimationFrame(fn) { frames.set(++next, fn); return next; },
    cancelAnimationFrame(token) { frames.delete(token); }, innerWidth: 1200, innerHeight: 720,
    navigator: { clipboard }, location: new URL("https://bilipc.bilibili.com/" + pageName + hash) };
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(global, key);
    Object.defineProperty(global, key, { configurable: true, value });
    t.after(() => { if (old) Object.defineProperty(global, key, old); else delete global[key]; });
  }
  window.BiliComponents = await import("../packages/core/src/renderer/components/ContextMenu.js");
  const { PluginRendererLoader, rendererErrors } = await import("../packages/core/src/plugin_loader/renderer.js");
  const loader = new PluginRendererLoader();
  const navigation = new AbortController();
  await loader.initialize(runtime.plugins, runtime.onPluginsStopped);
  await loader.navigate({ url: location.href, signal: navigation.signal, view: null });
  assert.equal(rendererErrors[id], undefined);
  t.after(() => loader.dispose());
  function right(selector) {
    const event = new Event("contextmenu", { bubbles: true, cancelable: true });
    document.querySelector(selector).dispatchEvent(event);
    return event.defaultPrevented;
  }
  const items = () => [...document.querySelectorAll(".bl-context-menu button")];
  return { document, Event, right, items, copied, navigation, clipboard, loader, store,
    set: (key, value) => patchConfig(id, { [key]: value }),
    stop: () => loader.dispose(),
    async flush() {
      await flush();
      assert.ok(frames.size <= 1);
      const jobs = [...frames.values()];
      frames.clear();
      for (const job of jobs) job();
    },
  };
}

module.exports = { page, id, flush };
