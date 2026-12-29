const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const {
  BiliLoader, PluginMainLoader, readConfig, patchConfig, loadPluginsIfEnabled, mockMain, startPreloads,
} = require("./helpers.cjs");

const id = "bililoader-extension";

test("无标题推广和折叠菜单随配置恢复原显示值，隐藏提示点不影响消息", () => {
  const settings = { "hide-sidebar-game": true };
  const element = (selector, display) => ({
    selector, style: { display }, dataset: {},
    hasAttribute() { return "blHidden" in this.dataset; },
    matches: query => query.split(", ").some(part => part.endsWith(selector)),
    getAttribute: () => null, querySelector: () => ({ getAttribute: () => "火凤" }),
  });
  const game = element(".sidebar-game", "flex");
  const folded = element('.sidebar-more-menu [data-fold-key="game"]', "");
  const dot = element(".settings-update-dot", "block");
  const msg = element(".msg-dot", "inline");
  let change;
  const window = {};
  const document = {
    querySelector: s => s === ".app_sidebar--settings" ? { querySelectorAll: () => [game] } : null,
    querySelectorAll: s => [game, folded, dot, msg].filter(el => el.matches(s)),
  };
  require("node:vm").runInNewContext(fs.readFileSync(path.resolve(__dirname,
    "../plugins/bililoader-extension/src/modules/visibility/inject.js"), "utf8"), {
    document, window, MutationObserver: class { observe() {} },
    ctx: { config: { get: k => settings[k], onChange: fn => change = fn } },
  });
  assert.equal(game.style.display, "none");
  assert.equal(folded.style.display, "none");
  assert.equal(window.__bililoader_visibility.getSidebarButtons().length, 0);
  settings["hide-sidebar-dots"] = true;
  change("hide-sidebar-dots");
  assert.equal(dot.style.display, "none");
  assert.equal(msg.style.display, "inline");
  settings["hide-sidebar-game"] = false;
  change("hide-sidebar-game");
  assert.equal(game.style.display, "flex");
  assert.equal(folded.style.display, "");
  settings["hide-sidebar-dots"] = false;
  change("hide-sidebar-dots");
  assert.equal(dot.style.display, "block");
});

test("消息和主题可隐藏并恢复，设置及工坊快捷入口始终不参与隐藏", () => {
  const titles = ["空间", "投稿", "消息", "主题", "设置", "稍后再看", "BiliCat"];
  const buttons = titles.map((title, i) => ({
    style: { display: "flex" }, dataset: {},
    hasAttribute() { return "blHidden" in this.dataset; },
    matches: query => (i >= 5 && query.includes(".bc-shortcut"))
      || (i === 2 && query === ".message") || (i === 3 && query === ".theme"),
    getAttribute: key => key === "title" && i !== 2 && i !== 3 ? title : null,
    querySelector: () => null,
  }));
  const window = {};
  let hidden = titles.slice(2), change;
  const document = {
    querySelector: s => s === ".app_sidebar--settings" ? { querySelectorAll: () => buttons } : null,
    querySelectorAll: () => [],
  };
  require("node:vm").runInNewContext(fs.readFileSync(path.resolve(__dirname,
    "../plugins/bililoader-extension/src/modules/visibility/inject.js"), "utf8"), {
    document, window, MutationObserver: class { observe() {} },
    ctx: { config: { get: k => k === "hide-sidebar-buttons" ? hidden : undefined, onChange: fn => change = fn } },
  });
  assert.deepEqual(Array.from(window.__bililoader_visibility.getSidebarButtons(), b => b.value), titles.slice(0, 4));
  assert.deepEqual(buttons.map(b => b.style.display), ["flex", "flex", "none", "none", "flex", "flex", "flex"]);
  hidden = [];
  change("hide-sidebar-buttons");
  assert.ok(buttons.every(b => b.style.display === "flex"));
});

function loadExtension() {
  const dir = path.join(BiliLoader.path.plugins, id);
  fs.cpSync(path.resolve(__dirname, "../plugins", id), dir, { recursive: true });
  loadPluginsIfEnabled();
}

test("播放器从插件预加载入口加载广告过滤，响应开关并在插件停止时移除样式", async t => {
  loadExtension();
  const { jobs, styles, ipc } = await startPreloads(t);
  assert.equal(await jobs.get(id), null);
  const filtersAds = () => [...styles].some(css => css.includes(".ad-area") && /display:\s*none/.test(css));
  assert.ok(filtersAds());
  const { document } = require("linkedom").parseHTML(`<div class="ugc_right--area">
    <div class="ad-area enable-hover"><div class="picture-ad-card"></div></div>
    <div class="app_video--rec"><div class="ugc-rec-list">
      <div class="app_video--rec-card p_relative">广告</div>
    </div></div>
  </div>`);
  const selector = [...styles].find(css => css.includes(".ad-area")).split("{")[0];
  assert.deepEqual([...document.querySelectorAll(selector)].map(el => el.className), ["ad-area enable-hover"]);
  const slot = document.querySelector(".ad-area");
  slot.className = "ad-area-placeholder";
  assert.equal(document.querySelector(selector), slot);
  ipc.emit("BiliLoader.pageScriptsActive", {}, id, false);
  assert.equal(filtersAds(), false);
  ipc.emit("BiliLoader.pageScriptsActive", {}, id, true);
  assert.ok(filtersAds());
  patchConfig(id, { "filter-player-ad": false });
  assert.equal(filtersAds(), false);
  patchConfig(id, { "filter-player-ad": true });
  assert.ok(filtersAds());
  ipc.emit("BiliLoader.pluginsStopped", {}, [id]);
  assert.equal(filtersAds(), false);
});

test("播放器按开关清理分享参数，页面退出后恢复默认复制", async t => {
  const { onPageLoaded } = await import("../plugins/bililoader-extension/src/renderer.js");
  const page = new AbortController();
  let selected = "https://www.bilibili.com/video/BV17x411w7KC?p=2&vd_source=test#reply";
  const settings = { "clean-share-url": true };
  global.document = new EventTarget();
  global.window = { getSelection: () => selected };
  t.after(() => {
    page.abort();
    delete global.document;
    delete global.window;
  });
  onPageLoaded("https://bilipc.bilibili.com/player.html", {
    config: { get: key => settings[key], onChange: () => () => {} },
    onDispose: fn => page.signal.addEventListener("abort", fn, { once: true }),
    signal: page.signal,
  });
  function copy() {
    const event = new Event("copy", { cancelable: true });
    const data = new Map();
    event.clipboardData = { setData: (key, value) => data.set(key, value) };
    return document.dispatchEvent(event) ? selected : data.get("text/plain");
  }
  assert.equal(copy(), "https://www.bilibili.com/video/BV17x411w7KC?p=2#reply");
  settings["clean-share-url"] = false;
  assert.equal(copy(), selected);
  settings["clean-share-url"] = true;
  selected = "https://www.bilibili.com/video/BV17x411w7KC?title=a%20b";
  assert.equal(copy(), selected);
  page.abort();
  selected += "&from=share";
  assert.equal(copy(), selected);
});

function startExtension(t) {
  const app = mockMain(t);
  loadExtension();
  const loader = new PluginMainLoader();
  loader.initialize();
  return { app, loader };
}

test("客户端默认休眠时间为 15 分钟，选择永不时禁用休眠", t => {
  const { loader } = startExtension(t);
  const client = { configService: { customConfig: {} } };
  loader.onBiliAppReady(client);
  assert.equal(client.configService.customConfig.fallAsleepTime, 900000);
  patchConfig(id, { "fall-asleep-time": 0 });
  loader.onBiliAppReady(client);
  assert.equal(client.configService.customConfig.fallAsleepTime, -1);
});

test("直播监听随开关、窗口和插件生命周期释放", t => {
  const { app, loader } = startExtension(t);
  function openWindow() {
    const win = new EventEmitter();
    win.webContents = new EventEmitter();
    win.webContents.session = { webRequest: { onBeforeRequest() {} } };
    loader.onBrowserWindowCreated(win);
    return win;
  }
  const first = openWindow();
  patchConfig(id, { "stealth-live": true });
  const second = openWindow();
  assert.equal(first.webContents.listenerCount("did-start-loading"), 1);
  first.emit("closed");
  assert.equal(first.webContents.listenerCount("did-start-loading"), 0);
  patchConfig(id, { "stealth-live": false });
  assert.equal(second.webContents.listenerCount("did-start-loading"), 0);
  patchConfig(id, { "stealth-live": true });
  assert.equal(second.webContents.listenerCount("did-start-loading"), 1);
  app.emit("will-quit");
  assert.equal(second.webContents.listenerCount("did-start-loading"), 0);
});

test("首页已加载的图片广告和推广卡可独立隐藏，切列后不误伤普通投稿", async t => {
  loadExtension();
  const { jobs, styles } = await startPreloads(t, { pageName: "index.html" });
  assert.equal(await jobs.get(id), null);
  const { document } = require("linkedom").parseHTML(`<html data-bc-home-layout="cols-3"><body>
    <div class="home_recommends"><div class="app_home--video row">
      <div class="app_home--video-item hide" id="picture"><div class="picture-ad-card"></div></div>
      <div class="app_home--video-item" id="rocket"><div class="bili-video-card__stats__ad-icon"></div></div>
      <div class="app_home--video-item" id="regular"><div class="bili-video-card">广告</div></div>
    </div></div></body></html>`);
  const hidden = () => [...styles].flatMap(css =>
    [...document.querySelectorAll(css.split("{")[0])].map(el => el.id)).sort();
  assert.deepEqual(hidden(), ["picture", "rocket"]);
  patchConfig(id, { "filter-rocket-ad": false });
  assert.deepEqual(hidden(), ["picture"]);
  patchConfig(id, { "filter-ad": false });
  assert.deepEqual(hidden(), []);
});

function profileConfig(name, values) {
  const directory = path.join(BiliLoader.path.data, name);
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, "config.json");
  fs.writeFileSync(file, JSON.stringify(values));
  return file;
}

test("合并时只导入旧净化布尔值，不覆盖扩展已保存的开关，不改旧文件", t => {
  const old = profileConfig("bilicat-clean-feed", {
    "hide-charge": false, "hide-live": true, "hide-pinned-goods": false, "filter-short": true,
  });
  const original = fs.readFileSync(old, "utf8");
  const file = profileConfig(id, { "hide-pinned-goods": true, "video-cover": false });
  startExtension(t);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
    "hide-charge": false, "hide-live": true, "hide-pinned-goods": true, "video-cover": false,
  });
  assert.equal(fs.readFileSync(old, "utf8"), original);
});

test("曾停用独立净化插件的用户升级后不会被重新开启过滤", t => {
  patchConfig("", { disabledPlugins: ["bilicat-clean-feed"] });
  startExtension(t);
  for (const key of ["hide-charge", "hide-live", "hide-pinned-goods"]) assert.equal(readConfig(id)[key], false);
});

test("旧配置值无效时独立回退，仍能迁移有效开关", t => {
  profileConfig("bilicat-clean-feed", { "hide-charge": 0, "hide-live": "yes", "hide-pinned-goods": false });
  startExtension(t);
  const settings = readConfig(id);
  assert.deepEqual([settings["hide-charge"], settings["hide-live"], settings["hide-pinned-goods"]], [true, false, false]);
});

test("直播页离开或停用时清理轮询和观察器，恢复不重复挂载", async t => {
  loadExtension();
  patchConfig(id, { "stealth-live": true });
  const pending = new Map(), observing = new Set();
  let token = 0;
  const win = { fetch: async () => { throw Error("禁止联网"); } };
  const original = win.fetch;
  const world = {
    window: win, WebSocket: class {}, document: { getElementById: () => ({}), querySelectorAll: () => [] },
    MutationObserver: class {
      observe() { observing.add(this); }
      disconnect() { observing.delete(this); }
    },
    setTimeout(fn, ms) { pending.set(++token, { fn, ms }); return token; },
    clearTimeout(key) { pending.delete(key); },
  };
  const { ipc, page } = await startPreloads(t, { webURL: "https://live.bilibili.com/42", pageWorld: world });
  for (let i = 0; i < 3; i++) {
    assert.equal(pending.size, 2);
    for (const [key, job] of pending) if (job.ms === 500) { pending.delete(key); job.fn(); }
    assert.equal(observing.size, 2);
    ipc.emit("BiliLoader.pageScriptsActive", {}, id, false);
    assert.equal(pending.size, 0);
    assert.equal(observing.size, 0);
    ipc.emit("BiliLoader.pageScriptsActive", {}, id, true);
  }
  page.dispatchEvent(new Event("pagehide"));
  assert.equal(pending.size, 0);
  assert.equal(observing.size, 0);
  assert.equal(win.fetch, original);
});
