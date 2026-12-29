const { test } = require("node:test");
const assert = require("node:assert/strict");
const { manager } = require("./helpers.cjs");
const { page, id } = require("./extension-page.cjs");

const setup = t => page(t, "", "index.html", "#/page/home/recommends");

function hidden(node) {
  return [...document.querySelectorAll("style")].some(style =>
    [...style.sheet.cssRules].some(rule => rule.style.display === "none" && node.matches(rule.selectorText)));
}

test("推荐流只过滤充电专属，保留同名标题、抢先看、测量卡与其他页面", async t => {
  const { document, flush, set, stop } = await setup(t);
  const card = text => `<div class="app_home--video-item hide"><div class="bili-video-card">
    <h3>充电专属</h3><div class="bili-video-card__icon-charge">${text}</div></div></div>`;
  const paid = card(" 充电专属 ");
  document.body.innerHTML = `<div class="home_recommends">
    <div class="app_home--video row">${paid}${card("抢先看")}${card("")}${card("")}</div>
    <div class="app_home--video row p_absolute">${paid}</div></div>${paid}`;
  const cards = [...document.querySelectorAll(".app_home--video-item")];
  cards[3].firstElementChild.__vueParentComponent = { props: { info: { elec_arc_type: 1 } } };
  const original = document.body.innerHTML;
  await flush();
  assert.deepEqual(cards.map(hidden), [true, false, false, true, false, false]);
  set("hide-charge", false);
  assert.equal(document.body.innerHTML, original);
  set("hide-charge", true);
  cards[0].querySelector(".bili-video-card__icon-charge").textContent = "抢先看";
  await flush();
  assert.equal(hidden(cards[0]), false);
  stop();
  assert.equal(document.querySelectorAll("style").length, 0);
});

test("直播默认显示，开启后仅过滤推荐直播，关闭和停用恢复", async t => {
  const { document, flush, set } = await setup(t);
  const live = '<div class="app_home--video-item"><div class="bili-live-card"></div></div>';
  document.body.innerHTML = `<div class="home_recommends"><div class="app_home--video row">
    ${live}<div class="app_home--video-item"><div class="bili-video-card">直播回放</div></div>
    </div></div>${live}`;
  const cards = [...document.querySelectorAll(".app_home--video-item")];
  const initial = document.body.innerHTML;
  await flush();
  assert.ok(!cards.some(hidden));
  set("hide-live", true);
  assert.deepEqual(cards.map(hidden), [true, false, false]);
  set("hide-live", false);
  assert.equal(document.body.innerHTML, initial);
  set("hide-live", true);
  manager.setPluginEnabled(id, false);
  assert.equal(document.body.innerHTML, initial);
  manager.setPluginEnabled(id, true);
  assert.ok(hidden(cards[0]));
});

function cardsFor(times) {
  document.body.innerHTML = `<div class="home_recommends"><div class="app_home--video row">${times.map(time =>
    `<div class="app_home--video-item"><div class="bili-video-card"><a href="//www.bilibili.com/video/BV17x411w7KC">
      <div class="bili-video-card__image"><span class="bili-video-card__stats__duration">${time}</span></div>
    </a></div></div>`).join("")}</div></div>`;
  return [...document.querySelectorAll(".app_home--video-item")];
}

test("只过滤严格短于阈值的投稿，保留等长、小时、未知时长、直播和广告，原位换卡重新判断", async t => {
  const { set, flush, stop } = await setup(t);
  const cards = cardsFor(["00:29", "00:59", "01:00", "00:00:59", "01:02:03", "00:60", "00:60:01", "", "预告 00:13", "00:10", "00:08", "00:09"]);
  for (const [i, info] of [[9, { goto: "live" }], [10, { isAd: true }], [11, { cardType: "bangumi" }]]) {
    cards[i].firstElementChild.__vueParentComponent = { props: { info } };
  }
  const original = document.body.innerHTML;
  await flush();
  assert.ok(!cards.some(hidden));
  set("filter-short", true);
  assert.deepEqual(cards.filter(hidden).map(node => cards.indexOf(node)), [0, 1, 3]);
  set("minimum-duration", 30);
  assert.deepEqual(cards.filter(hidden).map(node => cards.indexOf(node)), [0]);
  set("filter-short", false);
  assert.equal(document.body.innerHTML, original);
  set("filter-short", true);
  cards[0].querySelector("span").textContent = "00:30";
  await flush();
  assert.ok(!cards.some(hidden));
  set("minimum-duration", 300);
  assert.deepEqual(cards.filter(hidden).map(node => cards.indexOf(node)), [0, 1, 2, 3]);
  stop();
  assert.equal(document.querySelectorAll("[data-bc-feed], style").length, 0);
});

test("生产版隐藏卡片后回收为骨架仍保持过滤，组件换成等长投稿后恢复", async t => {
  const { set, flush } = await setup(t);
  const [short, ad, paid] = cardsFor(["00:29", "00:08", "05:01"]);
  const component = (card, fields) => ({
    el: card.firstElementChild, component: { props: { info: {
      cardType: "video", goto: "av", duration: 29, bvid: "BV17x411w7KC", ...fields,
    } } },
  });
  const video = component(short);
  window.app = { _vnode: { component: { subTree: { children: [
    video, component(ad, { cardType: "flyVideo", goto: "ad", isAd: true }),
    component(paid, { duration: 301, elec_arc_type: 1 }),
  ] } } } };
  set("minimum-duration", 300);
  set("filter-short", true);
  await flush();
  assert.ok(hidden(short));
  short.firstElementChild.innerHTML = '<div class="bili-video-card__skeleton"></div>';
  await flush();
  assert.ok(hidden(short));
  assert.ok(!hidden(ad));
  assert.ok(hidden(paid));
  video.component.props.info = { cardType: "video", goto: "av", duration: 300 };
  short.firstElementChild.append(document.createElement("div"));
  await flush();
  assert.ok(!hidden(short));
  set("hide-charge", false);
  assert.ok(!hidden(paid));
});

test("跨窗播放和清空即时更新已看标记，复用、脱离、关闭和停用后卡片无残留", async t => {
  const { store, flush, set, stop } = await setup(t);
  const key = "bilicat.watched.v1";
  store.set(key, "bad json");
  const [a, b] = cardsFor(["00:42", "04:12"]);
  const info = { bvid: "BV1xx411c7mD", cardType: "video" };
  b.firstElementChild.__vueParentComponent = { props: { info } };
  const original = document.body.innerHTML;
  await flush();
  function sync(value) {
    store.set(key, JSON.stringify(value));
    window.dispatchEvent(Object.assign(new Event("storage"), { key }));
  }
  sync(["BV17x411w7KC"]);
  assert.equal(a.getAttribute("data-bc-feed"), "watched");
  assert.ok(!b.hasAttribute("data-bc-feed"));
  // linkedom 没有鼠标和焦点状态，用属性提供这两个伪类的匹配结果。
  const opacity = () => {
    for (const style of document.querySelectorAll("style")) {
      for (const rule of style.sheet.cssRules) {
        if (!rule.style.opacity) continue;
        const selector = rule.selectorText.replaceAll(":hover", "[data-hover]")
          .replaceAll(":focus-within", "[data-focus]");
        if (a.firstElementChild.matches(selector)) return Number(rule.style.opacity);
      }
    }
    return 1;
  };
  a.setAttribute("data-focus", "");
  assert.ok(opacity() > 0 && opacity() < 1);
  a.setAttribute("data-hover", "");
  assert.equal(opacity(), 1);
  a.removeAttribute("data-hover");
  a.removeAttribute("data-focus");
  set("mark-watched", false);
  assert.equal(document.body.innerHTML, original);
  set("mark-watched", true);
  assert.equal(a.getAttribute("data-bc-feed"), "watched");
  sync([]);
  assert.equal(document.body.innerHTML, original);
  sync([info.bvid]);
  assert.equal(b.getAttribute("data-bc-feed"), "watched");
  info.bvid = "BV17x411w7KC";
  b.querySelector("a").href = "/video/" + info.bvid;
  await flush();
  assert.ok(!b.hasAttribute("data-bc-feed"));
  sync([info.bvid]);
  b.remove();
  await flush();
  assert.ok(!b.hasAttribute("data-bc-feed"));
  stop();
  sync(["BV17x411w7KC"]);
  assert.equal(document.querySelectorAll("[data-bc-feed], style").length, 0);
});

test("首页连续变动只处理变更的卡片，离页撤销未运行的帧并移除所有标记", async t => {
  const { set, flush, navigation } = await setup(t);
  set("filter-short", true);
  const [first, second] = cardsFor(["00:30", "01:00"]);
  await flush();
  const reads = t.mock.method(first, "querySelector");
  for (let i = 0; i < 50; i++) second.querySelector("span").textContent = "00:" + String(i).padStart(2, "0");
  await flush();
  assert.equal(reads.mock.callCount(), 0);
  assert.ok(hidden(second));
  second.querySelector("span").textContent = "02:00";
  await new Promise(resolve => setImmediate(resolve));
  navigation.abort();
  await flush();
  assert.equal(document.querySelectorAll("[data-bc-feed], style").length, 0);
});
