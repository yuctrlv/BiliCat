const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const Module = require("node:module");
const main = require("../plugins/bilicat-fun/src/main.js");
const hour = 3600000;

test("跨午夜拆分今日时长，失焦和休眠打断连续计时", () => {
  const now = new Date(2026, 11, 29, 0, 0, 3).getTime();
  const clock = main.tick({ total: 10000, today: 10000, streak: 10000 }, now, 10000, true);
  assert.equal(clock.today, 3000);
  assert.equal(clock.total, 20000);
  assert.equal(clock.streak, 20000);
  for (const next of [main.tick(clock, now, 10000, false), main.tick(clock, now, hour, true)]) {
    assert.equal(next.total, 20000);
    assert.equal(next.streak, 0);
  }
});

test("跨窗设置请求唤醒主窗口，重置时长后不会写回旧值", async t => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: hour });
  const calls = [];
  const win = {
    webContents: { getURL: () => "https://bilipc.bilibili.com/index.html#/page/home" },
    isMinimized: () => true, isVisible: () => true,
    restore: () => calls.push("restore"), show: () => calls.push("show"), focus: () => calls.push("focus"),
  };
  const app = Object.assign(new EventEmitter(), { isReady: () => true, whenReady: async () => {} });
  const electron = { app, powerMonitor: new EventEmitter(), BrowserWindow: {
    getFocusedWindow: () => win, getAllWindows: () => [win],
  } };
  const load = Module._load;
  const mock = t.mock.method(Module, "_load", function(name, ...args) {
    return name === "electron" ? electron : load.call(this, name, ...args);
  });
  const state = { clock: { total: hour }, track: true };
  const handlers = {};
  let setActive, changed;
  main.onActivate({
    config: { get: key => state[key], async set(key, value) { state[key] = value; }, onChange(fn) { changed = fn; } },
    onPageScriptsActiveChange(fn) { setActive = fn; fn(true); },
    ipc: { handle(key, handler) { handlers[key] = handler; } },
    onDispose(fn) { t.after(fn); },
  });
  mock.mock.restore();
  await handlers.settings();
  assert.deepEqual(calls, ["restore", "show", "focus"]);
  assert.equal(state.openSettings, hour);
  await handlers.reset();
  assert.equal(state.clock.total, 0);
  for (let i = 0; i < 6; i++) t.mock.timers.tick(10000);
  assert.equal(state.clock.total, 60000);
  electron.powerMonitor.emit("suspend");
  t.mock.timers.tick(10000);
  assert.equal(state.clock.streak, 0);
  electron.powerMonitor.emit("resume");
  t.mock.timers.tick(10000);
  setActive(false);
  assert.equal(electron.powerMonitor.listenerCount("resume"), 0);
  assert.equal(app.listenerCount("before-quit"), 0);
  for (let i = 0; i < 8; i++) t.mock.timers.tick(10000);
  assert.equal(state.clock.total, 70000);
  setActive(true);
  assert.equal(electron.powerMonitor.listenerCount("resume"), 1);
  for (let i = 0; i < 6; i++) t.mock.timers.tick(10000);
  assert.equal(state.clock.total, 130000);
  state.track = false;
  changed("track");
  assert.equal(electron.powerMonitor.listenerCount("resume"), 0);
});

test("到下一成长阶段刚好还差百分之一小时，提示不多算且最后一毫秒不提前升级", async () => {
  const { growth } = await import("../plugins/bilicat-fun/src/companion.js");
  for (const [index, hours] of [2,10,30,100].entries()) {
    assert.match(growth(hours * hour - 36000).message, /0\.01 小时/);
    assert.equal(growth(hours * hour - 1).current, index);
    assert.equal(growth(hours * hour).current, index + 1);
  }
});

test("猫猫成长分界、夜间时段、整点及独立成就开关", async () => {
  const { title, late, reward } = await import("../plugins/bilicat-fun/src/companion.js");
  assert.deepEqual([0,2,10,30,100].map(h => title(h * hour)), ["小奶猫","沙发干饭猫","熬夜刷番大橘","资深吸猫师","哔哩猫守护神"]);
  assert.deepEqual([[23,29],[23,30],[4,59],[5,0]].map(([h,m]) => late(new Date(2026,11,29,h,m))), [false,true,true,false]);
  const config = { get: key => key !== "stretch" };
  for (const h of [2,10,30,100]) {
    const next = { total: h * hour };
    const notice = reward({ total: next.total - 1 }, next, config);
    assert.ok(notice?.heading?.includes(title(next.total)));
    assert.ok(!reward(next, next, config));
  }
  for (const h of [1,50]) {
    assert.ok(!reward({ total: h * hour - 1 }, { total: h * hour }, config));
  }
  const before = { streak: hour - 1 }, after = { streak: hour };
  assert.ok(!reward(before, after, config));
  assert.ok(reward(before, after, { get: () => true }));
  assert.ok(!reward(after, after, { get: () => true }));
});

test("Worker 校验称号和 UID，拒绝超限请求，分页返回公开名单并缓存", async t => {
  const { default: worker } = await import("../server/cloudflare-worker/worker.js");
  const records = new Map();
  let cached, permit = true;
  global.caches = { default: { match: () => cached, put: (_, value) => { cached = value; } } };
  t.after(() => { delete global.caches; });
  const env = { LIMIT: { limit: () => ({ success: permit }) }, CATS: {
    put(name, value, { metadata }) { records.set(name, { name, metadata }); },
    list({ cursor }) { return cursor ? { keys: [...records.values()], list_complete: true } :
      { keys: [], cursor: "next", list_complete: false }; },
  } };
  const post = (uid, title) => worker.fetch(new Request("https://cats.example/register", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uid, title }),
  }), env);
  assert.equal((await post("0", "小奶猫")).status, 400);
  assert.equal((await post("42", "假冒管理员")).status, 400);
  assert.equal((await post("42", "小奶猫")).status, 200);
  permit = false;
  assert.equal((await post("44", "小奶猫")).status, 429);
  const get = () => worker.fetch(new Request("https://cats.example/uids.json"), env, { waitUntil() {} });
  const res = await get();
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  assert.deepEqual(await res.json(), { 42: "小奶猫" });
  records.clear();
  assert.deepEqual(await (await get()).json(), { 42: "小奶猫" });
});

test("陪伴时长配置损坏时从零计时，设置卡不出现 NaN 或异常升级", async () => {
  const { summary, growth } = await import("../plugins/bilicat-fun/src/companion.js");
  const now = new Date(2026, 11, 30, 12);
  const bad = { day: now.toDateString(), today: -1, total: "36000000", streak: null };
  assert.equal(summary(null), summary({}));
  assert.equal(summary(bad, now), summary({}));
  assert.equal(growth(bad.total).current, 0);
  assert.deepEqual(main.tick(bad, +now, 10000, true), {
    day: bad.day, today: 10000, total: 10000, streak: 10000,
  });
});

test("损坏的时间采样不会污染时长或触发虚假纪念", async () => {
  const { reward } = await import("../plugins/bilicat-fun/src/companion.js");
  const clock = { day: "today", total: 100, today: 20, streak: 10 };
  for (const now of [NaN, -1, Infinity, 1e18]) {
    assert.deepEqual(main.tick(clock, now, 100, true), { ...clock, streak: 0 });
  }
  assert.equal(main.tick(null, Date.now(), 0.5, true).total, 0);
  assert.equal(main.tick({ total: Number.MAX_SAFE_INTEGER }, Date.now(), 10, true).total, Number.MAX_SAFE_INTEGER);
  assert.ok(!reward(clock, { total: "3600000", streak: Infinity }, { get: () => true }));
});

test("Worker 按实际 UTF-8 字节限流，拒绝伪 JSON 类型和坏编码", async () => {
  const { default: worker } = await import("../server/cloudflare-worker/worker.js");
  const stored = [];
  const env = { LIMIT: { limit: () => ({ success: true }) }, CATS: { put: id => stored.push(id) } };
  const post = async (body, type = "application/json") => (await worker.fetch(new Request("https://cats.example/register", {
    method: "POST", headers: { "Content-Type": type }, body,
  }), env)).status;
  const data = JSON.stringify({ uid: "42", title: "小奶猫", extra: "猫".repeat(80) });
  assert.equal(await post(data), 413);
  assert.equal(await post(data, "application/jsonp"), 415);
  const bytes = Buffer.from(data.replace("猫".repeat(80), "x"));
  bytes[bytes.lastIndexOf("x")] = 255;
  assert.equal(await post(bytes), 400);
  assert.deepEqual(stored, []);
  assert.equal(await post(data.replace("猫".repeat(80), ""), "Application/JSON; charset=utf-8"), 200);
});

test("Worker 名单不公开异常 KV 数据，重复游标不缓存残缺名单", async t => {
  const { default: worker } = await import("../server/cloudflare-worker/worker.js");
  let writes = 0, pages = 0;
  global.caches = { default: { match() {}, put() { writes++; } } };
  t.after(() => { delete global.caches; });
  const env = { CATS: { list: () => ({ keys: [
    { name: "42", metadata: { title: "小奶猫" } },
    { name: "secret", metadata: { title: "小奶猫" } },
    { name: "43", metadata: { title: "<img>" } },
  ], cursor: "same", list_complete: ++pages === 1 || pages > 4 }) } };
  const get = () => worker.fetch(new Request("https://cats.example/uids.json"), env, { waitUntil() {} });
  assert.deepEqual(await (await get()).json(), { 42: "小奶猫" });
  assert.equal((await get()).status, 503);
  assert.equal(writes, 1);
});

async function companionPage(t, reduced = false) {
  const { parseHTML } = require("linkedom");
  const { AssetsManager } = await import("../packages/core/src/renderer/utils/assets.js");
  const { document } = parseHTML("<html><body></body></html>");
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  global.document = document;
  global.window = { BiliComponents: {}, matchMedia: () => ({ matches: reduced }) };
  global.Vue = { ref: value => ({ value }), h: (type, props, children) => ({ type, props, children }) };
  const cleanup = [];
  function dispose() {
    while (cleanup.length) cleanup.pop()();
  }
  t.after(() => {
    dispose();
    delete global.document;
    delete global.window;
    delete global.Vue;
  });
  return {
    document, dispose,
    ctx: {
      assets: new AssetsManager("bilicat-fun"),
      config: { get: () => false, onChange: () => () => {} },
      onDispose: fn => cleanup.push(fn),
    },
  };
}

test("关闭统计时也能预览猫娘，重复点击重置倒计时，关闭和离开设置页清理气泡", async t => {
  const { ctx, document, dispose } = await companionPage(t);
  const { onSettingsPageLoaded } = await import("../plugins/bilicat-fun/src/renderer.js");
  let items;
  onSettingsPageLoaded({
    bind: (_, key, component, props) => ({ key, props }),
    createSettingsItem: item => { items = item.children; },
  }, ctx);
  const preview = items.find(item => item.type === "button" && item.children === "预览气泡").props.onClick;
  preview();
  const manifest = require("../plugins/bilicat-fun/manifest.json");
  const avatar = new URL(document.querySelector("img").src);
  assert.equal(avatar.href, "bililoader://plugin/" + manifest.id + "/avatar.jpg");
  const file = require("node:path").join(__dirname, "../plugins/bilicat-fun", manifest.assets, avatar.pathname.split("/").pop());
  assert.equal(require("node:fs").readFileSync(file).readUInt16BE(), 0xffd8);
  assert.match(document.querySelector("strong").textContent, /沙发干饭猫/);
  t.mock.timers.tick(5000);
  preview();
  t.mock.timers.tick(1000);
  assert.equal(document.querySelectorAll('[role="status"]').length, 1);
  document.querySelector("button").click();
  t.mock.timers.tick(200);
  assert.equal(document.body.childElementCount, 0);
  preview();
  t.mock.timers.tick(5500);
  t.mock.timers.tick(200);
  assert.equal(document.body.childElementCount, 0);
  preview();
  dispose();
  assert.equal(document.body.childElementCount, 0);
});

test("升级与休息同时触发时合并提醒，减少动态效果时立即关闭，后台不弹出", async t => {
  const { ctx, document } = await companionPage(t, true);
  const { mountCompanion } = await import("../plugins/bilicat-fun/src/companion.js");
  let change;
  ctx.config.get = key => key === "clock" ? { total: 2 * hour - 1, streak: hour - 1 } : key !== "night";
  ctx.config.onChange = fn => { change = fn; return () => {}; };
  document.hasFocus = () => true;
  mountCompanion(ctx);
  change("clock", { total: 2 * hour, streak: hour });
  const notice = document.querySelector('[role="status"]');
  assert.match(notice.textContent, /沙发干饭猫/);
  assert.match(notice.textContent, /喝口水/);
  document.querySelector("button").click();
  assert.equal(document.body.childElementCount, 0);
  document.hasFocus = () => false;
  change("clock", { total: 10 * hour, streak: 0 });
  assert.equal(document.body.childElementCount, 0);
});
