const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { parseHTML } = require("linkedom");
const { BiliLoader, loadPluginsIfEnabled, fixture } = require("./helpers.cjs");
const flush = () => new Promise(resolve => setImmediate(resolve));

async function client(t, body, settings = {}, stores = {}) {
  const dom = parseHTML(`<html><head></head><body>${body}</body></html>`);
  const controller = new AbortController();
  const listeners = new Set();
  const disposers = [];
  const old = {};
  const h = (type, props, children) => ({ type, props, children });
  const provides = { [Symbol()]: { _s: new Map(Object.entries(stores)) } };
  const app = { __vue_app__: { _context: { provides }, component: name => name } };
  const globals = {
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
  return { config, signal: controller.signal, onDispose: fn => disposers.push(fn), dispose };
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

test("首页顶栏选择七种布局并同步设置，设置页隐藏搜索且离开即恢复", async t => {
  const ctx = await client(t, '<div class="app_header--wrapper"><div class="app_header--right"><div class="header_search app_header--right-search"><div class="header_search--bg"></div><div class="header_search--input"><div class="header_search--ipt"><input><span class="search-icon"></span></div><div class="search-panel"></div></div></div></div></div><div class="home_recommends"><div class="app_home--video row"><div class="app_home--video-item col_3 col_sm_1_5"></div></div></div>', { "home-layout": "default" });
  const { mountLayout } = await import("../plugins/bilicat-icon-studio/src/layout.js");
  location.hash = "#/page/home/recommends";
  const sync = mountLayout(ctx);
  const root = document.documentElement;
  const cycle = document.querySelector(".app_header--right .bc-layout-picker");
  assert.ok(cycle);
  const rules = [...document.head.querySelector("style").sheet.cssRules].filter(rule => rule.selectorText);
  const card = document.querySelector(".col_sm_1_5");
  const property = (element, key) => rules.filter(rule => rule.style.getPropertyValue(key) &&
    !rule.selectorText.includes("::") && element.matches(rule.selectorText)).at(-1)?.style.getPropertyValue(key);
  for (const mode of ["cols-3","cols-4","cols-5","cols-6","list-2","list-1","default"]) {
    cycle.querySelector("button").click();
    await cycle.querySelector(`[data-mode="${mode}"]`).onclick();
    assert.equal(ctx.config.get("home-layout"), mode);
    assert.equal(root.dataset.bcHomeLayout, mode === "default" ? undefined : mode);
    assert.equal(property(root, "--bc-columns"), mode === "default" ? undefined : mode.at(-1));
    assert.equal(property(card.parentNode, "grid-template-columns"), mode === "default" ? undefined : "repeat(var(--bc-columns), minmax(0, 1fr))");
  }
  await ctx.config.set("home-layout", "cols-4");
  assert.match(cycle.querySelector("button").textContent, /4列/);
  await cycle.querySelector('[data-mode="cols-5"]').onclick();
  assert.equal(root.dataset.bcHomeLayout, "cols-5");
  const search = document.querySelector(".app_header--right-search");
  for (const page of ["dynamic", "mine", "home/live"]) {
    location.hash = "#/page/" + page;
    sync();
    assert.ok(!cycle.isConnected);
  }
  location.hash = "#/page/settings";
  sync();
  assert.equal(property(search, "display"), "none");
  assert.ok(root.hasAttribute("data-bc-settings"));
  assert.ok(!cycle.isConnected);
  location.hash = "#/page/home/recommends";
  sync();
  assert.ok(!root.hasAttribute("data-bc-settings"));
  assert.ok(search.nextElementSibling === cycle);
  for (const focused of [true, false]) {
    search.classList.toggle("search_active", focused);
    assert.equal(property(search, "position"), "relative");
    assert.equal(property(search.querySelector(".header_search--bg"), "display"), "none");
    assert.equal(property(search.querySelector(".header_search--input"), "width"), "100%");
    assert.equal(property(cycle, "margin-left"), "9px");
    assert.equal(property(search, "height"), property(cycle.querySelector("button"), "height"));
    assert.ok(search.contains(document.querySelector(".search-icon")));
  }
  assert.ok(cycle.isConnected);
  ctx.dispose();
  assert.ok(!cycle.isConnected);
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
  assert.match(document.adoptedStyleSheets[0].css, /@font-face.*data:font\/woff2;base64,YWJj/);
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

test("认亲默认无请求，离线匹配本人和好友，UID 复用及关闭时移除徽章", async t => {
  const ctx = await client(t, '<bili-comments></bili-comments><div class="reply-item"><span class="user-name" data-mid="27"></span></div>', {
    ...require("../plugins/bilicat-fun/defaults.json"), friends: "27, 51",
  }, { UserInfoStore: { userInfo: { isLogin: true, mid: 12 } } });
  const user = comment(document.querySelector("bili-comments"), "12");
  const fetch = t.mock.method(global, "fetch", () => assert.fail("离线模式不应联网"));
  const fun = await import("../plugins/bilicat-fun/src/renderer.js");
  fun.onReady(ctx);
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
  (await import("../plugins/bilicat-fun/src/renderer.js")).onReady(ctx);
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
  const fetch = t.mock.method(global, "fetch", async () => Response.json({ code: 0, data: { login: true, watch: true, share: false, coins: 30 } }));
  const fun = await import("../plugins/bilicat-fun/src/renderer.js");
  fun.onPageLoaded("#/page/settings", ctx);
  await flush();
  const panel = document.querySelector(".login-item > .bc-exp");
  assert.match(panel.textContent, /1000 经验.*不投币\(\+15\/天\)约 67 天.*投满币\(\+65\/天\)约 16 天/);
  assert.match(panel.querySelector("div").title, /登录5.*观看5.*分享5.*投满5币.*65/);
  assert.equal(panel.querySelectorAll(".done").length, 2);
  assert.match(panel.textContent, /投币 30\/50/);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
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
  (await import("../plugins/bilicat-fun/src/badges.js")).mountBadges(ctx);
  await flush();
  assert.equal(level.nextElementSibling.textContent, "🐱 沙发干饭猫");
  root.querySelector("#user-name").dataset.userProfileId = "18";
  await flush();
  assert.equal(level.nextElementSibling.textContent, "🐱 熬夜刷番大橘");
  await ctx.config.set("clock", { total: 0 });
  assert.equal(level.nextElementSibling.textContent, "🐱 小奶猫");
  root.querySelector("#user-name").dataset.userProfileId = "24";
  await flush();
  assert.equal(level.nextElementSibling, null);
});

test("自动认亲仅主窗口明确开启并填写地址后匿名发送 UID 和称号，关闭取消请求", async t => {
  const ctx = await client(t, "", funDefaults(), { UserInfoStore: { userInfo: { mid: 42, isLogin: true } } });
  location.pathname = "/index.html";
  const fetch = t.mock.method(global, "fetch", async () => Response.json({}));
  (await import("../plugins/bilicat-fun/src/badges.js")).mountRegistration(ctx);
  await ctx.config.set("service", "https://cats.example/");
  assert.equal(fetch.mock.callCount(), 0);
  await ctx.config.set("register", true);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://cats.example/register");
  assert.deepEqual(JSON.parse(options.body), { uid: "42", title: "小奶猫" });
  assert.equal(options.credentials, "omit");
  assert.equal(options.redirect, "error");
  assert.equal(options.referrerPolicy, "no-referrer");
  await ctx.config.set("register", false);
  assert.ok(options.signal.aborted);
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
  (await import("../plugins/bilicat-fun/src/badges.js")).mountBadges(ctx);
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

test("字体入口定位常规卡片下拉框并聚焦，设置页卸载移除", async t => {
  const ctx = await client(t, '<div class="app_settings"><div class="settings_content--item login-item"></div><div class="settings_content--item theme-item"><div class="mt_md"><p>字体选择：</p><div class="dropdown"></div></div></div><div class="bc-font-controls"><input></div></div>');
  const old = global.requestAnimationFrame;
  global.requestAnimationFrame = cb => cb();
  t.after(() => { global.requestAnimationFrame = old; });
  const field = document.querySelector("input");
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
  for (const key of ["badges", "self", "register"]) assert.ok(!items.includes(key), key);
  items.forEach(item => render(item, document.body));
  for (const label of ["清零时长","选择字体文件","上传壁纸","应用系统字体","恢复默认字体"]) assert.ok(document.body.textContent.includes(label));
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
  return [...style.sheet.cssRules];
}

test("仅设置壁纸使插件卡片与分组启用背景模糊，离开页面时还原", async t => {
  const ctx = await client(t, '<div class="app_settings"><div class="bl-plugin-card"></div><div class="bc-card"></div></div>',
    { ...require("../plugins/bilicat-icon-studio/defaults.json"), "bg-scope": "settings" });
  const rules = sharedRules();
  const glass = el => rules.some(rule => rule.style["backdrop-filter"] && el.matches(rule.selectorText));
  const sync = (await import("../plugins/bilicat-icon-studio/src/wallpaper.js")).mountWallpaper(ctx);
  const cards = [...document.querySelectorAll(".bl-plugin-card,.bc-card")];
  assert.ok(cards.every(el => !glass(el)));
  location.hash = "#/page/settings";
  sync();
  assert.ok(cards.every(glass));
  location.hash = "#/page/home";
  sync();
  assert.ok(cards.every(el => !glass(el)));
});

test("播放器和设置中心四项开关双向同步，按视频清空不动全局规则", async t => {
  const { ctx, fn } = await playerFixture(t);
  const { onSettingsPageLoaded } = await import("../plugins/bilicat-danmaku-filter/src/renderer.js");
  const host = document.createElement("div");
  onSettingsPageLoaded({ createSettingsItem(item) {
    item.children[0].props.onVnodeMounted({ el: host });
  } }, ctx);
  const panel = document.querySelector(".bc-dm-player");
  const switches = root => [...root.querySelectorAll(".bc-dm-switches button")];
  assert.equal(switches(host).length, 4);
  for (let i = 0; i < 4; i++) {
    assert.equal(switches(panel)[i].getAttribute("aria-pressed"), "true");
    await switches(host)[i].onclick();
    assert.equal(switches(panel)[i].getAttribute("aria-pressed"), "false");
    await switches(panel)[i].onclick();
    assert.equal(switches(host)[i].getAttribute("aria-pressed"), "true");
  }
  await ctx.config.set("globalWords", ["全局"]);
  await ctx.config.set("videoWords", { BV123: ["本集"], BV987: ["另一个"] });
  const button = label => [...host.querySelectorAll("button")].find(el => el.textContent === label);
  await button("BV123").onclick();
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
  location.hash = "#/page/home/live";
  sync();
  assert.ok(cat.isConnected);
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
