const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseHTML } = require("linkedom");
const defaults = require("../plugins/bilicat-series-progress/defaults.json");
const plugin = () => import("../plugins/bilicat-series-progress/src/renderer.js");
const flush = () => new Promise(resolve => setImmediate(resolve));

async function player(t, extra = {}, options = {}) {
  const dom = parseHTML('<html><body><div class="bpx-player-video-wrap"><video></video></div><div class="ugc_right--area"><div class="app_ugc--page"></div></div></body></html>');
  const calls = [], handlers = new Set(), cleanup = [];
  const ugc = { bvid: "BV1", cid: 10, pages: ["开场","中篇","尾声"].map((part,i) => ({ cid:10+i, part, page:i+1 })),
    ugcReload: target => calls.push(target), ...extra };
  const stores = new Map([["useUgcStore",ugc]]);
  const manifest = { cid: ugc.cid };
  const app = { __vue_app__: { config: { globalProperties: { $pinia: { _s:stores } } } } };
  const win = Object.assign(new EventTarget(), { app, biliPlayer: { getManifest: () => manifest },
    BiliComponents: await import("../packages/core/src/renderer/utils/series.js") });
  const values = { ...defaults, ...options };
  const config = {
    get: key => values[key],
    onChange(fn) { handlers.add(fn); return () => handlers.delete(fn); },
    async set(key,value) {
      values[key] = value;
      for (const fn of handlers) fn(key,value);
    },
  };
  Object.assign(global, { window:win, document:dom.document, location:{ pathname:"/player.html" } });
  const media = document.querySelector("video");
  Object.assign(media, { duration:100, currentTime:0, paused:true });
  t.mock.timers.enable({ apis:["Date","setInterval"], now:1000 });
  const tick = (ms=400) => t.mock.timers.tick(ms);
  const dispose = () => cleanup.splice(0).forEach(fn => fn());
  t.after(() => { dispose(); delete global.document; delete global.window; delete global.location; });
  (await plugin()).onReady({ config, onDispose:fn => cleanup.push(fn) });
  function play(seconds, type="timeupdate") {
    media.currentTime = seconds;
    media.dispatchEvent(new dom.Event(type));
  }
  return { tick, manifest, calls, media, ugc, play, config, values, dispose, handlers };
}

test("单集静默，选集延迟出现才挂载，切回单集和停用都移除卡片及播放监听", async t => {
  const { ugc, play, values, tick, config, dispose, handlers } = await player(t,{ pages:[{cid:10}] });
  const card = () => document.querySelector(".bc-series");
  assert.equal(card(),null);
  play(20,"pause");
  assert.deepEqual(values.records,{});
  ugc.pages.push({cid:11});
  tick();
  assert.equal(card().nextElementSibling.className,"app_ugc--page");
  assert.ok(card().querySelector("article").hidden);
  ugc.pages.pop();
  tick();
  assert.equal(card(),null);
  ugc.pages.push({cid:11});
  tick();
  await config.set("enabled",false);
  assert.equal(card(),null);
  await config.set("enabled",true);
  assert.ok(card());
  dispose();
  tick();
  play(50,"pause");
  assert.equal(handlers.size,0);
  assert.equal(card(),null);
  assert.deepEqual(values.records,{});
});

test("播放器全局 article 样式不能让收起的分 P 内容露出", async t => {
  await player(t);
  const host = document.createElement("style");
  host.textContent = "article, aside, nav, section { display: block }";
  document.body.append(host);
  const body = document.querySelector(".bc-series article");
  // linkedom 不做布局，用 CSSOM 检查真实节点匹配的强制显示规则。
  const displays = () => [...document.querySelectorAll("style")]
    .flatMap(style => [...style.sheet.cssRules])
    .filter(rule => rule.style?.display && body.matches(rule.selectorText));
  const important = () => displays().filter(rule => rule.style.getPropertyPriority("display") === "important");
  assert.equal(displays().at(-1).style.display, "block");
  assert.deepEqual(important().map(rule => rule.style.display), ["none"]);
  document.querySelector(".bc-series-title").click();
  assert.ok(!important().some(rule => rule.style.display === "none"));
});

test("收起动画未结束就重新展开，旧动画回调不会隐藏内容", async t => {
  await player(t);
  const title = document.querySelector(".bc-series-title");
  const body = document.querySelector(".bc-series article");
  let animation;
  body.animate = () => animation = { cancel() {} };
  title.click();
  animation.onfinish();
  title.click();
  const closing = animation;
  assert.ok(body.inert);
  title.click();
  closing.onfinish();
  animation.onfinish();
  assert.equal(body.hidden, false);
  assert.equal(body.inert, false);
  title.click();
  animation.onfinish();
  assert.ok(body.hidden);
});

test("反复折叠、自动保存和切 P 期间短暂缺失选集数据都保持用户选择", async t => {
  const { tick, ugc, manifest, media, values } = await player(t);
  const title = () => document.querySelector(".bc-series-title");
  function check(open) {
    assert.equal(title().getAttribute("aria-expanded"), String(open));
    assert.equal(document.querySelector(".bc-series article").hidden, !open);
  }
  check(false);
  for (const open of [true, false, true]) {
    title().click();
    check(open);
    media.paused = false;
    media.currentTime += 10;
    tick(10000);
    await flush();
    assert.equal(values.records["v:BV1/10"].seconds, media.currentTime);
    check(open);
  }
  ugc.cid = null;
  tick();
  assert.equal(title(), null);
  ugc.cid = manifest.cid = 11;
  tick();
  check(true);
  assert.match(document.querySelector(".bc-series-row [aria-current=true]").textContent, /中篇/);
  title().click();
  ugc.cid = manifest.cid = 12;
  tick();
  check(false);
  title().click();
  ugc.bvid = "BV2";
  tick();
  check(false);
});

test("节流落盘，切 P 补存尾段，换源期间禁止串写，返回后覆盖官方初始位置", async t => {
  const { play, values, tick, manifest, ugc, media } = await player(t);
  play(20);
  assert.deepEqual(values.records,{});
  tick(10000);
  play(30);
  assert.equal(values.records["v:BV1/10"].seconds,30);
  play(34);
  ugc.cid = 11;
  tick();
  assert.equal(values.records["v:BV1/10"].seconds,34);
  play(76,"pause");
  assert.equal(values.records["v:BV1/11"],undefined);
  manifest.cid = 11;
  tick();
  play(60,"pause");
  await flush();
  assert.deepEqual(values.records["v:BV1/11"],{ series:"v:BV1",seconds:60,duration:100,viewedAt:11800 });
  manifest.cid = ugc.cid = 10;
  tick();
  play(8,"pause");
  tick(1200);
  assert.equal(media.currentTime,34);
});

test("固定书签不随播放改变，筛选保留原集号，已看可撤销且保留百分比", async t => {
  const { play, media, values, calls } = await player(t);
  document.querySelector(".bc-series-title").click();
  const [add,clear,mark] = document.querySelectorAll(".bc-series nav button");
  play(25);
  add.click();
  play(52,"pause");
  mark.click();
  assert.equal(values.records["v:BV1/10"].watched,true);
  mark.click();
  await flush();
  assert.equal(values.records["v:BV1/10"].watched,false);
  assert.equal(document.querySelector(".bc-series-row small").textContent,"★ 52%");
  add.click();
  assert.equal(media.currentTime,25);
  clear.click();
  assert.equal(values.records["v:BV1/10"].bookmark,null);
  const search = document.querySelector(".bc-series input");
  for (const q of ["尾声","3"]) {
    search.value = q;
    search.oninput();
    assert.equal(document.querySelectorAll(".bc-series-row").length,1);
  }
  document.querySelector(".bc-series-row button").click();
  assert.deepEqual(calls,[{ bvid:"BV1", page:3 }]);
});

test("合集跨 BV 手动续播优先书签，关闭自动恢复也可用，清空后无旧记录回写", async t => {
  const allEpisodes = [{ cid:10,bvid:"BV1" },{ cid:20,bvid:"BV2",page:{ page:2 } }];
  const { tick, ugc, manifest, media, calls, config, play, values } = await player(t,
    { allEpisodes, videoData:{ View:{ ugc_season:{id:7} } } },
    { restore:false, records:{ "s:7/20":{series:"s:7",bookmark:15,seconds:48} } });
  document.querySelector(".bc-series-title").click();
  document.querySelectorAll(".bc-series-row button")[1].click();
  assert.deepEqual(calls,[{bvid:"BV2",page:2}]);
  ugc.bvid = "BV2";
  ugc.cid = manifest.cid = 20;
  tick();
  tick(1200);
  assert.equal(media.currentTime,15);
  play(50);
  await config.set("records",{});
  ugc.cid = manifest.cid = 10;
  ugc.bvid = "BV1";
  tick();
  assert.deepEqual(values.records,{});
});

test("记录上限淘汰最久未更新的集，系列计数去重", async () => {
  const { update, seriesCount } = await import("../plugins/bilicat-series-progress/src/records.js");
  let records = Object.fromEntries(Array.from({length:1500},(_,i) => ["a/"+i,{series:"a"}]));
  records = update(records,"a",0,{watched:true});
  records = update(records,"b",1,{bookmark:0});
  assert.equal(Object.keys(records).length,1500);
  assert.equal(records["a/1"],undefined);
  assert.equal(records["a/0"].watched,true);
  assert.equal(seriesCount(records),2);
});

test("设置页显示系列数量并清空本机记录，退出后取消订阅", async t => {
  const { config, handlers, values } = await player(t,{}, { records:{ a:{series:"s:1"}, b:{series:"s:1"} } });
  let settings, off;
  global.Vue = { ref:value => ({value}), h:(type,props,children) => ({type,props,children}) };
  t.after(() => { delete global.Vue; });
  (await plugin()).onSettingsPageLoaded({
    bind:(_,key) => key, createSettingsItem:item => { settings = item; },
  }, { config, onDispose:fn => { off = fn; } });
  assert.deepEqual(settings.children.slice(0,2),["enabled","restore"]);
  const render = settings.children[2].type;
  assert.match(render().children[0],/1 个系列/);
  await render().children[1].props.onClick();
  assert.deepEqual(values.records,{});
  assert.ok(render().children[1].props.disabled);
  off();
  assert.equal(handlers.size,1);
});
