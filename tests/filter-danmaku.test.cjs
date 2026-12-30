const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseHTML } = require("linkedom");
require("./helpers.cjs");
const flush = () => new Promise(resolve => setImmediate(resolve));

async function setup(t, overrides = {}) {
  const { document, MutationObserver, Event } = parseHTML(
    '<html><head></head><body><div class="bpx-player-dm-setting-left-more"></div><div class="bpx-player-contextmenu"></div></body></html>');
  const native = () => 0;
  const engine = { config: { fn: { filter: native } }, fresh() {} };
  const window = { biliPlayer: { getManifest: () => ({ bvid: "BV123" }), danmaku: { getDanmakuX: () => engine } } };
  const frames = new Set();
  const globals = {
    window, document, Event, MutationObserver,
    location: new URL("https://bilipc.bilibili.com/player.html"),
    requestAnimationFrame(fn) { frames.add(fn); return fn; },
    cancelAnimationFrame(fn) { frames.delete(fn); },
  };
  const old = Object.fromEntries(Object.keys(globals).map(key => [key, global[key]]));
  Object.assign(global, globals);
  const settings = { ...require("../plugins/bilicat-danmaku-filter/defaults.json"), ...overrides };
  const subscriptions = new Set(), resources = [], controller = new AbortController();
  let toggle;
  const ctx = {
    config: {
      get: key => settings[key],
      onChange(fn) { subscriptions.add(fn); return () => subscriptions.delete(fn); },
      async set(key, value) { settings[key] = value; for (const fn of subscriptions) fn(key, value); },
    },
    signal: controller.signal,
    onDispose(fn) { resources.push(fn); },
    whileActive(fn) {
      let child;
      toggle = active => {
        child?.abort();
        if (active) {
          child = new AbortController();
          fn({ ...ctx, signal: child.signal, onDispose: fn => child.signal.addEventListener("abort", fn) });
        }
      };
      resources.push(() => toggle(false));
      toggle(true);
    },
  };
  function dispose() {
    controller.abort();
    for (const fn of resources.splice(0)) fn();
  }
  t.after(() => { dispose(); Object.assign(global, old); });
  function line(text) {
    const node = document.createElement("div");
    node.className = "bili-danmaku-x-dm";
    node.textContent = text;
    document.body.append(node);
    return node;
  }
  (await import("../plugins/bilicat-danmaku-filter/src/renderer.js")).onReady(ctx);
  return { ctx, line, native, engine, frames, toggle, dispose };
}

test("规则容器损坏仍能使用有效关键词，修正单个视频不影响其他配置", async t => {
  const { engine, ctx } = await setup(t, { videoWords: null, globalWords: [null, "/[不完整/", "提前剧透"] });
  assert.equal(engine.config.fn.filter({ text: "提前剧透" }), 12);
  const input = document.querySelector(".bc-dm-player input");
  input.value = "跳过";
  input.dispatchEvent(Object.assign(new Event("keydown"), { key: "Enter" }));
  await flush();
  assert.deepEqual(ctx.config.get("videoWords"), { BV123: ["跳过"] });
  await ctx.config.set("globalWords", {});
  assert.equal(engine.config.fn.filter({ text: "跳过" }), 12);
  assert.equal(engine.config.fn.filter({ text: "提前剧透" }), 0);
});

test("单量词规则对分支、重叠、转义、字符类与 Unicode 的判断保持原语义", async () => {
  const { compile } = await import("../plugins/bilicat-danmaku-filter/src/rules.js");
  const lines = ["", "ABAC", "aaab", "aaaaac", "aababc", "abbbbac", "a|ab", "a*a", "a+b", "🥞🥞好", "🥞b", "🥞a好", "aaaa\nB", "1", "a".repeat(512) + "b"];
  const patterns = ["a+ab", "aa*ab", "a+b|ac", "b|a+c|q", "a[|a]*b", "a\\|a+b", "a\\*a", "a[+]b", "\\b[a-z]+b$", "a[^b]*b", "a\\x61+b", "a\\u0061+b", "^a+b$", "🥞+好", "\\uD83E\\uDD5E+好", ".+b", ".*好", "a?b", "[\\]]+a", "a+b\\b", "a+\\B"];
  for (const source of patterns) {
    const check = compile("/" + source + "/"), reference = new RegExp(source, "iu");
    for (const line of lines) assert.equal(check(line), reference.test(line.slice(0, 512)), source + " " + line);
  }
});

test("播放器重建同一内核的过滤回调后可再次接管，停用后旧引用只返回原结果", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { engine, toggle } = await setup(t, { globalWords: ["剧透"] });
  const old = engine.config.fn.filter;
  const replacement = dm => dm.blocked || 0;
  engine.config.fn.filter = replacement;
  t.mock.timers.tick(400);
  assert.equal(engine.config.fn.filter({ text: "剧透" }), 12);
  assert.equal(engine.config.fn.filter({ text: "剧透", blocked: 27 }), 27);
  toggle(false);
  assert.equal(engine.config.fn.filter, replacement);
  assert.equal(old({ text: "剧透" }), 0);
  assert.equal(document.querySelector(".bc-dm-player"), null);
  toggle(true);
  assert.equal(engine.config.fn.filter({ text: "剧透" }), 12);
});

test("切换规则或离页时取消待显示的右键项，并撤销尚未回收的规则导出链接", async t => {
  const { ctx, line, frames, dispose } = await setup(t);
  const revoke = t.mock.method(URL, "revokeObjectURL");
  line("正常弹幕").dispatchEvent(new Event("contextmenu", { bubbles: true }));
  assert.equal(frames.size, 1);
  await ctx.config.set("quickBlock", false);
  assert.equal(frames.size, 0);
  await [...document.querySelectorAll(".bc-dm-player button")].find(el => el.textContent === "导出").onclick();
  dispose();
  assert.equal(revoke.mock.callCount(), 1);
});

test("系统时钟回拨后合并窗口重新计时，超长不同弹幕不因前缀相同折叠", async t => {
  let now = 10000;
  t.mock.method(Date, "now", () => now);
  const { line } = await setup(t, { repeater: false });
  line("你好！");
  await flush();
  now = 1000;
  const fresh = line("你好");
  line("a".repeat(512) + "甲");
  const second = line("a".repeat(512) + "乙");
  await flush();
  assert.equal(fresh.hasAttribute("data-bc-muted"), false);
  assert.equal(second.hasAttribute("data-bc-muted"), false);
});

test("播放器复用首条弹幕节点后旧句重现，不能再把次数写给新句", async t => {
  const { line } = await setup(t);
  const first = line("第一句");
  await flush();
  first.textContent = "其他内容";
  await flush();
  const again = line("第一句!");
  await flush();
  assert.equal(first.hasAttribute("data-bc-count"), false);
  assert.equal(again.hasAttribute("data-bc-muted"), false);
  assert.equal(again.dataset.bcCount, "×2");
});

test("瞬时 1000 条相似弹幕只留一条，危险嵌套规则拒绝，坏消息不打断原生回调", async t => {
  const { words } = await import("../plugins/bilicat-danmaku-filter/src/rules.js");
  for (const word of ["/(a+)+$/", "/(?:a|aa)+$/", "/a*a*a*b/", "/a{2,99}/", "/(.*)\\1/"]) {
    assert.throws(() => words([word]));
  }
  const rules = Array.from({ length: 300 }, (_, i) => "/a+z" + i + "/");
  const { engine, line, toggle } = await setup(t, { globalWords: [...rules, "超限"], repeater: false });
  const filter = engine.config.fn.filter;
  assert.equal(filter({ text: "a".repeat(511) + "!" }), 0);
  assert.equal(filter({ text: "超限" }), 0);
  assert.equal(filter({ text: "aaaz299" }), 12);
  const rows = Array.from({ length: 1000 }, (_, i) => {
    const text = i % 2 ? "Ａ 好！" : "a好";
    assert.equal(filter({ text }), 0);
    return line(text);
  });
  const updates = t.mock.method(rows[0], "setAttribute");
  await flush();
  assert.equal(updates.mock.calls.filter(call => call.arguments[0] === "data-bc-count").length, 1);
  assert.equal(rows[0].dataset.bcCount, "×1000");
  assert.equal(rows.filter(n => n.hasAttribute("data-bc-muted")).length, 999);
  assert.equal(filter({ text: { toString: null } }), 0);
  toggle(false);
  assert.equal(document.querySelector("[data-bc-muted],[data-bc-count]"), null);
});

test("弹幕列表按需渲染，搜索后跳转并立即屏蔽原句，换 P 清空旧数据", async t => {
  const { ctx, engine, toggle } = await setup(t);
  const area = document.createElement("div");
  area.className = "ugc_right--area";
  const video = document.createElement("bwp-video");
  document.body.append(area, video);
  let cid = 1;
  window.biliPlayer.getManifest = () => ({ bvid: "BV123", cid });
  const dmArray = Array.from({ length: 6000 }, (_, i) => ({ oid: 1, stime: i, text: "弹幕" + i }));
  dmArray.push({ oid: 1, stime: 65.5, text: "/目标/" });
  engine.manager = { dataBase: { dmArray } };
  await ctx.config.set("danmakuList", true);
  const header = area.querySelector("button");
  assert.match(header.textContent, /6001/);
  assert.equal(header.getAttribute("aria-expanded"), "false");
  assert.equal(area.querySelectorAll(".bc-dm-row").length, 0);
  header.click();
  const rows = () => area.querySelectorAll(".bc-dm-row");
  assert.ok(rows().length > 0 && rows().length < 40);
  const scroll = area.querySelector(".bc-dm-scroll");
  scroll.scrollTop = 3400;
  scroll.onscroll();
  assert.ok([...rows()].some(row => row.textContent.includes("弹幕100")));
  const input = area.querySelector("input");
  input.value = "目标";
  input.dispatchEvent(new Event("input"));
  assert.equal(rows().length, 1);
  assert.match(rows()[0].textContent, /01:05/);
  rows()[0].querySelector("button").click();
  assert.equal(video.currentTime, 65.5);
  rows()[0].lastElementChild.click();
  await flush();
  assert.equal(engine.config.fn.filter({ text: "/目标/" }), 12);
  assert.equal(engine.config.fn.filter({ text: "目标" }), 0);
  cid++;
  dmArray.push({ oid: 2, stime: 3, text: "第二集" });
  await ctx.config.set("quickBlock", false);
  assert.ok(area.textContent.includes("第二集"));
  assert.ok(!area.textContent.includes("目标"));
  await ctx.config.set("danmakuList", false);
  assert.equal(area.childElementCount, 0);
  await ctx.config.set("danmakuList", true);
  assert.equal(area.childElementCount, 1);
  toggle(false);
  assert.equal(area.childElementCount, 0);
});
