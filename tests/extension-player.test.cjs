const { test } = require("node:test");
const assert = require("node:assert/strict");
const { manager } = require("./helpers.cjs");
const { page, id } = require("./extension-page.cjs");

const bv = "BV17x411w7KC", next = "BV1xx411c7mD";
const detail = `<div class="app_video--detail"><h1 class="video-title">视频</h1><div class="video-data"></div>
  <div class="app_video--detail-bvid"><span class="item bvid">${bv}</span></div></div>`;
const media = '<video class="preview"></video><div class="bpx-player-video-wrap"><video></video></div>';
const host = ".bc-episode-search";
const titles = ["第一集", "CSS 课", "习题", "第二集", "Css 练习"];
const parts = (items = titles, mode = "list") => `<div class="app_ugc--page"><div class="cur-list">
  <ul class="${mode}-box">${items.map((part, i) => `<li><span class="${mode === "list" ? "part" : ""}">${mode === "list" ? part : i + 1}</span></li>`).join("")}</ul></div></div>`;
async function player(t, extra = "") {
  const html = media + detail + extra;
  const fixture = await page(t, html, "player.html");
  const video = document.querySelector(".bpx-player-video-wrap video");
  const playing = (node = video) => node.dispatchEvent(new fixture.Event("playing", { bubbles: true }));
  return { ...fixture, html, playing, video, button: () => document.querySelector(".bc-copy-timestamp") };
}

function useStore() {
  const ugc = { bvid: bv, cid: 12, videoData: { View: { bvid: bv } }, pages: titles.map(part => ({ part })) };
  const player = {};
  const map = new Map([["useUgcStore", ugc], ["usePlayerStore", player]]);
  window.app = { __vue_app__: { _context: { provides: { [Symbol()]: { _s: map } } } } };
  return { ugc, player };
}

test("播放才记录，忽略预览、番剧和切片中间态，最近 2000 个 BV 去重淘汰，关停不写入", async t => {
  const { store, playing, set, stop } = await player(t);
  const key = "bilicat.watched.v1";
  const state = useStore();
  playing(document.querySelector(".preview"));
  state.player.isOgv = true;
  playing();
  state.player.isOgv = false;
  state.ugc.bvid = next;
  playing();
  assert.equal(store.size, 0);
  const records = Array.from({ length: 2000 }, (_, i) => "BV" + String(i).padStart(10, "0"));
  store.set(key, JSON.stringify(records));
  state.ugc.bvid = bv;
  playing();
  playing();
  assert.deepEqual(JSON.parse(store.get(key)), [...records.slice(1), bv]);
  state.ugc.bvid = state.ugc.videoData.View.bvid = records[3];
  playing();
  assert.deepEqual(JSON.parse(store.get(key)), [...records.slice(1, 3), ...records.slice(4), bv, records[3]]);
  set("mark-watched", false);
  state.ugc.bvid = state.ugc.videoData.View.bvid = next;
  store.clear();
  playing();
  assert.equal(store.size, 0);
  set("mark-watched", true);
  playing();
  assert.deepEqual(JSON.parse(store.get(key)), [next]);
  stop();
  store.clear();
  state.ugc.bvid = state.ugc.videoData.View.bvid = bv;
  playing();
  assert.equal(store.size, 0);
});

test("标题下点击读取主视频而非预览，向下取整、零秒省略、跨小时格式与 AV 显示兼容", async t => {
  const { video, button, copied, flush, set, stop } = await player(t);
  const { ugc } = useStore();
  document.querySelector(".bvid").textContent = "av123";
  document.querySelector(".preview").currentTime = 999;
  const url = "https://www.bilibili.com/video/" + bv;
  for (const [time, suffix, stamp] of [[125.99, "?t=125", "02:05"], [0.99, "", "00:00"], [3661.2, "?t=3661", "01:01:01"]]) {
    video.currentTime = time;
    button().click();
    await flush();
    assert.equal(copied.at(-1), url + suffix);
    assert.equal(button().textContent, "已复制空降链接 " + stamp);
  }
  ugc.bvid = next;
  button().click();
  assert.equal(copied.length, 3);
  ugc.videoData.View.bvid = next;
  video.currentTime = NaN;
  button().click();
  assert.equal(copied.length, 3);
  set("copy-timestamp", false);
  assert.ok(!button());
  set("copy-timestamp", true);
  video.currentTime = 1;
  button().click();
  assert.equal(copied.at(-1), "https://www.bilibili.com/video/" + next + "?t=1");
  stop();
  assert.ok(!button());
});

test("拒绝剪贴板时可手动复制，关闭、换片和迟到的异步拒绝不残留弹窗", async t => {
  const { video, clipboard, button, set, flush, stop } = await player(t);
  video.currentTime = 125;
  clipboard.writeText = async () => { throw Error("denied"); };
  button().click();
  await flush();
  const field = document.querySelector("dialog input");
  assert.equal(field.selected, true);
  assert.equal(field.value, "https://www.bilibili.com/video/" + bv + "?t=125");
  document.querySelector(".bvid").textContent = next;
  await flush();
  assert.ok(!document.querySelector("dialog"));
  button().click();
  await flush();
  set("copy-timestamp", false);
  assert.ok(!document.querySelector("dialog"));
  set("copy-timestamp", true);
  button().click();
  stop();
  await flush();
  assert.ok(!document.querySelector("dialog"));
});

const box = () => document.querySelector(host + " input");
const count = () => document.querySelector(host + " span")?.textContent;
const filtered = () => [...document.querySelectorAll('[data-bc-episode="hide"]')];
function type(Event, text, composing = false) {
  box().value = text;
  box().dispatchEvent(Object.assign(new Event("input", { bubbles: true }), { isComposing: composing }));
}

test("四集不打扰，第五集异步出现才可筛选，输入法选字不触发播放快捷键，清空和换片还原", async t => {
  const { Event, flush, set, playing, stop } = await player(t, parts(titles.slice(0, 4)));
  assert.ok(!box());
  const row = document.createElement("li");
  row.innerHTML = '<span class="part">Css 练习</span>';
  document.querySelector("ul").append(row);
  await flush();
  assert.equal(count(), "5/5");
  let shortcuts = 0;
  for (const type of ["keydown", "keypress", "keyup"]) document.addEventListener(type, () => shortcuts++);
  function keys(isComposing) {
    for (const type of ["keydown", "keypress", "keyup"]) {
      const key = new Event(type, { bubbles: true, cancelable: true });
      box().dispatchEvent(Object.assign(key, { code: "Space", isComposing, keyCode: isComposing ? 229 : 32 }));
      assert.ok(!key.defaultPrevented);
    }
  }
  const list = document.querySelector(".cur-list");
  list.scrollTop = 84;
  type(Event, " cSs ");
  assert.equal(list.scrollTop, 0);
  keys(false);
  assert.equal(count(), "2/5");
  assert.deepEqual(filtered().map(node => node.textContent), ["第一集", "习题", "第二集"]);
  box().dispatchEvent(new Event("compositionstart"));
  type(Event, "第", true);
  keys(true);
  assert.equal(count(), "2/5");
  box().dispatchEvent(new Event("compositionend"));
  assert.equal(shortcuts, 0);
  assert.deepEqual(filtered().map(node => node.textContent), ["CSS 课", "习题", "Css 练习"]);
  document.querySelector(host + " button").click();
  assert.equal(list.scrollTop, 84);
  assert.equal(box().value, "");
  assert.equal(filtered().length, 0);
  type(Event, "找不到");
  assert.equal(count(), "0/5");
  set("copy-timestamp", false);
  assert.equal(count(), "0/5");
  document.querySelector(".bvid").textContent = next;
  playing();
  await flush();
  assert.equal(box().value, "");
  assert.equal(count(), "5/5");
  type(Event, "习题");
  set("episode-search", false);
  assert.ok(!box());
  assert.equal(filtered().length, 0);
  set("episode-search", true);
  assert.equal(count(), "5/5");
  row.remove();
  await flush();
  assert.ok(!box());
  stop();
});

test("数字网格也能按分 P 名称检索，同 BV 换分 P、停用和恢复不保留旧词", async t => {
  const { Event, flush, playing, stop } = await player(t);
  const { ugc } = useStore();
  document.body.insertAdjacentHTML("beforeend", parts(titles, "module"));
  await flush();
  type(Event, "CSS");
  assert.equal(count(), "2/5");
  ugc.cid++;
  playing();
  await flush();
  assert.equal(box().value, "");
  type(Event, "练习");
  manager.setPluginEnabled(id, false);
  assert.ok(!box());
  assert.equal(filtered().length, 0);
  manager.setPluginEnabled(id, true);
  assert.equal(count(), "5/5");
  stop();
});

test("合集嵌套分 P 只展开匹配组，保留原生折叠，离页还原列表和全部样式", async t => {
  const episode = name => `<div class="video-episode-card"><div class="video-episode-card__info-title">${name}</div></div>`;
  const list = `<div class="app_sections--area"><div class="video-section-content-list">
    ${episode("课前")}${episode("课后")}<div class="video-pages-card">
    <div class="video-pages-card__info-title">实战</div><div class="video-pages-card__list" style="display:none">
    ${episode("苹果")}${episode("橘子")}${episode("西瓜")}</div></div></div></div>`;
  const { Event, navigation, html, stop } = await player(t, list);
  type(Event, "橘子");
  assert.equal(count(), "1/5");
  const nested = document.querySelector(".video-pages-card__list");
  assert.equal(nested.getAttribute("data-bc-episode"), "expand");
  type(Event, "实战");
  assert.equal(count(), "3/5");
  type(Event, "课");
  assert.equal(count(), "2/5");
  assert.equal(nested.parentElement.getAttribute("data-bc-episode"), "hide");
  navigation.abort();
  assert.equal(document.body.innerHTML, html);
  stop();
  assert.equal(document.querySelectorAll("style").length, 0);
});

test("先播放后挂载详情的 bwp-video 也能标记和空降，停用时撤销待执行的刷新", async t => {
  const { store, copied, set, Event, flush } = await page(t,
    '<div class="bpx-player-video-wrap"><bwp-video></bwp-video></div>', "player.html");
  const video = document.querySelector("bwp-video");
  const play = () => video.dispatchEvent(new Event("playing", { bubbles: true }));
  video.currentTime = 119.9;
  play();
  await flush();
  assert.equal(store.size, 0);
  document.body.insertAdjacentHTML("beforeend", detail);
  await flush();
  assert.deepEqual([...store.values()], [JSON.stringify([bv])]);
  document.querySelector(".bc-copy-timestamp").click();
  assert.deepEqual(copied, ["https://www.bilibili.com/video/" + bv + "?t=119"]);
  store.clear();
  play();
  assert.equal(store.size, 1);
  set("episode-search", false);
  set("copy-timestamp", false);
  set("mark-watched", false);
  await flush();
  assert.ok(!document.querySelector(".bc-copy-timestamp"));
  set("copy-timestamp", true);
  document.querySelector(".bvid").textContent = next;
  await new Promise(resolve => setImmediate(resolve));
  manager.setPluginEnabled(id, false);
  await flush();
  assert.equal(document.querySelectorAll(".bc-copy-timestamp, style").length, 0);
});

test("损坏已看记录按最近一次有效播放去重，配额不足不丢旧数据，恢复后可再次记录", async t => {
  const { store, playing } = await player(t);
  const { readWatched } = await import("../plugins/bililoader-extension/src/modules/watched.js");
  const key = "bilicat.watched.v1";
  const ids = Array.from({ length: 2000 }, (_, i) => "BV" + String(i).padStart(10, "0"));
  const raw = JSON.stringify([...ids, null, "bad", ids[0]]);
  store.set(key, raw);
  assert.deepEqual([...readWatched()], [...ids.slice(1), ids[0]]);
  store.set(key, JSON.stringify([...ids, bv]));
  playing();
  assert.deepEqual(JSON.parse(store.get(key)), [...ids.slice(1), bv]);
  store.set(key, raw);
  const denied = t.mock.method(window.localStorage, "getItem", () => { throw new DOMException("denied", "SecurityError"); });
  playing();
  assert.equal(store.get(key), raw);
  denied.mock.restore();
  const full = t.mock.method(window.localStorage, "setItem", () => { throw new DOMException("full", "QuotaExceededError"); });
  playing();
  assert.equal(store.get(key), raw);
  full.mock.restore();
  playing();
  assert.deepEqual(JSON.parse(store.get(key)), [...ids.slice(2), ids[0], bv]);
  store.set(key, "[");
  playing();
  assert.deepEqual(JSON.parse(store.get(key)), [bv]);
});

test("损坏播放时间和伪造 BV 不复制，分 P 标题和搜索输入只作为文本", async t => {
  const { video, copied, button, Event, flush } = await player(t, parts(titles, "module"));
  const { ugc } = useStore();
  const payload = '<img src=x onerror="alert(1)">';
  ugc.pages[0].part = payload;
  for (const time of [-1, Infinity, 1e30, NaN]) {
    video.currentTime = time;
    button().click();
  }
  ugc.bvid = ugc.videoData.View.bvid = "javascript:alert(1)";
  video.currentTime = 1;
  button().click();
  assert.deepEqual(copied, []);
  document.querySelector("li").textContent = "01";
  await flush();
  type(Event, payload);
  assert.equal(count(), "1/5");
  assert.equal(document.querySelector("img"), null);
});
