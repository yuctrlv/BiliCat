const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseHTML } = require("linkedom");
const defaults = require("../plugins/bilicat-series-progress/defaults.json");
const plugin = () => import("../plugins/bilicat-series-progress/src/renderer.js");
const flush = () => new Promise(resolve => setImmediate(resolve));

async function player(t, extra = {}, options = {}) {
  const rows = [1,2,3].map(i => `<li><div class="clickitem p_relative">
    <div class="link-content"><span class="part">P${i}</span></div>
    <div class="duration">01:40</div></div></li>`).join("");
  const dom = parseHTML(`<html><head></head><body>
    <div class="bpx-player-video-wrap"><video></video></div>
    <div class="ugc_right--area"><div class="app_ugc--page"><div class="head-con">视频选集</div>
      <div class="cur-list"><ul class="list-box">${rows}</ul></div>
    </div></div></body></html>`);
  const original = dom.document.documentElement.outerHTML;
  const handlers = new Set(), cleanup = [];
  const ugc = { bvid: "BV1", cid: 10, pages: ["开场","中篇","尾声"].map((part,i) => ({ cid:10+i, part, page:i+1 })),
    ...extra };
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
  return { original, tick, manifest, media, ugc, play, config, values, dispose, handlers };
}

const one = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const click = name => one(".bc-sp-" + name).click();

// linkedom 没有布局引擎，用 CSSOM 检查实际命中节点的声明。
function stylesFor(node) {
  return all("head style").flatMap(style => [...style.sheet.cssRules])
    .filter(rule => !rule.selectorText.includes("::") && node.matches(rule.selectorText.replace(/:(hover|focus-within)/g, "[data-$1]")))
    .map(rule => rule.style);
}

function checkTrack(row) {
  const track = row.querySelector(".bc-sp-track");
  const rules = stylesFor(track);
  for (const edge of ["left","right","bottom"]) {
    assert.equal(rules.find(rule => rule[edge])?.[edge], "0", edge);
  }
  assert.ok(stylesFor(row).some(rule => rule.overflow === "hidden"));
}

test("单集静默，停用、切走和卸载完全还原选集和监听", async t => {
  const { original, ugc, play, values, tick, config, dispose, handlers } = await player(t,{ pages:[{cid:10}] });
  const clean = () => assert.equal(document.documentElement.outerHTML,original);
  clean();
  ugc.pages.push({cid:11},{cid:12});
  tick();
  assert.ok(one(".head-con + .bc-sp-bar"));
  assert.equal(all(".bc-sp-bar").length,1);
  ugc.pages.splice(1);
  tick();
  clean();
  ugc.pages.push({cid:11},{cid:12});
  tick();
  await config.set("enabled",false);
  clean();
  await config.set("enabled",true);
  assert.equal(all(".bc-sp-check").length,3);
  dispose();
  tick();
  play(50,"pause");
  assert.equal(handlers.size,0);
  clean();
  assert.deepEqual(values.records,{});
});

test("原生每行独立标记，不触发切集，保留原点击、滚动位置和网格重绘", async t => {
  const { play, values, tick } = await player(t);
  let clicks = 0;
  one("li").addEventListener("click", () => clicks++);
  one(".cur-list").scrollTop = 17;
  play(52,"pause");
  assert.equal(all("li .bc-sp-track").length,3);
  checkTrack(one("li"));
  assert.equal(one(".bc-sp-track").style.getPropertyValue("--played"),"52%");
  click("check");
  assert.equal(clicks,0);
  assert.equal(one(".bc-sp-mark").getAttribute("aria-pressed"),"true");
  click("mark");
  assert.equal(values.records["v:BV1/10"].watched,false);
  all(".bc-sp-check")[1].click();
  assert.equal(values.records["v:BV1/11"].watched,true);
  one(".part").click();
  assert.equal(clicks,1);
  assert.equal(one(".cur-list").scrollTop,17);
  one(".cur-list").innerHTML = '<ul class="module-box"><li>1</li><li>2</li><li>3</li></ul>';
  tick(1200);
  assert.equal(all(".bc-sp-check").length,3);
  checkTrack(one(".module-box li"));
  assert.equal(all(".bc-sp-check")[1].getAttribute("aria-pressed"),"true");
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

test("同集书签排序、去重、编辑备注、跳转和单条删除，自动保存与切 P 保留书签", async t => {
  const { play, values, media, tick, ugc, manifest } = await player(t);
  const marks = () => values.records["v:BV1/10"].bookmarks;
  for (const seconds of [50, 12, 12.8, 0]) {
    play(seconds);
    click("add");
  }
  assert.deepEqual(marks().map(b => b.time),[0,12,50]);
  all(".bc-sp-edit")[1].click();
  one(".bc-sp-note").value = " 宝箱1 ";
  play(66,"pause");
  click("save");
  await flush();
  assert.equal(marks()[1].note,"宝箱1");
  assert.match(all(".bc-sp-jump")[1].textContent,/00:12.*宝箱1/);
  all(".bc-sp-jump")[1].click();
  assert.equal(media.currentTime,12);
  click("delete");
  assert.deepEqual(marks().map(b => b.time),[12,50]);
  ugc.cid = manifest.cid = 11;
  tick();
  assert.equal(all(".bc-sp-jump").length,0);
  ugc.cid = manifest.cid = 10;
  tick();
  tick(1200);
  assert.equal(media.currentTime,66);
  assert.equal(all(".bc-sp-jump").length,2);
  assert.equal(marks()[0].note,"宝箱1");
});

test("满 30 条后保留原书签，折叠时移除胶囊且播放刷新不展开", async t => {
  const { play, values } = await player(t);
  for (let i=0;i<=30;i++) { play(i*3); click("add"); }
  assert.equal(values.records["v:BV1/10"].bookmarks.length,30);
  click("fold");
  play(95,"pause");
  assert.equal(all(".bc-sp-jump").length,0);
  click("fold");
  assert.equal(all(".bc-sp-jump").length,30);
});

test("单层合集切集后，悬停仅消除非播放行的粉底", async t => {
  const { tick } = await player(t, { allEpisodes:[{cid:10},{cid:11}] });
  one(".ugc_right--area").innerHTML = `<div class="app_sections--area">
    <div class="video-section-content-list">
      <div class="video-episode-card" data-hover><div class="video-episode-card__info video-episode-card__info-playing"></div></div>
      <div class="video-episode-card" data-hover><div class="video-episode-card__info"></div></div>
    </div></div>`;
  tick();
  all(".video-episode-card").forEach(checkTrack);
  const rows = all(".video-episode-card__info");
  const cleared = row => stylesFor(row).some(rule => rule.background === "transparent");
  assert.deepEqual(rows.map(cleared),[false,true]);
  rows.forEach(row => row.classList.toggle("video-episode-card__info-playing"));
  assert.deepEqual(rows.map(cleared),[true,false]);
});

test("嵌套合集悬停折叠组头不冒充播放行，进度条仅贴合各分 P 和单集", async t => {
  const episodes = [{pages:[{cid:10},{cid:11}]},{pages:[{cid:20},{cid:21}]},{cid:30}];
  const { tick, values } = await player(t, {
    sectionList:[{episodes}], videoData:{View:{ugc_season:{id:7}}},
  });
  const episode = (playing=false) => `<div class="video-episode-card" data-hover>
    <div class="video-episode-card__info${playing ? " video-episode-card__info-playing" : ""}"></div>
    <span class="gamepad-cursor"></span></div>`;
  const group = active => `<div class="video-pages-card">
    <div class="video-pages-card__info p_relative" data-hover>
      <div class="video-pages-card__info-title${active ? " active" : ""}">组头</div>
      <svg class="video-pages-card__info-dropdown-btn"></svg></div>
    <div class="video-pages-card__list" ${active ? "" : 'style="display:none"'}>
      ${episode(active)}${episode()}</div></div>`;
  one(".ugc_right--area").innerHTML = `<div class="app_sections--area">
    <div class="video-section-content-list">${group(true)}${group(false)}${episode()}</div></div>`;
  tick();
  assert.equal(all(".bc-sp-track").length,5);
  for (const header of all(".video-pages-card__info")) {
    assert.equal(header.querySelector(".bc-sp-track,.bc-sp-check"),null);
    assert.ok(stylesFor(header).some(rule => rule.background === "transparent" &&
      rule.getPropertyPriority("background") === "important"));
  }
  const playing = one(".video-episode-card__info-playing");
  assert.ok(!stylesFor(playing).some(rule => rule.background === "transparent"));
  all(".video-episode-card").forEach(checkTrack);
  all(".bc-sp-check")[4].click();
  assert.equal(values.records["s:7/30"].watched,true);
});

test("合集分组和嵌套分 P 对应真实 cid，旧书签含零秒自动迁移，关闭续播仍能跳转", async t => {
  const allEpisodes = [{cid:10,bvid:"BV1"},{cid:20,bvid:"BV2"},{cid:21,bvid:"BV2"}];
  const sectionList = [{episodes:[allEpisodes[0]]},{episodes:[{pages:allEpisodes.slice(1)}]}];
  const { tick, ugc, manifest, media, config, play, values } = await player(t,
    { allEpisodes,sectionList,videoData:{ View:{ ugc_season:{id:7} } } },
    { restore:false, records:{ "s:7/10":{series:"s:7",bookmark:0}, "s:7/20":{series:"s:7",bookmark:15,seconds:48} } });
  const host = one(".ugc_right--area");
  host.innerHTML = '<div class="app_sections--area"><div class="app_sections--title"></div><div class="video-section-tabs"><div class="video-section-tab"></div><div class="video-section-tab active"></div></div><div class="video-section-content-list"><div class="video-pages-card__list"><div class="video-episode-card"></div><div class="video-episode-card"></div></div></div></div>';
  const original = host.innerHTML;
  tick();
  await flush();
  assert.equal(values.records["s:7/10"].bookmarks[0].time,0);
  const migrated = values.records["s:7/20"];
  assert.equal("bookmark" in migrated,false);
  assert.deepEqual(migrated.bookmarks,[{time:15,note:"",updatedAt:1000}]);
  assert.equal(all(".video-episode-card .bc-sp-check").length,2);
  all(".bc-sp-check")[1].click();
  assert.equal(values.records["s:7/21"].watched,true);
  ugc.bvid = "BV2";
  ugc.cid = manifest.cid = 20;
  tick();
  tick(1200);
  assert.equal(media.currentTime,0);
  click("jump");
  assert.equal(media.currentTime,15);
  play(50);
  await config.set("records",{});
  ugc.cid = manifest.cid = 10;
  ugc.bvid = "BV1";
  tick();
  assert.deepEqual(values.records,{});
  await config.set("enabled",false);
  assert.equal(host.innerHTML,original);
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
