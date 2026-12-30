const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseHTML } = require("linkedom");
require("./helpers.cjs");
const flush = () => new Promise(resolve => setImmediate(resolve));

async function setup(t, overrides = {}) {
  const { document, MutationObserver, Event } = parseHTML(
    '<html><head></head><body><div class="bpx-player-dm-setting-left-more"></div><div class="bpx-player-contextmenu"></div></body></html>');
  const native = () => 0;
  const engine = {
    manager: { visualArray: [] },
    searchAreaDanmaku(x, y) {
      return this.manager.visualArray.filter(dm => x >= dm.x && x <= dm.x + dm.width && y >= dm.y && y <= dm.y + dm.height);
    },
    config: { fn: { filter: native } }, fresh() {},
  };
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
  const body = area.querySelector(".bc-dm-body");
  for (const open of [false, true, false]) {
    header.click();
    assert.equal(header.getAttribute("aria-expanded"), String(open));
    assert.equal(body.hasAttribute("inert"), !open);
  }
  await ctx.config.set("danmakuList", false);
  assert.equal(area.childElementCount, 0);
  await ctx.config.set("danmakuList", true);
  assert.equal(area.childElementCount, 1);
  toggle(false);
  assert.equal(area.childElementCount, 0);
});

test("全半角问号与重复问号合并，保留其他符号、混合标点和普通问句", async t => {
  const { line } = await setup(t);
  const first = line("?");
  for (let i = 0; i < 98; i++) line(["？", "???", "? ？"][i % 3]);
  const others = ["!", "?!", "真的？", "★"].map(line);
  line("★★★");
  await flush();
  assert.equal(first.dataset.bcCount, "×99");
  assert.equal(others.at(-1).dataset.bcCount, "×2");
  assert.ok(others.every(n => !n.hasAttribute("data-bc-muted")));
  assert.equal(document.querySelectorAll("[data-bc-muted]").length, 99);
});

async function hover(node) {
  node.classList.add("bili-danmaku-x-paused");
  const tip = nativeTip();
  tip.className = "bpx-player-dm-tip bpx-player-showB";
  await flush();
  assert.equal(tip.querySelectorAll("button").length, 2);
  return tip;
}

test("悬停强制折叠跨窗口累计，继续后放行，换 P 恢复自动合并", async t => {
  let now = 1000, cid = 1;
  t.mock.method(Date, "now", () => now);
  const { line, ctx, toggle } = await setup(t);
  window.biliPlayer.getManifest = () => ({ bvid: "BV123", cid });
  const first = line("?");
  await flush();
  now += 16000;
  const second = line("？");
  const tip = await hover(first);
  const fold = tip.querySelector("button");
  assert.equal(fold.title, "折叠同类为 ×N");
  fold.click();
  assert.equal(first.dataset.bcCount, "×2");
  assert.ok(second.hasAttribute("data-bc-muted"));
  now += 16000;
  line("???");
  await flush();
  assert.equal(first.dataset.bcCount, "×3");
  assert.equal(fold.title, "取消折叠，继续显示");
  fold.click();
  line("?");
  await flush();
  assert.equal(document.querySelector("[data-bc-muted],[data-bc-count]"), null);
  cid++;
  document.querySelectorAll(".bili-danmaku-x-dm").forEach(n => n.remove());
  const next = line("?");
  line("?");
  await flush();
  assert.equal(next.dataset.bcCount, "×2");
  next.classList.add("bili-danmaku-x-paused");
  await flush();
  const resume = tip.querySelector("button");
  assert.equal(resume.title, "取消折叠，继续显示");
  resume.click();
  assert.equal(next.hasAttribute("data-bc-count"), false);
  await ctx.config.set("quickBlock", false);
  assert.equal(tip.querySelector("button"), null);
  assert.equal(next.dataset.bcCount, "×2");
  await ctx.config.set("quickBlock", true);
  toggle(false);
  assert.equal(tip.querySelector("button"), null);
  assert.equal(next.hasAttribute("data-bc-count"), false);
});

test("悬停屏蔽原句立即更新列表和画面，不屏蔽包含问号的句子或其他分 P", async t => {
  const { line, engine, ctx } = await setup(t);
  let cid = 1;
  window.biliPlayer.getManifest = () => ({ bvid: "BV123", cid });
  const area = document.createElement("div");
  area.className = "ugc_right--area";
  document.body.append(area);
  engine.manager = { dataBase: { dmArray: ["?", "真的?"].map(text => ({ text, stime: 1 })) } };
  const node = line("?");
  const tip = await hover(node);
  area.querySelector("button").click();
  tip.querySelectorAll("button")[1].click();
  await flush();
  assert.ok(node.hasAttribute("data-bc-muted"));
  assert.equal(area.querySelectorAll(".bc-dm-row").length, 1);
  assert.equal(engine.config.fn.filter({ text: "真的?" }), 0);
  assert.equal(engine.config.fn.filter({ text: "?" }), 12);
  cid++;
  assert.equal(engine.config.fn.filter({ text: "?" }), 0);
  assert.equal(Object.keys(ctx.config.get("videoWords")).length, 1);
});

test("首条退场后强制折叠接续计数，重扫不重复计数，隐藏悬浮条撤销旧操作", async t => {
  const { line, ctx } = await setup(t, { deduplicate: false });
  const wrap = document.createElement("div");
  wrap.className = "bpx-player-row-dm-wrap";
  document.body.append(wrap);
  function show(text) {
    const node = line(text);
    node.classList.add("bili-danmaku-x-show");
    wrap.append(node);
    return node;
  }
  const first = show("测试");
  show("测试！");
  const tip = await hover(first);
  tip.querySelector("button").click();
  assert.equal(first.dataset.bcCount, "×2");
  const stale = tip.querySelector(".bc-dm-block");
  tip.classList.add("bpx-player-hide");
  first.classList.remove("bili-danmaku-x-show", "bili-danmaku-x-paused");
  await flush();
  assert.equal(tip.querySelector("button"), null);
  stale.click();
  assert.deepEqual(ctx.config.get("videoWords"), {});
  const next = show("测试");
  await flush();
  assert.equal(next.dataset.bcCount, "×3");
  await ctx.config.set("bait", false);
  assert.equal(wrap.querySelector("[data-bc-count]").dataset.bcCount, "×3");
  assert.equal(wrap.querySelectorAll("[data-bc-muted]").length, 1);
  await ctx.config.set("quickBlock", false);
  assert.equal(wrap.querySelector("[data-bc-count],[data-bc-muted]"), null);
});

function nativeTip() {
  const wrap = document.createElement("div");
  wrap.className = "bpx-player-dialog-wrap";
  const tip = document.createElement("div");
  tip.className = "bpx-player-dm-tip bpx-player-showB bpx-player-hide";
  tip.innerHTML = ["svgm", "svgl", "like", "like-num", "copy", "recall", "back"]
    .map(name => `<div class="bpx-player-dm-tip-${name}">${name === "like-num" ? "46" : "<svg></svg>"}</div>`).join("");
  wrap.append(tip);
  document.body.append(wrap);
  return tip;
}

function visual(element, x) {
  element.classList.add("bili-danmaku-x-show");
  element.setAttribute("role", "comment");
  return { element, x, y: 10, width: 100, height: 25, textData: { text: element.textContent }, mouseEnter() {} };
}

test("暂停时官方跳过 mouseEnter，复用操作条仍可折叠和恢复，原生按钮不受影响", async t => {
  const { engine, line } = await setup(t, { deduplicate: false });
  const tip = nativeTip();
  const first = visual(line("老Biu也玩过"), 10), second = visual(line("老Biu也玩过"), 140);
  engine.manager.visualArray = [first, second];
  await flush();
  assert.equal(tip.querySelector("button"), null);
  engine.searchAreaDanmaku(20, 20);
  tip.className = "bpx-player-dm-tip bpx-player-showLT";
  tip.style.left = "82px";
  await flush();
  assert.equal(tip.querySelectorAll(".bc-dm-action").length, 2);
  const copy = tip.querySelector(".bpx-player-dm-tip-copy");
  let clicks = 0;
  copy.onclick = () => clicks++;
  copy.click();
  const fold = tip.querySelector("button");
  fold.click();
  assert.equal(first.element.dataset.bcCount, "×2");
  assert.equal(engine.searchAreaDanmaku(150, 20).length, 0);
  fold.click();
  assert.equal(first.element.hasAttribute("data-bc-count"), false);
  assert.equal(engine.searchAreaDanmaku(150, 20)[0], second);
  assert.equal(clicks, 1);
  tip.classList.add("bpx-player-hide");
  await flush();
  engine.searchAreaDanmaku(150, 20);
  tip.className = "bpx-player-dm-tip bpx-player-showB";
  await flush();
  tip.querySelector(".bc-dm-block").click();
  await flush();
  assert.equal(engine.searchAreaDanmaku(150, 20).length, 0);
  assert.ok(tip.hasAttribute("data-bc-suppressed"));
});

test("原生坐标搜索排除被合并和屏蔽的对象，保留重叠的可见弹幕，停用后恢复", async t => {
  const { engine, line, toggle } = await setup(t, { globalWords: ["剧透"], quickBlock: false });
  const first = visual(line("好看"), 0), duplicate = visual(line("好看"), 120), blocked = visual(line("剧透"), 0);
  engine.manager.visualArray = [first, duplicate, blocked];
  await flush();
  assert.equal(first.element.dataset.bcCount, "×2");
  assert.equal(engine.searchAreaDanmaku(130, 15).length, 0);
  assert.deepEqual(engine.searchAreaDanmaku(15, 15), [first]);
  const rules = [...document.querySelectorAll("style")].flatMap(el => [...el.sheet.cssRules]);
  const hidden = rules.find(rule => rule.selectorText === "[data-bc-muted]");
  assert.equal(hidden.style.display, "none");
  assert.equal(hidden.style["pointer-events"], "none");
  toggle(false);
  assert.deepEqual(engine.searchAreaDanmaku(130, 15), [duplicate]);
  assert.deepEqual(engine.searchAreaDanmaku(15, 15), [first, blocked]);
});
