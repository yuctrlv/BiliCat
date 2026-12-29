const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseHTML } = require("linkedom");
const { BiliLoader, handlers, manager, patchConfig, loadPluginsIfEnabled, startPreloads } = require("./helpers.cjs");

const flush = () => new Promise(resolve => setImmediate(resolve));

// 只统计仍挂在页面和原生节点上的监听。Linkedom 不实现 signal 自动解绑。
function trackListeners(target, listeners) {
  const add = target.addEventListener.bind(target);
  const remove = target.removeEventListener.bind(target);
  const capture = opts => opts === true || !!opts?.capture;
  const find = (name, fn, opts) => [...listeners].find(l =>
    l.target === target && l.name === name && l.fn === fn && l.capture === capture(opts));
  target.addEventListener = (name, fn, opts) => {
    if (opts?.signal?.aborted || find(name, fn, opts)) return;
    listeners.add({ target, name, fn, capture: capture(opts) });
    opts?.signal?.addEventListener("abort", () => target.removeEventListener(name, fn, opts), { once: true });
    add(name, fn, opts);
  };
  target.removeEventListener = (name, fn, opts) => {
    listeners.delete(find(name, fn, opts));
    remove(name, fn, opts);
  };
}

function browser(html) {
  const dom = parseHTML("<html><head></head><body>" + html + "</body></html>");
  const { document } = dom;
  const window = new EventTarget();
  window.top = window;
  window.biliBridgePc = { callNative() {} };
  const listeners = new Set(), observers = new Set(), timers = new Set();
  for (const target of [window, document, ...document.querySelectorAll("*")]) trackListeners(target, listeners);
  class MutationObserver extends dom.MutationObserver {
    observe(...args) { super.observe(...args); observers.add(this); }
    disconnect() { observers.delete(this); super.disconnect(); }
  }
  class ResizeObserver {
    observe() { observers.add(this); }
    unobserve() {}
    disconnect() { observers.delete(this); }
  }
  const schedule = fn => { const token = { fn }; timers.add(token); return token; };
  const clear = token => timers.delete(token);
  const world = { document, window, MutationObserver, ResizeObserver, console,
    requestAnimationFrame: schedule, cancelAnimationFrame: clear,
    setTimeout: schedule, clearTimeout: clear, setInterval: schedule, clearInterval: clear,
    location: new URL("https://bilipc.bilibili.com/index.html#/page/settings"),
    app: { __vue_app__: { component: name => name } },
    Vue: { h: (type, props, children) => ({ type, props, children }), render() {}, ref: value => ({ value }) },
    fetch: async url => {
      assert.match(url, /^bililoader:\/\/plugin\/account-switcher\/\w+\.svg$/);
      return new Response("<svg/>");
    },
  };
  const old = Object.fromEntries(Object.keys(world).map(key => [key, global[key]]));
  Object.assign(global, world);
  const restore = () => Object.assign(global, old);
  const counts = () => ({
    nodes: document.querySelectorAll("*").length, styles: document.querySelectorAll("style").length,
    listeners: [...listeners].map(l => l.name).sort(), observers: observers.size, timers: timers.size,
  });
  return { world, counts, restore };
}

const cases = {
  "account-switcher": '<div class="settings_content--item login-item"></div>',
  "bilicat-danmaku-filter": '<div class="bpx-player-dm-setting-left-more"></div>',
  "bilicat-fun": '<div class="bc-header-brand"></div>',
  "bilicat-icon-studio": '<div class="app_header--wrapper"></div><div class="app_settings"><div class="settings_content--item theme-item"></div></div>',
  "bilicat-shortcuts": '<div class="app_settings"><div class="settings_content--item hotkey-item"></div></div>',
  "bililoader-extension": '<div class="app_sidebar--settings"><li class="settings-item sidebar-game"></li></div>',
  "download-enhance": "",
  "image-viewer-enhance": '<div class="v_gallery"><div class="v_gallery--screen"><div class="v_gallery--screen--pic"></div></div></div>',
};

for (const [id, html] of Object.entries(cases)) test(id + " 连续三轮停用恢复后页面资源不累积", async t => {
  fs.cpSync(path.resolve(__dirname, "../plugins", id), path.join(BiliLoader.path.plugins, id), { recursive: true });
  loadPluginsIfEnabled();
  if (id === "bilicat-shortcuts") patchConfig(id, { blockedKeys: ["F"] });
  const { PluginRendererLoader, rendererErrors } = await import("../packages/core/src/plugin_loader/renderer.js");
  const loader = new PluginRendererLoader();
  const { world, counts, restore } = browser(html);
  t.after(() => { loader.dispose(); handlers.delete("BiliLoader.plugin." + id); restore(); });
  const components = (await import("../packages/core/src/renderer/components/index.js")).default;
  window.BiliComponents = global.BiliComponents = components;
  t.after(() => { delete global.BiliComponents; });
  const before = counts();
  const { runtime, jobs, styles, page } = await startPreloads(t, { pageName: "index.html", pageWorld: world });
  assert.equal(await jobs.get(id), null);
  handlers.set("BiliLoader.plugin." + id, (_, name) => name === "getCurrentMid" ? 42 : null);
  await loader.initialize(runtime.plugins, runtime.onPluginsStopped);
  const view = ["bilicat-shortcuts", "bilicat-icon-studio"].includes(id)
    ? { forPlugin: () => ({ bind() {}, createSettingsItem() {}, openSection() {} }) } : null;
  await loader.navigate({ url: location.href, view, signal: new AbortController().signal });
  await flush();
  assert.equal(rendererErrors[id], undefined);
  const active = counts(), activeStyles = styles.size;
  assert.notDeepEqual(active, before);
  for (let i = 0; i < 3; i++) {
    if (id === "bilicat-icon-studio") document.querySelector(".bc-font-link").click();
    manager.setPluginEnabled(id, false);
    await flush();
    assert.deepEqual(counts(), before);
    assert.equal(styles.size, 0);
    manager.setPluginEnabled(id, true);
    await flush();
    assert.deepEqual(counts(), active);
    assert.equal(styles.size, activeStyles);
    assert.equal(rendererErrors[id], undefined);
  }
  loader.dispose();
  page.dispatchEvent(new Event("pagehide"));
  await flush();
  assert.deepEqual(counts(), before);
  assert.equal(styles.size, 0);
  assert.equal(window.fetch, undefined);
  assert.equal(rendererErrors[id], undefined);
});
