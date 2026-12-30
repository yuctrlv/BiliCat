const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { parseHTML } = require("linkedom");
const { BiliLoader, loadPluginsIfEnabled, fixture, manager, startPreloads } = require("./helpers.cjs");
const flush = () => new Promise(resolve => setImmediate(resolve));

async function client(t, body, settings = {}, stores = {}, frame) {
  const dom = frame?.document.defaultView ?? parseHTML(`<html><head></head><body>${body}</body></html>`);
  if (frame) dom.document.body.innerHTML = body;
  const controller = new AbortController();
  const listeners = new Set();
  const disposers = [];
  const old = {};
  const h = (type, props, children) => ({ type, props, children });
  const provides = { [Symbol()]: { _s: new Map(Object.entries(stores)) } };
  const app = { __vue_app__: { _context: { provides }, component: name => name } };
  const globals = {
    requestAnimationFrame: fn => fn(),
    app, document: dom.document, window: { app }, Event: dom.window.Event,
    MutationObserver: dom.window.MutationObserver, ResizeObserver: class { disconnect() {} observe() {} },
    CSSStyleSheet: class { replaceSync(css) { this.css = css; } },
    location: new URL("https://bilipc.bilibili.com/player.html"),
    Vue: { h, ref: value => ({ value }), createVNode: h, reactive: v => v, mergeProps: Object.assign, render() {} },
  };
  for (const [key, value] of Object.entries(globals)) {
    old[key] = global[key];
    global[key] = value;
  }
  const config = {
    get: key => settings[key],
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async set(key, value) { settings[key] = value; for (const fn of listeners) fn(key, value); },
  };
  function dispose() {
    controller.abort();
    for (const fn of disposers.splice(0)) fn();
  }
  t.after(() => { dispose(); Object.assign(global, old); });
  window.BiliComponents = (await import("../packages/core/src/renderer/components/index.js")).default;
  document.adoptedStyleSheets = [];
  document.documentElement.style.getPropertyPriority = () => "";
  const assets = { url: file => "plugin://assets/" + file };
  return { config, assets, signal: controller.signal, onDispose: fn => disposers.push(fn), dispose };
}

test("覆盖安装残留的内置主题补丁不计入插件，新版设置仍能实时切换主题", async t => {
  const dir = path.join(BiliLoader.path.builtinPlugins, "theme-fix");
  fixture(dir, "theme-fix", "1.0.0");
  loadPluginsIfEnabled();
  assert.ok(!BiliLoader.pluginOrder.includes("theme-fix"));
  const store = { mainWindowTheme: "light", get appTheme() { return this.mainWindowTheme; } };
  await client(t, '<div class="settings-item theme"><span></span></div>', {}, { appInfoStore: store });
  const calls = [];
  window.biliBridgePc = {
    addListener(name, fn) { this.notify = fn; },
    callNative(...args) { calls.push(args); },
  };
  const { installThemeFix } = await import("../packages/core/src/renderer/utils/themeFix.js");
  installThemeFix();
  document.querySelector("span").click();
  assert.deepEqual(calls, [["config/setTheme","MainWindowTheme","dark"]]);
  window.biliBridgePc.notify({ data: "dark" });
  assert.ok(document.documentElement.classList.contains("bili_dark"));
});

test("覆盖安装残留的旧净化内置清单不会重复加载，同 ID 用户插件仍由用户管理", () => {
  const id = "bilicat-clean-feed";
  fixture(path.join(BiliLoader.path.builtinPlugins, id), id, "1.0.0");
  loadPluginsIfEnabled();
  assert.ok(!BiliLoader.pluginOrder.includes(id));
  assert.ok(!BiliLoader.plugins[id]);
  fixture(path.join(BiliLoader.path.plugins, id), id, "2.0.0");
  loadPluginsIfEnabled();
  assert.ok(BiliLoader.pluginOrder.includes(id));
  assert.equal(BiliLoader.plugins[id].source, "user");
  assert.equal(BiliLoader.plugins[id].overridesBuiltin, false);
});

test("三个设置标签获得同尺寸图标，原生标签重建后没有重复图标", async t => {
  const ctx = await client(t, "<header></header><main><div></div></main>");
  const { PluginConfigView } = await import("../packages/core/src/renderer/views/PluginConfigView.js");
  const header = document.querySelector("header");
  const labels = '<li class="vui_tabs--nav-item"><span class="vui_tabs--nav-text"></span></li>'.repeat(3);
  Vue.render = (vnode, target) => {
    if (!vnode || !target) return;
    if (target === header) target.innerHTML = labels;
    else target.dataset.size = vnode.type().props.width;
  };
  const view = new PluginConfigView({}, ctx.signal);
  view.settings_wrapper = document.createElement("div");
  view.plugins_wrapper = document.createElement("div");
  view.renderTabs(header, document.querySelector("main div"), true);
  const sizes = () => [...header.querySelectorAll(".bc-tab-icon")].map(icon => icon.dataset.size);
  assert.deepEqual(sizes(), ["16","16","16"]);
  header.innerHTML = labels;
  await flush();
  assert.deepEqual(sizes(), ["16","16","16"]);
  assert.equal(header.querySelector("[data-bc-settings-tab]"), header.children[1]);
});

test("推荐页侧栏选择七种布局并同步设置，设置页隐藏搜索且离开即恢复", async t => {
  const ctx = await client(t, '<aside class="app_sidebar"><ul class="app_sidebar--pages-wrap"></ul><ul class="app_sidebar--settings"></ul></aside><div class="app_header--wrapper"><div class="app_header--right"><div class="header_search app_header--right-search"><div class="header_search--bg"></div><div class="header_search--input"><div class="header_search--ipt"><input><span class="search-icon"></span></div><div class="search-panel"></div></div></div></div></div><div class="home_recommends"><div class="app_home--video row"><div class="app_home--video-item col_3 col_sm_1_5"></div></div></div>', { "home-layout": "default" });
  const { mountLayout } = await import("../plugins/bilicat-icon-studio/src/layout.js");
  location.hash = "#/page/home/recommends";
  const sync = mountLayout(ctx);
  const root = document.documentElement;
  assert.equal(document.querySelector(".app_header--right .bc-layout-picker"), null);
  const cycle = document.querySelector(".app_sidebar .bc-layout-picker");
  const menu = document.querySelector("body > .bc-layout-menu");
  assert.equal(menu.children.length, 7);
  const trigger = cycle.querySelector("button");
  Object.assign(window, { innerWidth: 900, innerHeight: 500 });
  cycle.parentNode.getBoundingClientRect = () => ({ left: 0, right: 64, width: 64, height: 500, top: 0 });
  document.querySelector(".app_sidebar--pages-wrap").getBoundingClientRect = () => ({ width: 64, height: 260, bottom: 260 });
  document.querySelector(".app_sidebar--settings").getBoundingClientRect = () => ({ width: 64, height: 60, top: 440 });
  const pages = document.querySelector(".app_sidebar--pages-wrap");
  for (const top of [14, 82, 150, 218]) {
    const item = document.createElement("li");
    item.getBoundingClientRect = () => ({ top, bottom: top + 42, height: 42, width: 64 });
    pages.append(item);
  }
  trigger.getBoundingClientRect = () => ({ top: 286, height: 42 });
  Object.defineProperties(menu, { offsetWidth: { value: 178 }, offsetHeight: { value: 300 } });
  sync();
  assert.equal(cycle.style.top, "307px");
  trigger.click();
  assert.equal(menu.style.left, "72px");
  assert.equal(menu.style.top, "157px");
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  assert.ok(menu.hidden);
  trigger.click();
  document.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));
  assert.ok(menu.hidden);
  const rules = [...document.head.querySelector("style").sheet.cssRules].filter(rule => rule.selectorText);
  const card = document.querySelector(".col_sm_1_5");
  const property = (element, key) => rules.filter(rule => rule.style.getPropertyValue(key) &&
    !rule.selectorText.includes("::") && element.matches(rule.selectorText)).at(-1)?.style.getPropertyValue(key);
  for (const mode of ["cols-3","cols-4","cols-5","cols-6","list-2","list-1","default"]) {
    cycle.querySelector("button").click();
    assert.equal(menu.hidden, false);
    await menu.querySelector(`[data-mode="${mode}"]`).onclick();
    assert.ok(menu.hidden);
    assert.equal(ctx.config.get("home-layout"), mode);
    assert.equal(root.dataset.bcHomeLayout, mode === "default" ? undefined : mode);
    assert.equal(property(root, "--bc-columns"), mode === "default" ? undefined : mode.at(-1));
    assert.equal(property(card.parentNode, "grid-template-columns"), mode === "default" ? undefined : "repeat(var(--bc-columns), minmax(0, 1fr))");
  }
  await ctx.config.set("home-layout", "cols-4");
  assert.match(cycle.querySelector("button").textContent, /4列/);
  trigger.click();
  await menu.querySelector('[data-mode="cols-5"]').onclick();
  assert.equal(root.dataset.bcHomeLayout, "cols-5");
  const search = document.querySelector(".app_header--right-search");
  trigger.click();
  for (const page of ["dynamic", "mine", "home/live"]) {
    location.hash = "#/page/" + page;
    sync();
    assert.ok(!cycle.isConnected && !menu.isConnected);
  }
  location.hash = "#/page/settings";
  sync();
  assert.equal(property(search, "display"), "none");
  assert.ok(root.hasAttribute("data-bc-settings"));
  assert.ok(!cycle.isConnected);
  location.hash = "#/page/home/recommends";
  sync();
  assert.ok(!root.hasAttribute("data-bc-settings"));
  assert.ok(!search.parentNode.contains(cycle));
  for (const focused of [true, false]) {
    search.classList.toggle("search_active", focused);
    assert.equal(property(search, "position"), "relative");
    assert.equal(property(search.querySelector(".header_search--bg"), "display"), "none");
    assert.equal(property(search.querySelector(".header_search--input"), "width"), "100%");
    assert.equal(property(menu, "position"), "fixed");
    assert.equal(property(search, "height"), "32px");
    assert.ok(search.contains(document.querySelector(".search-icon")));
  }
  assert.ok(cycle.isConnected);
  trigger.click();
  ctx.dispose();
  assert.ok(!menu.isConnected);
  assert.ok(!cycle.isConnected);
});

async function pageActionsFixture(t, frame) {
  const resizeEvent = new Event("resize");
  const buttons = `<div class="fixed_buttons"><div class="fixed_buttons--wrapper">
    <div class="fixed_buttons--wrapper-btns" style="opacity:.9">
      <div class="fixed-button-tip--trigger"><button title="听视频" class="vui_button fixed-player-btn"><span data-tp="fixedBtn"></span></button></div><div class="fixed-button-tip--trigger">
        <button class="vui_button p_relative"><svg class="pe_none"></svg>
          <span class="gamepad-cursor" data-tp="fixedBtn"></span>
        </button></div>
    </div></div></div>`;
  const ctx = await client(t, `<div class="app_layout">
    <aside class="app_sidebar">
      <ul class="app_sidebar--pages-wrap">${'<li class="pages-item"></li>'.repeat(4)}</ul>
      <ul class="app_sidebar--settings"><li class="settings-item"></li></ul>
    </aside>
    <div class="app_layout--content"><div class="app_container">
      <div class="home_recommends"></div>${buttons}
      <div class="app_player">${buttons}</div><div class="live-room">${buttons}</div>
    </div></div></div>`, { ...require("../plugins/bilicat-icon-studio/defaults.json"), "bg-scope": "off" }, {}, frame);
  location.pathname = "/index.html";
  location.hash = "#/page/home/recommends";
  global.window = Object.assign(frame?.window ?? new EventTarget(), window);
  const side = document.querySelector(".app_sidebar");
  const rect = (top, height) => () => ({ left: 0, right: 66, width: 66, top, height, bottom: top + height });
  const rows = side.querySelectorAll(".pages-item");
  rows.forEach((row, i) => { row.getBoundingClientRect = rect(14 + i * 68, 42); });
  const avatar = side.querySelector(".settings-item");
  function resize(bottom, bounds) {
    side.getBoundingClientRect = bounds ? () => bounds : rect(0, bottom + 180);
    avatar.getBoundingClientRect = rect(bottom, 42);
    window.dispatchEvent(resizeEvent);
  }
  resize(620);
  const native = document.querySelector(".fixed_buttons--wrapper-btns");
  const original = native.outerHTML;
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  studio.onReady(ctx);
  function navigate(path) {
    location.hash = "#/page/" + path;
    studio.onPageLoaded(location.hash);
  }
  const action = name => side.querySelector(".bc-page-" + name + ":not([hidden])");
  return { ctx, side, native, original, navigate, action, resize };
}

test("首页只隐藏内容区悬浮按钮，侧栏点击原生刷新，关闭和停用恢复原节点", async t => {
  const { ctx, side, native, original, action } = await pageActionsFixture(t);
  const hidden = node => [...document.head.querySelectorAll("style")].some(style =>
    [...style.sheet.cssRules].some(rule => rule.style?.display === "none" && node.matches(rule.selectorText)));
  const refresh = native.querySelector(".fixed-button-tip--trigger button:not(.fixed-player-btn)");
  refresh.onclick = t.mock.fn();
  native.querySelector('[title="听视频"]').onclick = () => assert.fail("不应触发听视频");
  location.reload = () => assert.fail("不应重载窗口");
  assert.ok(hidden(native));
  for (const other of document.querySelectorAll(".app_player .fixed_buttons--wrapper-btns, .live-room .fixed_buttons--wrapper-btns")) {
    assert.ok(!hidden(other));
  }
  action("refresh").click();
  assert.equal(refresh.onclick.mock.callCount(), 1);
  function restored() {
    assert.ok(!hidden(native));
    assert.equal(native.outerHTML, original);
    assert.ok(refresh.isConnected);
    assert.equal(side.querySelector(".bc-page-refresh,.bc-page-top"), null);
  }
  await ctx.config.set("sidebar-page-actions", false);
  restored();
  await ctx.config.set("sidebar-page-actions", true);
  assert.ok(hidden(native));
  assert.equal(side.querySelectorAll(".bc-page-refresh").length, 1);
  ctx.dispose();
  restored();
});

test("滚动时侧栏跟随原生回顶按钮出现和收起，非推荐页跟在我的下方", async t => {
  const { side, native, navigate, action } = await pageActionsFixture(t);
  const picker = side.querySelector(".bc-layout-picker");
  assert.equal(picker.style.top, "307px");
  assert.equal(action("refresh").style.top, "375px");
  assert.equal(action("top"), null);
  // 客户端在滚过阈值时挂载回顶按钮，回顶后将其卸载。
  const top = document.createElement("button");
  top.title = "回到顶部";
  top.onclick = t.mock.fn(() => top.remove());
  native.prepend(top);
  await flush();
  assert.equal(action("top").style.top, "443px");
  action("top").click();
  await flush();
  assert.equal(top.onclick.mock.callCount(), 1);
  assert.equal(action("top"), null);
  navigate("dynamic");
  assert.ok(!picker.isConnected);
  assert.equal(action("refresh").style.top, "307px");
  native.querySelector("svg.pe_none").closest(".fixed-button-tip--trigger").remove();
  await flush();
  assert.equal(action("refresh"), null);
  const replacement = document.createElement("button");
  replacement.title = "刷新页面";
  replacement.onclick = t.mock.fn();
  native.append(replacement);
  await flush();
  action("refresh").click();
  assert.equal(replacement.onclick.mock.callCount(), 1);
});

test("插件中心停用后新窗口保留原生悬浮组，重新启用和停止脚本即时生效", async t => {
  const id = "bilicat-icon-studio";
  fs.cpSync(path.resolve(__dirname, "../plugins", id), path.join(BiliLoader.path.plugins, id), { recursive: true });
  loadPluginsIfEnabled();
  manager.setPluginEnabled(id, false);
  const nativeEvent = global.Event;
  t.after(() => { global.Event = nativeEvent; });
  const { jobs, worlds, ipc } = await startPreloads(t, { pageName: "index.html" });
  assert.equal(await jobs.get(id), null);
  const { native, original, action } = await pageActionsFixture(t, worlds.get(0));
  assert.equal(action("refresh"), null);
  assert.equal(native.outerHTML, original);
  manager.setPluginEnabled(id, true);
  assert.ok(action("refresh"));
  manager.setPluginEnabled(id, false);
  assert.equal(action("refresh"), null);
  assert.equal(native.outerHTML, original);
  manager.setPluginEnabled(id, true);
  ipc.emit("BiliLoader.pluginsStopped", {}, [id]);
  await flush();
  assert.equal(action("refresh"), null);
  assert.equal(native.outerHTML, original);
});

test("首页先收紧头像和工具间距，窗口变高、关闭或卸载后恢复原样", async t => {
  const resizeEvent = new Event("resize");
  const { ctx, native, side, resize, action } = await pageActionsFixture(t);
  const settings = side.querySelector(".app_sidebar--settings");
  const avatar = settings.firstElementChild;
  avatar.classList.add("pb_xs");
  avatar.style.color = "red";
  settings.insertAdjacentHTML("beforeend", '<li class="settings-item"></li>'.repeat(7));
  const original = settings.outerHTML;
  const top = document.createElement("button");
  top.title = "回到顶部";
  native.append(top);
  await flush();
  // linkedom 没有排版引擎，用实际匹配的样式还原底部对齐的工具列表。
  const rules = [...document.head.querySelectorAll("style")].flatMap(s => [...s.sheet.cssRules])
    .filter(rule => rule.selectorText?.includes("app_sidebar--settings"));
  const gap = (node, property, fallback) => {
    const rule = rules.find(r => r.style[property] && node.matches(r.selectorText));
    return rule ? parseFloat(rule.style[property]) : fallback;
  };
  let start = 446.5; // 三行结束于 464，头像至少要下移 31.5px。
  const measure = () => {
    resize(start);
    avatar.getBoundingClientRect = () => ({
      width: 32, height: 32, top: start + 20 - gap(avatar, "padding-bottom", 5)
        - gap(avatar, "margin-bottom", 15) + 6 * (15 - gap(avatar.nextElementSibling, "margin-bottom", 15)),
    });
    window.dispatchEvent(resizeEvent);
  };
  measure();
  assert.ok(action("top"));
  assert.ok(avatar.getBoundingClientRect().top >= 478);
  assert.equal(gap(avatar.nextElementSibling, "margin-bottom", 15), 11);
  start = 400;
  measure();
  assert.equal(action("top"), null);
  assert.ok(action("refresh"));
  start = 540;
  measure();
  assert.equal(gap(avatar.nextElementSibling, "margin-bottom", 15), 15);
  assert.ok(action("top"));
  start = 446.5;
  measure();
  await ctx.config.set("sidebar-page-actions", false);
  assert.equal(settings.outerHTML, original);
  await ctx.config.set("sidebar-page-actions", true);
  assert.ok(action("top"));
  ctx.dispose();
  assert.equal(settings.outerHTML, original);
});

test("侧栏沿用导航尺寸，头像留白少于 14px 时逐项收起", async t => {
  const { native, side, resize, action } = await pageActionsFixture(t);
  const picker = side.querySelector(".bc-layout-picker");
  side.querySelectorAll(".pages-item").forEach((row, i) => {
    const top = 98 + i * 67.5;
    row.getBoundingClientRect = () => ({ left: 1, width: 64, height: 47.5, top, bottom: top + 47.5 });
    row.innerHTML = '<svg viewBox="0 0 28 28" stroke="currentColor" stroke-width="1.9"></svg><p class="b_text"></p>';
    row.firstElementChild.getBoundingClientRect = () => ({ width: 26, height: 26, top, bottom: top + 26 });
    row.lastElementChild.getBoundingClientRect = () => ({ width: 64, height: 17, top: top + 30.5, bottom: top + 47.5 });
  });
  window.getComputedStyle = node => node.matches("svg") ? { strokeWidth: "1.9px" } :
    { fontSize: "12px", lineHeight: "16.2px" };
  const top = document.createElement("button");
  top.title = "回到顶部";
  native.append(top);
  await flush();
  resize(533);
  assert.equal(action("top"), null);
  assert.ok(action("refresh"));
  resize(496.875);
  assert.equal(action("refresh"), null);
  resize(429.375);
  assert.ok(picker.hidden);
  resize(564.375);
  assert.equal(action("top"), null);
  resize(564.5);
  const nodes = [picker, action("refresh"), action("top")];
  for (const [i, node] of nodes.entries()) {
    assert.ok(!node.hidden);
    const button = node === picker ? node.firstElementChild : node;
    assert.equal(node.style.top, 324.25 + (i + 1) * 67.5 + "px");
    assert.equal(button.style.width, "64px");
    assert.equal(button.style.height, "47.5px");
    assert.equal(button.style.fontSize, "12px");
    assert.equal(button.style.lineHeight, "16.2px");
    assert.equal(button.style.gap, "4.5px");
    const svg = button.querySelector("svg");
    assert.equal(svg.style.width, "26px");
    assert.equal(svg.style.height, "26px");
    assert.equal(svg.getAttribute("viewBox"), "0 0 28 28");
    assert.equal(svg.getAttribute("stroke-width"), "1.9");
  }
  const last = side.querySelector(".pages-item:last-child");
  last.firstElementChild.getBoundingClientRect = () => ({ width: 24, height: 24, bottom: 324.5 });
  window.getComputedStyle = node => node.matches("svg") ? { strokeWidth: "1.65px" } :
    { fontSize: "13px", lineHeight: "17px" };
  resize(600);
  for (const node of nodes) {
    const button = node === picker ? node.firstElementChild : node;
    assert.equal(button.style.fontSize, "13px");
    assert.equal(button.style.lineHeight, "17px");
    assert.equal(button.style.gap, "6.5px");
    assert.equal(button.querySelector("svg").style.width, "24px");
    assert.equal(button.querySelector("svg").getAttribute("stroke-width"), "1.65");
  }
});

test("小数尺寸侧栏按定位容器对齐，单个排列按钮也保留头像间距", async t => {
  const { ctx, native, side, resize, action } = await pageActionsFixture(t);
  const picker = side.querySelector(".bc-layout-picker");
  await ctx.config.set("sidebar-page-actions", false);
  resize(342);
  assert.equal(picker.hidden, false);
  resize(341.875);
  assert.equal(picker.hidden, true);
  const parent = {
    getBoundingClientRect: () => ({ left: 5.25, top: 6.5 }),
    clientTop: 1, clientLeft: 1, scrollTop: 0, scrollLeft: 0,
  };
  Object.defineProperty(picker, "offsetParent", { get() { return this.hidden ? null : parent; } });
  const top = document.createElement("button");
  top.title = "回到顶部";
  native.prepend(top);
  await ctx.config.set("sidebar-page-actions", true);
  resize(478.125, { left: 13.25, width: 36.5, height: 500, top: 0 });
  const nodes = [picker, action("refresh"), action("top")];
  for (const node of nodes) {
    assert.equal(parseFloat(node.style.left) + 6.25, 31.5);
    assert.ok(parseFloat((node === picker ? node.firstElementChild : node).style.width) <= 36.5);
  }
  const centers = nodes.map(node => parseFloat(node.style.top) + 7.5);
  assert.deepEqual(centers, [307, 375, 443]);
});

test("原生侧栏被移除时恢复右下角原生操作，侧栏回来后重新接管", async t => {
  const { side, native, action } = await pageActionsFixture(t);
  const covered = () => [...document.head.querySelectorAll("style")].some(style =>
    [...style.sheet.cssRules].some(rule => rule.style?.display === "none" && native.matches(rule.selectorText)));
  assert.ok(covered());
  const parent = side.parentNode;
  side.remove();
  await flush();
  assert.ok(!covered());
  parent.prepend(side);
  await flush();
  assert.ok(covered());
  assert.ok(action("refresh"));
});

function comment(host, mid) {
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [];
  shadow.innerHTML = `<bili-comment-user-info></bili-comment-user-info>`;
  const user = shadow.firstElementChild.attachShadow({ mode: "open" });
  user.adoptedStyleSheets = [];
  user.innerHTML = `<div id="user-name" data-user-profile-id="${mid}"><a style="color: rgb(251, 114, 153)">昵称</a></div>`;
  return user;
}

test("动态嵌套评论共享播放器调色板，切回粉色保留原样式和用户字体", async t => {
  const ctx = await client(t, "", { "ui-accent-global": true, "ui-accent": "blue", "font-name": "MiSans" });
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  studio.onReady(ctx);
  const host = document.createElement("bili-comments");
  const user = comment(host, "55");
  const original = {};
  user.adoptedStyleSheets.push(original);
  document.body.append(host);
  await flush();
  const [base, palette, font] = user.adoptedStyleSheets;
  assert.equal(base, original);
  assert.match(palette.css, /--Pi5: #2799E6/);
  assert.match(font.css, /MiSans/);
  assert.equal(document.adoptedStyleSheets[0], palette);
  await ctx.config.set("ui-accent", "pink");
  assert.deepEqual(user.adoptedStyleSheets, [base, font]);
  assert.equal(user.querySelector("a").getAttribute("style"), "color: rgb(251, 114, 153)");
  await ctx.config.set("font-name", "");
  assert.deepEqual(user.adoptedStyleSheets, [base]);
});

test("停用字体后，迟到的字体读取不会覆盖系统默认字体", async t => {
  const ctx = await client(t, "", { "font-file": "font-x.ttf" });
  const pending = Promise.withResolvers();
  ctx.ipc = { invoke: () => pending.promise };
  (await import("../plugins/bilicat-icon-studio/src/renderer.js")).onReady(ctx);
  await ctx.config.set("font-file", "");
  pending.resolve("YWJj");
  await flush();
  assert.equal(document.adoptedStyleSheets.length, 0);
  await ctx.config.set("font-file", "font-new.woff2");
  await flush();
  const [face] = document.adoptedStyleSheets;
  assert.match(face.css, /@font-face.*data:font\/woff2;base64,YWJj/s);
  await ctx.config.set("font-video", false);
  assert.deepEqual(document.adoptedStyleSheets, [face]);
  await ctx.config.set("font-video", true);
  assert.equal(document.adoptedStyleSheets[0], face);
  assert.equal(document.adoptedStyleSheets.length, 2);
  ctx.dispose();
  assert.equal(document.adoptedStyleSheets.length, 0);
});

test("合集和分 P 过滤自动接续，手动下一集、列表外单片和关开关不受影响", async t => {
  const media = { changeP: value => value.offset };
  const original = media.changeP;
  const ugc = { sectionList: [{}], pages: [{}] };
  const ctx = await client(t, "", {}, { useUgcStore: ugc, useMediaListStore: media });
  window.biliPlayer = { isEnded: () => true };
  (await import("../plugins/bililoader-extension/src/renderer.js")).onReady(ctx);
  const next = action => media.changeP({ offset: 1, auto: true, config: { stats: { spmIdFrom: "333.40169.video." + action } } });
  assert.equal(next("0"), 1);
  await ctx.config.set("stop-auto-next", true);
  assert.equal(next("0"), false);
  assert.equal(next("player_next"), 1);
  ugc.sectionList = [];
  assert.equal(next("0"), 1);
  ugc.pages.push({});
  assert.equal(media.changeP({ auto: true, offset: 1, config: null, alt: null }), false);
  assert.equal(next("media_session_nexttrack"), 1);
  await ctx.config.set("stop-auto-next", false);
  assert.equal(media.changeP, original);
});

test("隐藏认亲时旧名单、快照和注册配置均不生效，本人称号可以独立开关", async t => {
  const ctx = await client(t, '<bili-comments></bili-comments><div class="reply-item"><span class="user-name" data-mid="27"></span></div>', {
    ...funDefaults(), badges: true, friends: "27", register: true,
    service: "https://cats.example", snapshot: "https://cats.example/u",
  }, { UserInfoStore: { userInfo: { isLogin: true, mid: 12 } } });
  location.pathname = "/index.html";
  const root = comment(document.querySelector("bili-comments"), "12");
  const request = t.mock.method(global, "fetch", async () => Response.json({}));
  (await import("../plugins/bilicat-fun/src/renderer.js")).onReady(ctx);
  const selector = '[title="BiliCat 哔哩猫用户"]';
  assert.ok(!root.querySelector(selector));
  assert.ok(!document.querySelector(selector));
  await ctx.config.set("self", true);
  assert.ok(root.querySelector(selector));
  await ctx.config.set("badges", false);
  const mark = root.querySelector(selector);
  assert.equal(mark.textContent, "小奶猫");
  const image = mark.querySelector("img");
  assert.equal(image.src, ctx.assets.url("avatar.jpg"));
  image.dispatchEvent(new Event("error"));
  assert.equal(mark.querySelector("img"), null);
  assert.equal(mark.textContent, "小奶猫");
  await ctx.config.set("badges", true);
  await ctx.config.set("self", false);
  assert.ok(!root.querySelector(selector));
  assert.ok(!document.querySelector(selector));
  assert.equal(request.mock.callCount(), 0);
});

test("启用认亲功能时离线匹配本人和好友，UID 复用及关闭时移除徽章", async t => {
  const ctx = await client(t, '<bili-comments></bili-comments><div class="reply-item"><span class="user-name" data-mid="27"></span></div>', {
    ...require("../plugins/bilicat-fun/defaults.json"), friends: "27, 51",
  }, { UserInfoStore: { userInfo: { isLogin: true, mid: 12 } } });
  const user = comment(document.querySelector("bili-comments"), "12");
  const fetch = t.mock.method(global, "fetch", () => assert.fail("离线模式不应联网"));
  const { mountBadges } = await import("../plugins/bilicat-fun/src/badges.js");
  mountBadges(ctx, { recognition: true });
  const marks = root => root.querySelectorAll('[title="BiliCat 哔哩猫用户"]').length;
  assert.equal(marks(user) + marks(document), 0);
  await ctx.config.set("badges", true);
  assert.equal(marks(user), 0);
  await ctx.config.set("self", true);
  assert.equal(marks(user), 1);
  assert.equal(marks(document), 1);
  await ctx.config.set("self", false);
  assert.equal(marks(user), 0);
  user.querySelector("#user-name").dataset.userProfileId = "51";
  await flush();
  assert.equal(marks(user), 1);
  await ctx.config.set("badges", false);
  assert.equal(marks(user) + marks(document), 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test("仅开启认亲才匿名下载固定 gzip 快照，不附带本机 UID", async t => {
  const url = "https://example.org/members.json.gz";
  const ctx = await client(t, '<div class="reply-item"><span data-mid="98" class="user-name"></span></div>', { snapshot: url, friends: "27" });
  const request = t.mock.method(global, "fetch", async () => new Response(gzipSync('{"uids":["98"]}')));
  (await import("../plugins/bilicat-fun/src/badges.js")).mountBadges(ctx, { recognition: true });
  assert.equal(request.mock.callCount(), 0);
  const ready = Promise.withResolvers();
  const observer = new MutationObserver(() => ready.resolve());
  observer.observe(document.body, { subtree: true, childList: true });
  await ctx.config.set("badges", true);
  await ready.promise;
  observer.disconnect();
  const [address, options] = request.mock.calls[0].arguments;
  assert.equal(address, url);
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.ok(document.querySelector("[aria-label]"));
  ctx.dispose();
  assert.ok(!document.querySelector("[aria-label]"));
});

test("点赞生成七枚猫爪，600ms、关闭特效和减少动态效果都不会残留", async t => {
  const ctx = await client(t, '<div class="app_toolbar"><div class="like"></div></div>', { ...require("../plugins/bilicat-fun/defaults.json") });
  let reduced = false;
  window.matchMedia = () => ({ matches: reduced });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const button = document.querySelector(".like");
  const proto = Object.getPrototypeOf(button);
  proto.animate = () => {};
  t.after(() => { delete proto.animate; });
  (await import("../plugins/bilicat-fun/src/renderer.js")).onReady(ctx);
  const count = () => document.querySelectorAll("svg").length;
  button.click();
  assert.equal(count(), 7);
  t.mock.timers.tick(600);
  assert.equal(count(), 0);
  reduced = true;
  button.click();
  assert.equal(count(), 0);
  reduced = false;
  button.click();
  await ctx.config.set("paws", false);
  assert.equal(count(), 0);
  button.click();
  assert.equal(count(), 0);
});

test("首页过滤识别 Request 和缺少 aid 的推广卡，不按标题误杀普通投稿", async () => {
  const source = fs.readFileSync(path.resolve(__dirname, "../plugins/bililoader-extension/src/modules/feed-filter/inject.js"), "utf8");
  const item = [{ goto: "ad" }, { goto: "ad", business_info: { archive: {} } }, { goto: "av", title: "广告" }];
  const window = { fetch: async () => Response.json({ data: { item } }) };
  const flags = new Set(["filter-ad"]);
  require("node:vm").runInNewContext(source, { window, Response, ctx: { config: { get: k => flags.has(k) } } });
  async function feed() {
    const response = await window.fetch(new Request("https://api.bilibili.com/x/web-interface/index/top/feed/rcmd"));
    return (await response.json()).data.item;
  }
  assert.deepEqual(await feed(), item.slice(1));
  flags.add("filter-rocket-ad");
  assert.deepEqual(await feed(), [item[2]]);
  flags.delete("filter-ad");
  assert.deepEqual(await feed(), [item[0], item[2]]);
});

const funDefaults = () => ({ ...require("../plugins/bilicat-fun/defaults.json") });

test("账号卡只读展示等级区间、剩余经验、天数和任务，关闭后立即移除", async t => {
  const userInfo = { isLogin: true, mid: 42, level_info: { current_level: 4, current_exp: 2000, current_min: 1500, next_exp: 3000 } };
  const ctx = await client(t, '<div class="app_settings"><div class="settings_content--item login-item"><div class="user-info"></div><div class="bl-account-switcher"></div></div></div>', funDefaults(), { UserInfoStore: { userInfo } });
  const fetch = t.mock.method(global, "fetch", async url => Response.json({ code: 0, data: url.endsWith("/nav") ? userInfo : { login: true, watch: true, share: false, coins: 30 } }));
  const fun = await import("../plugins/bilicat-fun/src/renderer.js");
  fun.onPageLoaded("#/page/settings", ctx);
  await flush();
  const panel = document.querySelector(".login-item > .bc-exp");
  assert.match(panel.textContent, /1000 经验.*不投币\(\+15\/天\)约 67 天.*投满币\(\+65\/天\)约 16 天/);
  assert.match(panel.querySelector("div").title, /登录5.*观看5.*分享5.*投满5币.*65/);
  assert.equal(panel.querySelectorAll(".done").length, 2);
  assert.match(panel.textContent, /投币 30\/50/);
  assert.equal(fetch.mock.callCount(), 2);
  const [url, options] = fetch.mock.calls.find(call => call.arguments[0].endsWith("/reward")).arguments;
  assert.equal(url, "https://api.bilibili.com/x/member/web/exp/reward");
  assert.equal(options.credentials, "include");
  assert.equal(options.method || "GET", "GET");
  await ctx.config.set("experience", false);
  assert.ok(!panel.isConnected);
  assert.ok(document.querySelector(".bl-account-switcher"));
  ctx.dispose();
  assert.equal(document.head.querySelector("style"), null);
});

test("满级账号在任务接口失败时保留满级标记，游客不请求", async t => {
  const userInfo = { mid: 7, level_info: { current_level: 6, current_exp: 28800, next_exp: "--" } };
  const ctx = await client(t, '<div class="app_settings"><div class="settings_content--item login-item"><div class="user-info"></div></div></div>', funDefaults(), { UserInfoStore: { userInfo } });
  const fetch = t.mock.method(global, "fetch", async () => { throw Error(); });
  const { mountAccount } = await import("../plugins/bilicat-fun/src/account.js");
  mountAccount(ctx);
  assert.equal(fetch.mock.callCount(), 0);
  userInfo.isLogin = true;
  await ctx.config.set("experience", true);
  await flush();
  assert.match(document.body.textContent, /已满级.*暂不可用/);
});

test("评论称号紧跟 LV，公开快照只接受短文本，切换本人优先本地成长", async t => {
  const userInfo = { mid: 18, isLogin: true };
  const ctx = await client(t, "<bili-comments></bili-comments>", { ...funDefaults(), badges: true, self: true, snapshot: "https://example.org/u", clock: { total: 36000000 } }, { UserInfoStore: { userInfo } });
  const root = comment(document.querySelector("bili-comments"), "23");
  const level = document.createElement("div");
  level.id = "user-level";
  root.append(level);
  t.mock.method(global, "fetch", async () => Response.json({ 23: "沙发干饭猫", 24: "<script>" }));
  (await import("../plugins/bilicat-fun/src/badges.js")).mountBadges(ctx, { recognition: true });
  await flush();
  assert.equal(level.nextElementSibling.textContent, "沙发干饭猫");
  root.querySelector("#user-name").dataset.userProfileId = "18";
  await flush();
  assert.equal(level.nextElementSibling.textContent, "熬夜刷番大橘");
  const avatar = level.nextElementSibling.querySelector("img");
  await ctx.config.set("clock", { total: 0 });
  assert.equal(level.nextElementSibling.textContent, "小奶猫");
  assert.ok(avatar && level.nextElementSibling.querySelector("img") === avatar);
  root.querySelector("#user-name").dataset.userProfileId = "24";
  await flush();
  assert.equal(level.nextElementSibling, null);
});

test("自动认亲仅主窗口明确开启并填写地址后匿名发送 UID 和称号，关闭取消请求", async t => {
  const ctx = await client(t, "", funDefaults(), { UserInfoStore: { userInfo: { mid: 42, isLogin: true } } });
  location.pathname = "/index.html";
  const fetch = t.mock.method(global, "fetch", async () => Response.json({}));
  const poll = t.mock.method(global, "setInterval");
  const unpoll = t.mock.method(global, "clearInterval");
  (await import("../plugins/bilicat-fun/src/badges.js")).mountRegistration(ctx);
  await ctx.config.set("service", "https://cats.example/");
  await ctx.config.set("register", "false");
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(poll.mock.callCount(), 0);
  await ctx.config.set("register", true);
  assert.equal(poll.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://cats.example/register");
  assert.deepEqual(JSON.parse(options.body), { uid: "42", title: "小奶猫" });
  assert.equal(options.credentials, "omit");
  assert.equal(options.redirect, "error");
  assert.equal(options.referrerPolicy, "no-referrer");
  await ctx.config.set("register", false);
  assert.ok(options.signal.aborted);
  assert.ok(unpoll.mock.calls.some(call => call.arguments[0] === poll.mock.calls[0].result));
});

test("历史按钮默认不接管，问号打开设置或永久关闭，合集阻止越界，单视频恢复历史", async t => {
  const calls = [];
  const ugc = { cid: 5, allEpisodes: [{ cid: 5 }, { cid: 6 }], ugcChange: event => calls.push(event.offset) };
  const ctx = await client(t, '<div class="app_player--header-left"><div class="app-changep"><span class="app-changep--icon change-left app-changep-disabled" title="历史"></span><span class="app-changep--icon change-right"></span></div></div>', funDefaults(), { useUgcStore: ugc });
  ctx.ipc = { async invoke(name) { calls.push(name); } };
  (await import("../plugins/bilicat-fun/src/navigation.js")).mountNavigation(ctx);
  const group = document.querySelector(".app-changep");
  const [prev, next] = group.querySelectorAll("span");
  next.click();
  assert.deepEqual(calls, []);
  const help = group.nextElementSibling;
  const [toggle, open, close] = help.querySelectorAll("button");
  assert.equal(group.contains(toggle), false);
  toggle.click();
  help.dispatchEvent(new Event("mouseleave"));
  assert.ok(help.classList.contains("open"));
  document.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));
  assert.ok(!help.classList.contains("open"));
  toggle.click();
  document.body.click();
  assert.ok(!help.classList.contains("open"));
  toggle.click();
  open.click();
  close.click();
  assert.deepEqual(calls, ["settings"]);
  assert.equal(ctx.config.get("hint"), false);
  assert.ok(!help.isConnected);
  await ctx.config.set("episodes", true);
  prev.click();
  next.click();
  ugc.cid = 6;
  next.click();
  prev.click();
  assert.deepEqual(calls, ["settings", 1, -1]);
  ugc.allEpisodes = [];
  ugc.pages = [{ cid: 6 }];
  await ctx.config.set("hideArrows", false);
  next.click();
  assert.equal(prev.title, "历史");
  assert.equal(calls.length, 3);
  ugc.pages.push({ cid: 7 });
  next.click();
  assert.equal(calls.length, 4);
  ctx.dispose();
  next.click();
  assert.equal(calls.length, 4);
});

test("三套侧栏底部图标的可见轮廓居中、大小相近且同套描边一致", async t => {
  const keys = ["upload", "message", "watch-later", "favorite", "history", "bilicat", "settings"];
  const ctx = await client(t, `<ul class="app_sidebar--settings">
    <li class="settings-item" title="投稿"><svg></svg></li>
    <li class="settings-item message"><svg></svg></li>
    <li class="settings-item" title="设置"><svg></svg></li></ul>`,
    structuredClone(require("../plugins/bilicat-icon-studio/defaults.json")));
  const { mountSidebar } = await import("../plugins/bilicat-icon-studio/src/sidebar.js");
  mountSidebar(ctx, () => {});
  for (const pack of ["bilicat", "duotone", "minimal"]) {
    if (pack !== "bilicat") await ctx.config.set("sidebar-icon-pack", pack);
    assert.equal(ctx.config.get("sidebar-icon-pack"), pack);
    const icons = [...document.querySelectorAll(".bc-custom-icon-slot > svg")];
    assert.equal(icons.length, keys.length);
    const stroke = Number(icons[0].getAttribute("stroke-width"));
    assert.ok(stroke >= 1.5 && stroke <= 1.85);
    for (const [i, svg] of icons.entries()) {
      const name = pack + "/" + keys[i];
      assert.equal(svg.getAttribute("viewBox"), "0 0 24 24", name);
      assert.equal(Number(svg.getAttribute("stroke-width")), stroke, name);
      assert.equal(svg.getAttribute("stroke"), "currentColor", name);
      assert.equal(svg.querySelector("[transform], [stroke-width]"), null, name);
      // linkedom 没有 getBBox。外轮廓使用绝对坐标，曲线极值落在端点上。
      const points = [];
      for (const shape of svg.querySelectorAll("path, rect, circle")) {
        if (shape.getAttribute("stroke") === "none") continue;
        const attr = key => Number(shape.getAttribute(key));
        if (shape.localName === "path") {
          const d = shape.getAttribute("d");
          assert.match(d, /^[MLQCZ\d. ,]+$/, name);
          const coords = d.match(/[\d.]+/g).map(Number);
          for (let j = 0; j < coords.length; j += 2) points.push([coords[j], coords[j + 1]]);
        } else if (shape.localName === "rect") {
          points.push([attr("x"), attr("y")], [attr("x") + attr("width"), attr("y") + attr("height")]);
        } else {
          for (const r of [-attr("r"), attr("r")]) points.push([attr("cx") + r, attr("cy") + r]);
        }
      }
      for (const axis of [0, 1]) {
        const values = points.map(p => p[axis]);
        const min = Math.min(...values), max = Math.max(...values);
        const size = max - min + stroke;
        assert.ok(size >= 18.5 && size <= 20.1, name + " " + size);
        assert.ok(Math.abs((min + max) / 2 - 12) <= 0.3, name);
      }
    }
  }
});

test("三套主题图标随客户端深浅色动态更新，停用恢复原图标", async t => {
  const ctx = await client(t, '<ul class="app_sidebar--settings"><li class="settings-item theme"><svg></svg></li></ul>', { "sidebar-icon-pack": "bilicat" });
  const { mountSidebar } = await import("../plugins/bilicat-icon-studio/src/sidebar.js");
  mountSidebar(ctx, () => {});
  const icon = () => document.querySelector(".bc-custom-icon-slot").innerHTML;
  for (const pack of ["bilicat", "duotone", "minimal"]) {
    await ctx.config.set("sidebar-icon-pack", pack);
    const light = icon();
    document.documentElement.classList.add("bili_dark");
    await flush();
    assert.notEqual(icon(), light);
    document.documentElement.classList.remove("bili_dark");
    await flush();
    assert.equal(icon(), light);
  }
  ctx.dispose();
  assert.equal(document.querySelector(".bc-custom-icon-slot"), null);
});

test("播放窗口请求到达时，主窗口先导航再等设置视图就绪并定位，重进页面不重复跳转", async t => {
  const ctx = await client(t, "", funDefaults());
  location.pathname = "/index.html";
  const destinations = [];
  window.app.__vue_app__.config = { globalProperties: { $router: { push(route) { destinations.push(route); } } } };
  const old = global.requestAnimationFrame;
  global.requestAnimationFrame = fn => fn();
  t.after(() => { global.requestAnimationFrame = old; });
  const nav = await import("../plugins/bilicat-fun/src/navigation.js");
  nav.mountNavigation(ctx);
  await ctx.config.set("openSettings", Date.now());
  assert.deepEqual(destinations, ["/page/settings"]);
  const view = { openSection() { destinations.push("工坊"); } };
  nav.settingsReady(view, ctx.onDispose);
  nav.settingsReady(view, ctx.onDispose);
  assert.deepEqual(destinations, ["/page/settings", "工坊"]);
});

test("异步加载的等级徽章插到昵称后，猫牌随之移到等级右侧", async t => {
  const ctx = await client(t, "<bili-comments></bili-comments>", { ...funDefaults(), badges: true, friends: "23" });
  const root = comment(document.querySelector("bili-comments"), "23");
  (await import("../plugins/bilicat-fun/src/badges.js")).mountBadges(ctx, { recognition: true });
  const mark = root.querySelector("[aria-label]");
  const level = document.createElement("div");
  level.id = "user-level";
  root.append(level);
  await flush();
  assert.equal(level.nextElementSibling, mark);
  ctx.dispose();
  assert.equal(level.nextElementSibling, null);
});

async function playerFixture(t) {
  const ctx = await client(t, '<div class="bpx-player-dm-setting-left"><div class="bpx-player-dm-setting-left-more"></div></div><div class="bpx-player-contextmenu"></div>',
    structuredClone(require("../plugins/bilicat-danmaku-filter/defaults.json")));
  let bvid = "BV123";
  const native = dm => dm.native || 0;
  const fn = { filter: native };
  const x = { config: { fn }, fresh: t.mock.fn() };
  window.biliPlayer = { getManifest: () => ({ bvid }), danmaku: { getDanmakuX: () => x } };
  const old = global.requestAnimationFrame;
  global.requestAnimationFrame = cb => cb();
  t.after(() => { global.requestAnimationFrame = old; });
  (await import("../plugins/bilicat-danmaku-filter/src/renderer.js")).onReady(ctx);
  const line = text => {
    const el = document.createElement("div");
    el.className = "bili-danmaku-x-dm";
    el.textContent = text;
    document.body.append(el);
    return el;
  };
  return { ctx, fn, native, line, change: key => { bvid = key; } };
}

test("本视频回车添加后立即过滤，换源不串词，原生屏蔽优先，停用恢复回调", async t => {
  const { ctx, fn, native, change } = await playerFixture(t);
  const input = document.querySelector(".bpx-player-dm-setting-left-more").previousElementSibling.querySelector("input");
  input.value = "结局";
  input.dispatchEvent(Object.assign(new Event("keydown"), { key: "Enter" }));
  await flush();
  assert.deepEqual(ctx.config.get("videoWords"), { BV123: ["结局"] });
  assert.equal(fn.filter({ text: "结局", native: 9 }), 9);
  assert.equal(fn.filter({ text: "结局" }), 12);
  change("BV456");
  assert.equal(fn.filter({ text: "结局" }), 0);
  await ctx.config.set("globalWords", ["/剧.*透/", "全局"]);
  for (const key of ["BV123","BV456",undefined]) {
    change(key);
    assert.ok(fn.filter({ text: "全局" }));
    assert.ok(fn.filter({ text: "剧！透" }));
  }
  ctx.dispose();
  assert.equal(fn.filter, native);
  assert.equal(document.querySelector(".bc-dm"), null);
});

test("导入拒绝危险或损坏的正则，逐项关闭钓鱼和单条复读，保留正常弹幕", async t => {
  const { words, videoKey } = await import("../plugins/bilicat-danmaku-filter/src/rules.js");
  for (const bad of ["/(a+)+$/", "/[x/", "/a*a*/", "/.*/", "/(a|aa)+/", {}, ""]) assert.throws(() => words(["有效", bad]));
  assert.equal(videoKey({ getManifest: () => ({ aid: 88 }) }), "av88");
  const { ctx, fn } = await playerFixture(t);
  for (const text of ["我是给我是给我是给","哈哈哈哈哈","（不复制此弹幕的是给）","不 发 就 是"]) assert.ok(fn.filter({ text }));
  assert.equal(fn.filter({ text: "今天天气好" }), 0);
  await ctx.config.set("bait", false);
  assert.equal(fn.filter({ text: "复制此弹幕" }), 0);
  assert.ok(fn.filter({ text: "哈哈哈" }));
  await ctx.config.set("repeater", false);
  assert.equal(fn.filter({ text: "哈哈哈" }), 0);
});

test("15 秒内全半角与标点差异合并计数，超时重开，关闭后还原", async t => {
  const { ctx, line } = await playerFixture(t);
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const a = line("（Ａ B）"), b = line("ab!"), c = line("a b");
  await flush();
  assert.equal(a.dataset.bcCount, "×3");
  assert.ok(b.hasAttribute("data-bc-muted") && c.hasAttribute("data-bc-muted"));
  now += 15001;
  const d = line("AB");
  await flush();
  assert.ok(!d.hasAttribute("data-bc-muted"));
  await ctx.config.set("deduplicate", false);
  assert.equal(document.querySelector("[data-bc-count],[data-bc-muted]"), null);
});

test("弹幕右键仅屏蔽本视频，菜单打开后切视频取消操作，关闭开关不再出现", async t => {
  const { ctx, line, change } = await playerFixture(t);
  const el = line("结局");
  const menu = () => document.querySelector(".bc-dm-quick");
  const right = () => el.dispatchEvent(new Event("contextmenu", { bubbles: true }));
  right();
  change("BV456");
  menu().click();
  assert.deepEqual(ctx.config.get("videoWords"), {});
  await flush();
  right();
  menu().click();
  await flush();
  assert.deepEqual(ctx.config.get("videoWords"), { BV456: ["结局"] });
  assert.ok(el.hasAttribute("data-bc-muted"));
  await ctx.config.set("quickBlock", false);
  right();
  assert.equal(menu(), null);
});

test("字体入口位于常规卡片下拉框旁并聚焦选择字体文件按钮，设置页卸载移除", async t => {
  const ctx = await client(t, '<div class="app_settings"><div class="settings_content--item login-item"></div><div class="settings_content--item theme-item"><div class="mt_md"><p>字体选择：</p><div class="dropdown"></div></div></div><div class="bc-font-controls"><button>选择字体文件</button><button>恢复默认字体</button></div></div>');
  const old = global.requestAnimationFrame;
  global.requestAnimationFrame = cb => cb();
  t.after(() => { global.requestAnimationFrame = old; });
  const field = document.querySelector(".bc-font-controls button");
  field.scrollIntoView = t.mock.fn();
  field.focus = t.mock.fn();
  const view = { openSection: t.mock.fn() };
  (await import("../plugins/bilicat-icon-studio/src/font.js")).mountFontShortcut(view, ctx);
  const link = document.querySelector(".dropdown + .bc-font-link");
  link.click();
  assert.equal(view.openSection.mock.callCount(), 1);
  assert.equal(field.focus.mock.callCount(), 1);
  assert.equal(field.scrollIntoView.mock.calls[0].arguments[0].behavior, "smooth");
  ctx.dispose();
  assert.ok(!link.isConnected);
});

test("趣味与外观设置的原生按钮和输入均有圆角底色，文件选择器不占据页面", async t => {
  const ctx = await client(t, "", { ...funDefaults(), ...require("../plugins/bilicat-icon-studio/defaults.json") });
  const items = [];
  const view = { bind(_, key) { return key; }, createSettingsItem(item) { items.push(...item.children); } };
  for (const name of ["bilicat-fun","bilicat-icon-studio"]) {
    (await import("../plugins/" + name + "/src/renderer.js")).onSettingsPageLoaded(view, ctx);
  }
  function render(vnode, parent) {
    if (typeof vnode?.type === "function") return render(vnode.type(), parent);
    if (typeof vnode?.type !== "string") return;
    const el = document.createElement(vnode.type);
    el.className = vnode.props?.class || "";
    if (vnode.props?.type) el.type = vnode.props.type;
    if (Array.isArray(vnode.children)) vnode.children.forEach(v => render(v, el));
    else el.textContent = vnode.children || "";
    parent.append(el);
  }
  assert.ok(items.includes("paws"));
  assert.ok(items.includes("self"));
  for (const key of ["badges", "register"]) assert.ok(!items.includes(key), key);
  items.forEach(item => render(item, document.body));
  for (const label of ["清零时长","选择字体文件","上传壁纸","恢复默认字体"]) assert.ok(document.body.textContent.includes(label));
  assert.equal(document.querySelector(".bc-font-controls input"), null);
  assert.deepEqual([...document.querySelectorAll(".bc-font-controls button")].map(el => el.textContent), ["选择字体文件", "恢复默认字体"]);
  assert.equal(document.querySelector('input[type="file"]'), null);
  const rules = sharedRules();
  for (const el of document.querySelectorAll("button,input,select")) {
    const rule = rules.find(r => r.style.background && r.style["border-radius"] && el.matches(r.selectorText));
    assert.ok(rule, el.outerHTML);
  }
});

function sharedRules() {
  const style = document.createElement("style");
  const css = fs.readFileSync(path.join(__dirname, "../packages/core/src/renderer/assets/styles.css"), "utf8");
  // linkedom 的 CSSOM 不解析匿名 @layer，只加载后面的通用控件与玻璃样式。
  style.textContent = css.slice(css.indexOf(".bc-btn, .bc-input"));
  document.head.append(style);
  return [...style.sheet.cssRules].filter(rule => rule.selectorText);
}

test("仅设置壁纸共享磨砂底色，滚动卡片无独立模糊，离开页面时还原", async t => {
  const ctx = await client(t, '<div class="app_settings"><div class="bl-plugin-card"></div><div class="bc-card"></div></div>',
    { ...require("../plugins/bilicat-icon-studio/defaults.json"), "bg-scope": "settings" });
  const rules = sharedRules();
  const glass = el => rules.some(rule => rule.style["background-color"] === "var(--bc-glass)" && el.matches(rule.selectorText));
  const sync = (await import("../plugins/bilicat-icon-studio/src/wallpaper.js")).mountWallpaper(ctx);
  const cards = [...document.querySelectorAll(".bl-plugin-card,.bc-card")];
  assert.ok(cards.every(el => !glass(el)));
  location.hash = "#/page/settings";
  sync();
  assert.ok(cards.every(glass));
  assert.ok(cards.every(el => !rules.some(rule => rule.style["backdrop-filter"] && el.matches(rule.selectorText))));
  location.hash = "#/page/home";
  sync();
  assert.ok(cards.every(el => !glass(el)));
});

test("播放器和设置中心五项开关双向同步，按视频清空不动全局规则", async t => {
  const { ctx, fn } = await playerFixture(t);
  const { onSettingsPageLoaded } = await import("../plugins/bilicat-danmaku-filter/src/renderer.js");
  const host = document.createElement("div");
  const { PluginConfigView } = await import("../packages/core/src/renderer/views/PluginConfigView.js");
  const { renderSetting } = await import("../packages/core/src/renderer/components/SettingRow.js");
  const view = new PluginConfigView(ctx.config, ctx.signal);
  onSettingsPageLoaded(view, ctx);
  const [editor, ...controls] = view.sections()[0].children;
  editor.props.onVnodeMounted({ el: host });
  const rows = () => controls.map(renderSetting);
  const panel = document.querySelector(".bc-dm-player");
  const switches = root => [...root.querySelectorAll(".bc-dm-switches button")];
  assert.equal(rows().length, 5);
  assert.ok(panel.textContent.includes("拦截「xx是小狗」类弹幕"));
  assert.equal(switches(host).length, 0);
  assert.equal(host.querySelector("select option:last-child").disabled, true);
  assert.equal(host.querySelector("select").parentNode.textContent.includes("导入导出"), true);
  for (let i = 0; i < 5; i++) {
    assert.equal(switches(panel)[i].getAttribute("aria-pressed"), "true");
    assert.equal(rows()[i].children[1].props.role, "switch");
    await rows()[i].children[1].props.onClick();
    assert.equal(switches(panel)[i].getAttribute("aria-pressed"), "false");
    await switches(panel)[i].onclick();
    assert.equal(rows()[i].children[1].props["aria-checked"], true);
  }
  await ctx.config.set("globalWords", ["全局"]);
  await ctx.config.set("videoWords", { BV123: ["本集"], BV987: ["另一个"] });
  const button = label => [...host.querySelectorAll("button")].find(el => el.textContent === label);
  const scope = host.querySelector("select");
  scope.onchange({ target: { value: "BV123" } });
  await button("清空本视频").onclick();
  assert.deepEqual(ctx.config.get("videoWords"), { BV987: ["另一个"] });
  assert.equal(fn.filter({ text: "本集" }), 0);
  assert.ok(fn.filter({ text: "全局" }));
});

test("播放器复用弹幕节点时刷新计数、隐藏标记与新内容", async t => {
  const { line } = await playerFixture(t);
  const el = line("Hello!");
  await flush();
  el.textContent = "Hello!";
  await flush();
  assert.equal(el.dataset.bcCount, "×2");
  el.textContent = "哈哈哈哈";
  await flush();
  assert.ok(el.hasAttribute("data-bc-muted"));
  assert.ok(!el.hasAttribute("data-bc-count"));
  el.textContent = "新的弹幕";
  await flush();
  assert.ok(!el.hasAttribute("data-bc-muted"));
});

test("高级弹幕按单条过滤，同一个容器的正常弹幕不受影响", async t => {
  const { ctx } = await playerFixture(t);
  await ctx.config.set("globalWords", ["剧透"]);
  const wrap = document.createElement("div");
  wrap.className = "bpx-player-adv-dm-wrap";
  wrap.innerHTML = "<div><div><span>剧透</span></div><div>正常弹幕</div></div>";
  document.body.append(wrap);
  await flush();
  const layer = wrap.firstElementChild;
  assert.ok(!layer.hasAttribute("data-bc-muted"));
  assert.ok(layer.firstElementChild.hasAttribute("data-bc-muted"));
  assert.ok(!layer.lastElementChild.hasAttribute("data-bc-muted"));
  await ctx.config.set("globalWords", []);
  assert.equal(wrap.querySelector("[data-bc-muted]"), null);
});
test("首页切换直播仍显示趴猫，按可见标签和窗口按钮重新分配搜索空间", async t => {
  const ctx = await client(t, `<div class="app_header--wrapper">
    <div class="app_header--left"></div><div class="app_header--right">
      <div class="app_header--right-search"><div class="header_search--bg"></div></div>
      <div class="app_header--right-btns"></div>
    </div></div><div class="header_slot"><div class="vui_tabs">
      <div class="vui_tabs--nav-item">推荐</div><div class="vui_tabs--nav-item">影视</div>
    </div></div><div class="home_recommends"></div>`, { "cat-decorations": true, "header-search-style": "wide" });
  const rect = (left, right) => () => ({ left, right, width: right - left, height: 32 });
  document.querySelector(".app_header--left").getBoundingClientRect = rect(105, 206);
  document.querySelector(".app_header--right").getBoundingClientRect = rect(231, 1039);
  const buttons = document.querySelector(".app_header--right-btns");
  buttons.getBoundingClientRect = rect(921, 1047);
  const [first, last] = document.querySelectorAll(".vui_tabs--nav-item");
  first.getBoundingClientRect = rect(220, 282);
  last.getBoundingClientRect = rect(282, 344);
  last.checkVisibility = () => !last.hidden;
  document.querySelector(".vui_tabs").getBoundingClientRect = rect(220, 620);
  location.hash = "#/page/home/recommends";
  const { mountLayout } = await import("../plugins/bilicat-icon-studio/src/layout.js");
  const sync = mountLayout(ctx);
  const style = document.documentElement.style;
  const cat = document.querySelector(".bc-search-kitten");
  assert.ok(cat);
  for (const page of ["dynamic", "selected", "mine/history", "home/live"]) {
    location.hash = "#/page/" + page;
    sync();
    assert.ok(cat.isConnected, page);
    assert.equal(document.querySelectorAll(".bc-search-kitten").length, 1);
  }
  assert.equal(style.getPropertyValue("--bc-search-inset"), "129px");
  assert.equal(style.getPropertyValue("--bc-search-room"), "549px");
  last.hidden = true;
  buttons.getBoundingClientRect = rect(800, 926);
  sync();
  assert.equal(style.getPropertyValue("--bc-search-inset"), "67px");
  assert.equal(style.getPropertyValue("--bc-search-room"), "490px");
  ctx.dispose();
  assert.ok(!style.getPropertyValue("--bc-search-room"));
});

for (const mode of ["normal", "web", "full"]) {
  test(`视频 ${mode} 模式点击箭头内的 SVG 能打开和关闭详情，窄窗口不触发原生扩窗`, async t => {
    const html = `
      <div class="app_player hide-right ${mode === "full" ? "player-full-screen" : ""}">
        <div class="app_player--wrap">
          <div class="bpx-player-container" data-screen="${mode}"></div>
          <div class="app_player--right"><span class="app_player--toggle-btn btn-toggle-panel"><svg></svg></span>
          <div class="app_player--right-body"></div></div>
        </div>
      </div>`;
    const player = { isShowPanel: true, isWinSizeEnough: false,
      get isShowRight() { return this.isShowPanel && this.isWinSizeEnough; } };
    const ctx = await client(t, html, {}, { usePlayerStore: player });
    (await import("../plugins/bililoader-extension/src/renderer.js")).onReady(ctx);
    let resizes = 0;
    // 1.16.5 的原生处理器在尺寸不足时只请求扩窗。
    const button = document.querySelector(".btn-toggle-panel");
    document.addEventListener("click", () => {
      if (!player.isWinSizeEnough) resizes++;
      else player.isShowPanel = !player.isShowPanel;
    });
    const click = () => button.querySelector("svg").dispatchEvent(new Event("click", { bubbles: true }));
    click();
    assert.equal(player.isShowRight, true);
    click();
    assert.equal(player.isShowRight, false);
    assert.equal(resizes, 0);
    player.isWinSizeEnough = true;
    click();
    assert.equal(player.isShowRight, true);
    click();
    assert.equal(player.isShowRight, false);
    player.isWinSizeEnough = false;
    ctx.dispose();
    click();
    assert.equal(resizes, 1);
  });
}

test("五个折叠栏默认收起，搜索隐藏配置会展开，调试端口仅保存合法整数", async t => {
  const ctx = await client(t, "", { ...funDefaults(), ...require("../plugins/bilicat-icon-studio/defaults.json"),
    ...require("../packages/core/src/init/defaults.json") });
  const { PluginConfigView } = await import("../packages/core/src/renderer/views/PluginConfigView.js");
  const view = new PluginConfigView(ctx.config, ctx.signal);
  view._renderPluginSettings();
  for (const name of ["bilicat-fun", "bilicat-icon-studio"]) {
    (await import("../plugins/" + name + "/src/renderer.js")).onSettingsPageLoaded(view.forPlugin(ctx.signal, name), ctx);
  }
  let render;
  Vue.render = vnode => { render = vnode.type.setup(); };
  view.renderSettingsWrapper();
  function find(node, type) {
    if (node?.type === type) return [node];
    return Array.isArray(node?.children) ? node.children.flatMap(child => find(child, type)) : [];
  }
  const details = find(render(), "details");
  assert.deepEqual(details.map(d => d.children[0].children), [
    "更多微调选项", "主题包分享与备份", "高级入口选项", "播放页导航细节", "高级与开发者选项",
  ]);
  assert.ok(details.every(d => d.props.class === "bc-disclosure" && !d.props.open));
  view._catalogState.query = "enableMcpServer";
  const [advanced] = find(render(), "details");
  assert.equal(advanced.props.open, true);
  assert.equal(find(advanced, "button").filter(b => b.props.role === "switch").length, 2);
  const input = advanced.children[1].children.at(-1).children[0].children[1].type();
  t.mock.method(window.BiliComponents.Toast, "show", () => {});
  const target = { value: "65535" };
  await input.props.onChange({ target });
  assert.equal(target.value, 9222);
  await input.props.onChange({ target: { value: "9350" } });
  assert.equal(ctx.config.get("mcpDebugPort"), 9350);
});

test("成长路线在五个阈值切换称号，实时更新本阶进度，满级和清零后显示正确", async t => {
  const ctx = await client(t, "", funDefaults());
  let panel;
  (await import("../plugins/bilicat-fun/src/renderer.js")).onSettingsPageLoaded({
    bind: () => null,
    createSettingsItem(item) { panel = item.children.find(node => typeof node?.type === "function").type; },
  }, ctx);
  const titles = ["小奶猫", "沙发干饭猫", "熬夜刷番大橘", "资深吸猫师", "哔哩猫守护神"];
  for (const [index, hours] of [0, 2, 10, 30, 100].entries()) {
    await ctx.config.set("clock", { total: hours * 3600000 });
    const [row, progress, hint, route] = panel().children;
    assert.ok(row.children[0].children.startsWith(titles[index]));
    assert.equal(progress.props.value, index === 4 ? 1 : 0);
    assert.ok(hint.children.includes(titles[index + 1] || "已达最高称号"));
    assert.deepEqual(route.children.map(step => step.props.class),
      titles.map((_, i) => i < index ? "unlocked" : i === index ? "current" : "locked"));
    assert.deepEqual(route.children.map(step => step.children[1].children), ["0 小时","2 小时","10 小时","30 小时","100 小时"]);
  }
  await ctx.config.set("clock", { total: 6 * 3600000 });
  assert.equal(panel().children[1].props.value, .5);
  assert.match(panel().children[2].children, /4\.00 小时/);
  await ctx.config.set("clock", { total: 0 });
  assert.equal(panel().children[1].props.value, 0);
});

test("搜索失焦立即收起，重聚焦可重开，点击候选项不提前隐藏", async t => {
  const ctx = await client(t, '<div class="app_header--wrapper"><div class="app_header--right"><div class="app_header--right-search"><input><div class="search-panel"></div></div></div></div>');
  location.hash = "#/page/dynamic";
  const { mountLayout } = await import("../plugins/bilicat-icon-studio/src/layout.js");
  mountLayout(ctx);
  const input = document.querySelector("input"), host = input.parentNode;
  const fire = (node, type) => node.dispatchEvent(new Event(type, { bubbles: true }));
  fire(input, "focusout");
  assert.ok(host.hasAttribute("data-bc-dismissed"));
  fire(input, "focusin");
  assert.ok(!host.hasAttribute("data-bc-dismissed"));
  fire(document.querySelector(".search-panel"), "pointerdown");
  fire(input, "focusout");
  assert.ok(!host.hasAttribute("data-bc-dismissed"));
  ctx.dispose();
  fire(input, "focusout");
  assert.ok(!host.hasAttribute("data-bc-dismissed"));
});

test("目录滚动同帧只测一次，定位末组并在离页时撤销回调", async t => {
  const ctx = await client(t, '<div class="scroller"><div class="settings"></div><div class="cards"></div></div>');
  const { PluginConfigView } = await import("../packages/core/src/renderer/views/PluginConfigView.js");
  const callbacks = new Map();
  let id = 0;
  global.requestAnimationFrame = fn => { callbacks.set(++id, fn); return id; };
  const original = global.cancelAnimationFrame;
  global.cancelAnimationFrame = key => callbacks.delete(key);
  t.after(() => { global.cancelAnimationFrame = original; });
  const view = new PluginConfigView({}, ctx.signal);
  const scroller = document.querySelector(".scroller");
  Object.assign(scroller, { scrollTop: 900, clientHeight: 100, scrollHeight: 1000 });
  scroller.getBoundingClientRect = () => ({ top: 0 });
  view.settings_wrapper = document.querySelector(".cards");
  view.settings_wrapper.innerHTML = Array.from({ length: 14 }, (_, i) => '<section data-bl-section-index="' + i + '"></section>').join("");
  view.initializeCatalog(document.querySelector(".settings"));
  view._setCatalogVisible(true);
  for (let i = 0; i < 20; i++) scroller.dispatchEvent(new Event("scroll"));
  assert.equal(callbacks.size, 1);
  const run = callbacks.get(id);
  callbacks.clear();
  run();
  assert.equal(view._catalogState.activeIndex, 13);
  scroller.dispatchEvent(new Event("scroll"));
  ctx.dispose();
  scroller.dispatchEvent(new Event("scroll"));
  assert.equal(callbacks.size, 0);
});

test("浅色设置使用高对比文字，纯白主题色也能在浅灰卡片上阅读", async t => {
  const ctx = await client(t, '<div class="app_settings"><div class="bc-root"><div class="bc-growth"><span class="locked"></span></div></div></div>',
    { "ui-accent": "custom", "ui-accent-custom": "#ffffff" });
  const { mountAppearance } = await import("../plugins/bilicat-icon-studio/src/appearance.js");
  mountAppearance(ctx);
  const root = document.querySelector(".app_settings");
  const rules = sharedRules();
  const muted = () => rules.find(rule => rule.style["--bc-muted"] && document.querySelector(".bc-root").matches(rule.selectorText));
  const channel = n => ((n / 255 + .055) / 1.055) ** 2.4;
  const contrast = n => (channel(235) + .05) / (channel(n) + .05);
  assert.ok(contrast(Math.max(...root.style.getPropertyValue("--bc-ink").match(/\d+/g))) >= 4.5);
  const color = muted().style["--bc-muted"];
  assert.ok(contrast(Math.max(...color.slice(1).match(/../g).map(x => parseInt(x, 16)))) >= 4.5);
  document.documentElement.classList.add("bili_dark");
  assert.equal(muted(), undefined);
  ctx.dispose();
  assert.ok(!root.style.getPropertyValue("--bc-ink"));
});

test("顶栏变化合并测量，联想列表变化不重排，停用时移除挂起任务", async t => {
  const ctx = await client(t, '<div class="app_header--wrapper"><div class="app_header--right"><div class="app_header--right-search"><div class="search-panel"></div></div></div></div>');
  const { mountLayout } = await import("../plugins/bilicat-icon-studio/src/layout.js");
  const pending = new Set();
  const previous = global.cancelAnimationFrame;
  global.requestAnimationFrame = fn => { pending.add(fn); return fn; };
  global.cancelAnimationFrame = fn => pending.delete(fn);
  t.after(() => { global.cancelAnimationFrame = previous; });
  mountLayout(ctx);
  await flush();
  for (const run of pending) run();
  pending.clear();
  const panel = document.querySelector(".search-panel");
  panel.append(document.createElement("span"));
  await flush();
  assert.equal(pending.size, 0);
  const bar = document.querySelector(".app_header--wrapper");
  bar.insertAdjacentHTML("beforeend", '<div class="header_slot"></div>');
  await flush();
  bar.querySelector(".header_slot").remove();
  await flush();
  assert.equal(pending.size, 1);
  ctx.dispose();
  assert.equal(pending.size, 0);
});

test("精选页点击外侧视频立即收起搜索历史，清除悬停且不吞掉播放器点击", async t => {
  const ctx = await client(t, `
    <div class="app_header--wrapper app_header--selected"><div class="app_header--right">
      <div class="app_header--right-search search_active">
        <div class="header_search--bg no_drag"></div>
        <div class="header_search--input"><input><button class="search-icon"></button>
          <div class="search-panel search-panel-popover"><button>热搜</button></div>
        </div>
      </div>
    </div></div>
    <div class="app_selected--player"><video></video></div>`);
  location.hash = "#/page/selected";
  const { mountLayout } = await import("../plugins/bilicat-icon-studio/src/layout.js");
  mountLayout(ctx);
  const host = document.querySelector(".app_header--right-search");
  const wrapper = host.querySelector(".header_search--input");
  const input = host.querySelector("input"), video = document.querySelector("video");
  const fire = (node, type) => node.dispatchEvent(new Event(type, { bubbles: true }));
  let hovering = false, clicks = 0;
  wrapper.addEventListener("mouseover", () => hovering = true);
  wrapper.addEventListener("mouseleave", () => hovering = false);
  video.addEventListener("click", () => clicks++);
  fire(input, "focusin");
  fire(input, "mouseover");
  for (const target of [input, ...host.querySelectorAll("button")]) {
    fire(target, "pointerdown");
    fire(target, "pointerup");
    target.click();
    assert.ok(!host.hasAttribute("data-bc-dismissed"));
  }
  fire(video, "pointerdown");
  assert.ok(host.hasAttribute("data-bc-dismissed"));
  assert.equal(hovering, false);
  video.click();
  assert.equal(clicks, 1);
  fire(input, "focusin");
  assert.ok(!host.hasAttribute("data-bc-dismissed"));
  video.click();
  assert.ok(host.hasAttribute("data-bc-dismissed"));
});

test("标题栏、侧栏和 Esc 收起搜索后都能重新聚焦，保留输入内容", async t => {
  const ctx = await client(t, `
    <aside class="app_sidebar"></aside>
    <div class="app_header--wrapper"><div class="app_header--right">
      <div class="app_header--right-search">
        <div class="header_search--input"><input><div class="search-panel"></div></div>
      </div>
    </div></div>`);
  const { mountLayout } = await import("../plugins/bilicat-icon-studio/src/layout.js");
  mountLayout(ctx);
  const host = document.querySelector(".app_header--right-search");
  const input = host.querySelector("input");
  input.value = "新疆";
  for (const target of [document.querySelector(".app_header--right"), document.querySelector("aside"), input]) {
    input.dispatchEvent(new Event("focusin", { bubbles: true }));
    assert.ok(!host.hasAttribute("data-bc-dismissed"));
    if (target === input) input.dispatchEvent(Object.assign(new Event("keydown", { bubbles: true }), { key: "Escape" }));
    else target.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    assert.ok(host.hasAttribute("data-bc-dismissed"));
    assert.equal(input.value, "新疆");
  }
});

test("遮罩隐藏时外部按下和 Esc 立即失焦，点击候选项不会打断选择", async t => {
  const ctx = await client(t, '<div class="app_header--wrapper"><div class="app_header--right"><div class="app_header--right-search"><div class="header_search--input"><input></div><div class="search-panel"></div></div></div></div><article></article>');
  const { mountLayout } = await import("../plugins/bilicat-icon-studio/src/layout.js");
  mountLayout(ctx);
  const input = document.querySelector("input"), host = document.querySelector(".app_header--right-search");
  const blur = t.mock.method(input, "blur", () => {});
  const fire = (node, type) => node.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { key: "Escape" }));
  fire(document.querySelector(".search-panel"), "pointerdown");
  fire(input, "mousedown");
  input.dispatchEvent(Object.assign(new Event("keydown", { bubbles: true }), { key: "Escape", keyCode: 229 }));
  assert.equal(blur.mock.callCount(), 0);
  for (const type of ["pointerdown", "mousedown", "keydown"]) {
    fire(input, "focusin");
    fire(type === "keydown" ? input : document.querySelector("article"), type);
    assert.ok(host.hasAttribute("data-bc-dismissed"));
  }
  assert.equal(blur.mock.callCount(), 3);
  ctx.dispose();
  fire(document.body, "mousedown");
  assert.equal(blur.mock.callCount(), 3);
});

test("经验跨本地午夜重取两项，手动刷新限频，切号和退出不复用任务", async t => {
  const userInfo = { isLogin: true, mid: 91, level_info: { current_level: 6, current_exp: 30000 } };
  const ctx = await client(t, '<div class="app_settings"><div class="settings_content--item login-item"><div class="user-info"></div></div></div>', funDefaults(), { UserInfoStore: { userInfo } });
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: +new Date(2026, 11, 30, 23, 59, 59) });
  let coins = 50;
  const fetch = t.mock.method(global, "fetch", async url => Response.json({ code: 0, data: url.endsWith("/nav") ? userInfo : { login: true, watch: false, share: false, coins } }));
  const { mountAccount } = await import("../plugins/bilicat-fun/src/account.js");
  mountAccount(ctx);
  await flush();
  coins = 0;
  t.mock.timers.tick(1000);
  await flush();
  assert.match(document.body.textContent, /投币 0\/50/);
  const button = document.querySelector(".bc-exp button");
  button.click();
  await flush();
  button.click();
  assert.equal(fetch.mock.callCount(), 6);
  userInfo.mid++;
  t.mock.timers.tick(1200);
  await flush();
  assert.equal(fetch.mock.callCount(), 8);
  userInfo.isLogin = false;
  t.mock.timers.tick(1200);
  assert.equal(document.querySelector(".bc-exp"), null);
  ctx.dispose();
});

test("同账号重进设置 90 秒内复用，超过后静默刷新，离开后迟到响应不挂回", async t => {
  const userInfo = { isLogin: true, mid: 92, level_info: { current_level: 6, current_exp: 30000 } };
  const ctx = await client(t, '<div class="app_settings"><div class="settings_content--item login-item"><div class="user-info"></div></div></div>', funDefaults(), { UserInfoStore: { userInfo } });
  t.mock.timers.enable({ apis: ["Date"], now: +new Date(2026, 11, 30, 12) });
  let slow, release;
  const fetch = t.mock.method(global, "fetch", async url => {
    if (slow) await slow;
    return Response.json({ code: 0, data: url.endsWith("/nav") ? userInfo : { login: true, watch: false, share: false, coins: 20 } });
  });
  const { mountAccount } = await import("../plugins/bilicat-fun/src/account.js");
  mountAccount(ctx);
  await flush();
  ctx.dispose();
  t.mock.timers.tick(89000);
  const reenter = () => mountAccount({ ...ctx, signal: new AbortController().signal });
  reenter();
  assert.equal(fetch.mock.callCount(), 2);
  assert.match(document.body.textContent, /投币 20\/50/);
  ctx.dispose();
  t.mock.timers.tick(2000);
  slow = new Promise(resolve => { release = resolve; });
  reenter();
  assert.equal(fetch.mock.callCount(), 4);
  assert.match(document.body.textContent, /投币 20\/50/);
  ctx.dispose();
  release();
  await flush();
  assert.equal(document.querySelector(".bc-exp"), null);
});

test("经验请求超时可手动重试，账号不匹配时不显示其他账号的奖励", async t => {
  const userInfo = { isLogin: true, mid: 93, level_info: { current_level: 6, current_exp: 30000 } };
  const ctx = await client(t, '<div class="app_settings"><div class="settings_content--item login-item"><div class="user-info"></div></div></div>', funDefaults(), { UserInfoStore: { userInfo } });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: +new Date(2026, 11, 30, 14) });
  let offline = true;
  t.mock.method(global, "fetch", (url, { signal }) => {
    if (offline) return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    return Response.json({ code: 0, data: url.endsWith("/nav") ? { ...userInfo, mid: 94 } : { login: true, watch: true, share: true, coins: 50 } });
  });
  const { mountAccount } = await import("../plugins/bilicat-fun/src/account.js");
  mountAccount(ctx);
  const button = document.querySelector(".bc-exp button");
  assert.ok(button.disabled);
  t.mock.timers.tick(9500);
  await flush();
  assert.ok(!button.disabled);
  assert.match(document.body.textContent, /暂不可用/);
  offline = false;
  button.click();
  await flush();
  assert.match(document.body.textContent, /账号状态已变化/);
  assert.equal(document.querySelectorAll(".bc-exp span").length, 0);
});

test("系统时间同日回拨后丢弃未来经验缓存，手动刷新也不会被旧时间锁住", async t => {
  const userInfo = { isLogin: true, mid: 95, level_info: { current_level: 6, current_exp: 30000 } };
  const ctx = await client(t, '<div class="app_settings"><div class="settings_content--item login-item"><div class="user-info"></div></div></div>', funDefaults(), { UserInfoStore: { userInfo } });
  const now = +new Date(2026, 11, 30, 12);
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now });
  const fetch = t.mock.method(global, "fetch", async url => Response.json({ code: 0,
    data: url.endsWith("/nav") ? userInfo : { login: true, watch: true, share: false, coins: 30 } }));
  (await import("../plugins/bilicat-fun/src/account.js")).mountAccount(ctx);
  await flush();
  const button = document.querySelector(".bc-exp button");
  button.click();
  await flush();
  assert.equal(fetch.mock.callCount(), 4);
  t.mock.timers.setTime(now - 3600000);
  document.dispatchEvent(new Event("visibilitychange"));
  await flush();
  assert.equal(fetch.mock.callCount(), 6);
  button.click();
  await flush();
  assert.equal(fetch.mock.callCount(), 8);
});

test("满级经验缺失时避免将损坏数字显示在账号卡", async () => {
  const { progress } = await import("../plugins/bilicat-fun/src/account.js");
  for (const exp of [undefined, -1, "100", NaN]) {
    assert.throws(() => progress({ current_level: 6, current_exp: exp }));
  }
});

// linkedom 不计算级联，用 CSSOM 解析实际注入的规则并匹配页面节点。
function matchingStyles(node, property, hover = false) {
  const style = document.createElement("style");
  style.textContent = [...document.querySelectorAll("style")].map(s => s.textContent)
    .concat(document.adoptedStyleSheets.map(s => s.css)).join("\n");
  return [...style.sheet.cssRules].filter(rule => rule.selectorText && rule.style[property]
    && node.matches(rule.selectorText.replaceAll(":hover", hover ? ".settings-item" : ".never-hover")));
}

test("底栏投稿、消息与三个快捷入口在深浅主题共享前景色和悬停色", async t => {
  const ctx = await client(t, '<ul class="app_sidebar--settings"><li class="settings-item" title="投稿"><svg></svg></li>' +
    '<li class="settings-item message"><svg></svg></li><li class="settings-item" title="设置"><a class="router-link"><svg></svg></a></li></ul>',
    { "sidebar-icon-pack": "bilicat", "sidebar-quick-links": ["history","watch-later","favorite"], "ui-accent": "mint" });
  (await import("../plugins/bilicat-icon-studio/src/sidebar.js")).mountSidebar(ctx, () => {});
  for (const dark of [true, false]) {
    document.documentElement.classList.toggle("bili_dark", dark);
    await flush();
    const icons = document.querySelectorAll("li:not([title=设置]) .bc-custom-icon-slot > svg");
    assert.equal(icons.length, 5);
    const router = document.querySelector(".router-link");
    const gear = router.querySelector(".bc-custom-icon-slot > svg");
    assert.equal(matchingStyles(gear, "color").at(-1).style.color, "var(--text1)");
    router.classList.add("router-link-active");
    assert.equal(matchingStyles(gear, "color").at(-1).style.color, "#17AF90");
    router.classList.remove("router-link-active");
    for (const svg of icons) {
      for (const hover of [false, true]) {
        const colors = matchingStyles(svg, "color", hover).map(r => r.style.color);
        assert.equal(colors.at(-1), hover ? "#17AF90" : "var(--text1)");
      }
    }
  }
});

test("切换视频字体时保留设置标签和标题字重规则，保护图标和弹幕并阻断祖先字体继承", async t => {
  const ctx = await client(t, `<div id="app"><div class="header_slot"><span class="vui_tabs--nav-text">插件中心</span></div>
    <h5>标题</h5><h6>标题</h6><b>粗体</b><i>说明</i><dt>名称</dt><dd>值</dd><custom-label>文字</custom-label>
    <div class="bili-video-card"><a><h3 class="bili-video-card__info--tit">视频</h3></a><span>01:41</span></div>
    <div class="bpx-player-container"><button>播放</button><div class="b-danmaku"><span>弹幕</span></div></div>
    <i class="x bili-icon-play"><span></span></i><i class="iconfont"></i><span class="bpx-player-icon"></span></div>`,
    { "font-name": "MiSans" });
  location.pathname = "/index.html";
  (await import("../plugins/bilicat-icon-studio/src/font.js")).mountFont(ctx);
  const applied = node => matchingStyles(node, "font-family").some(r => r.style.getPropertyPriority("font-family") === "important");
  for (const enabled of [true, false, true]) {
    await ctx.config.set("font-video", enabled);
    for (const node of document.querySelectorAll(".vui_tabs--nav-text,h5,h6,b,i:not([class]),dt,dd,custom-label")) assert.ok(applied(node), node.outerHTML);
    for (const node of document.querySelectorAll(".iconfont,.bpx-player-icon,.x,.x span,.b-danmaku,.b-danmaku span")) assert.ok(!applied(node), node.outerHTML);
    for (const node of document.querySelectorAll("h3,.bili-video-card span,button")) {
      assert.equal(applied(node), enabled, node.outerHTML);
      if (!enabled) for (let p = node.parentElement; p; p = p.parentElement) assert.ok(!applied(p), p.localName);
    }
  }
  await ctx.config.set("font-name", "");
  assert.equal(document.adoptedStyleSheets.length, 0);
});

test("接管与隐藏并开时单项合集不遮蔽多 P，问号独立，首尾不串到推荐", async t => {
  const calls = [];
  const ugc = { bvid: "BV1", cid: "12", allEpisodes: [{ cid: 11 }],
    pages: [11,12,13].map((cid,i) => ({ cid, page: i+1 })), ugcReload: item => calls.push(item) };
  const ctx = await client(t, '<div class="app_player--header-left"><div class="app-changep invisible" style="display:none"><span class="app-changep--icon change-left app-changep-disabled"></span><span class="app-changep--icon change-right app-changep-disabled"><svg></svg></span></div></div>',
    { episodes:true, hideArrows:true, hint:true }, { useUgcStore: ugc });
  (await import("../plugins/bilicat-fun/src/navigation.js")).mountNavigation(ctx);
  const group = document.querySelector(".app-changep");
  assert.equal(group.dataset.bcStep, "both");
  assert.ok(document.querySelector(".bc-episode-help"));
  group.querySelector("svg").dispatchEvent(new Event("click", { bubbles: true }));
  ugc.cid = 13;
  await ctx.config.set("hint", false);
  assert.equal(group.dataset.bcStep, "last");
  assert.ok(!document.querySelector(".bc-episode-help"));
  group.lastElementChild.click();
  group.firstElementChild.click();
  assert.deepEqual(calls, [{bvid:"BV1",page:3},{bvid:"BV1",page:2}]);
  ugc.pages = [{cid:13}];
  await ctx.config.set("hideArrows", true);
  assert.equal(group.hasAttribute("data-bc-step"), false);
});
