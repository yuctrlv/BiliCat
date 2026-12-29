const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { BiliLoader, loadPluginsIfEnabled, manager, startPreloads } = require("./helpers.cjs");

const id = "bilicat-clean-feed";
async function setup(t) {
  fs.cpSync(path.resolve(__dirname, "../plugins", id), path.join(BiliLoader.path.plugins, id), { recursive: true });
  loadPluginsIfEnabled();
  assert.ok(BiliLoader.pluginOrder.includes(id));
  const { jobs, worlds, ipc } = await startPreloads(t, { pageName: "index.html" });
  await jobs.get(id);
  const world = worlds.get(0);
  // Linkedom 的 childList 会额外传递属性变动，模拟影子树未订阅属性时的浏览器行为。
  world.MutationObserver = class extends world.MutationObserver {
    observe(target, options) {
      super.observe(target, !target.host || options.attributes || options.attributeFilter ? options : { ...options, attributeFilter: [] });
    }
  };
  const frames = new Map();
  let next = 0;
  world.requestAnimationFrame = fn => { frames.set(++next, fn); return next; };
  world.cancelAnimationFrame = key => frames.delete(key);
  const values = { ...require("../plugins/bilicat-clean-feed/defaults.json") };
  return {
    document: world.document,
    set(key, value) {
      values[key] = value;
      ipc.emit("BiliLoader.configChanged", {}, id, { ...values }, [key]);
    },
    async flush() {
      await new Promise(resolve => setImmediate(resolve));
      assert.ok(frames.size <= 1);
      for (const [key, fn] of frames) { frames.delete(key); fn(); }
    },
    stop() { ipc.emit("BiliLoader.pluginsStopped", {}, [id]); },
  };
}

function hidden(node) {
  return [...node.getRootNode().querySelectorAll("style")].some(style =>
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
  assert.equal(document.querySelector("style"), null);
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

test("商品蓝链和购物卡仅隐藏主楼置顶，保留普通说明、搜索蓝链、非置顶与带货回复", async t => {
  const { document, flush, set, stop } = await setup(t);
  const host = document.createElement("bili-comments");
  document.body.append(host);
  const list = host.attachShadow({ mode: "open" });
  function add(extra, pinned = true) {
    const node = document.createElement("bili-comment-thread-renderer");
    node.data = { reply_control: { is_up_top: pinned },
      content: { message: "小黄车 充电专属", jump_url: { link: { extra } } } };
    const shadow = node.attachShadow({ mode: "open" });
    shadow.innerHTML = '<bili-comment-renderer id="comment"></bili-comment-renderer><bili-comment-replies-renderer></bili-comment-replies-renderer>';
    const body = shadow.firstElementChild.attachShadow({ mode: "open" });
    body.innerHTML = '<div id="content"><bili-rich-text></bili-rich-text></div>';
    list.append(node);
    return node;
  }
  const plain = add();
  plain.shadowRoot.lastElementChild.innerHTML = '<a data-type="goods"></a>';
  const product = add({ goods_item_id: "123" });
  const card = add();
  const cards = [plain, product, card, add({ goods_prefetched_cache: {} }), add({ is_word_search: true }), add({ goods_item_id: "123" }, false)];
  const rich = card.shadowRoot.firstElementChild.shadowRoot.querySelector("bili-rich-text").attachShadow({ mode: "open" });
  await flush();
  assert.deepEqual(cards.map(hidden), [false, true, false, true, false, false]);
  rich.innerHTML = '<a data-type="goods">商品</a>';
  await flush();
  assert.ok(hidden(card));
  set("hide-pinned-goods", false);
  assert.ok(!cards.some(hidden));
  set("hide-pinned-goods", true);
  assert.ok(hidden(product));
  manager.setPluginEnabled(id, false);
  assert.equal(list.querySelector("style"), null);
  manager.setPluginEnabled(id, true);
  assert.ok(hidden(card));
  stop();
  assert.ok(!cards.some(hidden));
  assert.equal(list.querySelector("[data-bc-clean-feed]"), null);
});

test("追加商品卡和复用评论节点后更新净化，停用撤销未执行的帧", async t => {
  const { document, flush, stop } = await setup(t);
  const host = document.createElement("bili-comments");
  document.body.append(host);
  const list = host.attachShadow({ mode: "open" });
  const thread = document.createElement("bili-comment-thread-renderer");
  thread.data = { reply_control: { is_admin_top: true }, content: {} };
  const root = thread.attachShadow({ mode: "open" });
  root.innerHTML = '<bili-comment-renderer id="comment"></bili-comment-renderer>';
  const body = root.firstElementChild.attachShadow({ mode: "open" });
  body.innerHTML = '<div id="content"></div>';
  list.append(thread);
  await flush();
  const card = document.createElement("bili-comment-goods-card");
  body.firstElementChild.append(card);
  await flush();
  assert.ok(hidden(thread));
  card.remove();
  await flush();
  assert.ok(!hidden(thread));
  body.firstElementChild.append(card);
  await new Promise(resolve => setImmediate(resolve));
  stop();
  await flush();
  assert.ok(!hidden(thread));
  assert.equal(list.querySelector("style"), null);
});

test("同一帧把置顶商品移到新评论区时新影子树也生效，离页移除净化痕迹", async t => {
  const { document, flush } = await setup(t);
  const [first, second] = Array.from({ length: 2 }, () => {
    const host = document.createElement("bili-comments");
    document.body.append(host);
    return host.attachShadow({ mode: "open" });
  });
  const thread = document.createElement("bili-comment-thread-renderer");
  thread.data = { reply_control: { is_up_top: true }, content: { jump_url: { a: { extra: { goods_item_id: "42" } } } } };
  first.append(thread);
  await flush();
  assert.ok(hidden(thread));
  second.append(thread);
  first.host.remove();
  await flush();
  assert.equal(first.querySelector("style"), null);
  assert.ok(hidden(thread));
  second.host.remove();
  await flush();
  assert.ok(!thread.hasAttribute("data-bc-clean-feed"));
  assert.equal(second.querySelector("style"), null);
});

test("虚拟列表原位复用商品链接切为搜索蓝链后恢复普通置顶", async t => {
  const { document, flush } = await setup(t);
  const thread = document.createElement("bili-comment-thread-renderer");
  thread.data = { reply_control: { is_admin_top: true }, content: {} };
  const root = thread.attachShadow({ mode: "open" });
  root.innerHTML = '<bili-comment-renderer id="comment"></bili-comment-renderer>';
  const body = root.firstElementChild.attachShadow({ mode: "open" });
  body.innerHTML = '<div id="content"><a data-type="goods"></a></div>';
  document.body.append(thread);
  await flush();
  await flush();
  assert.ok(hidden(thread));
  const link = body.querySelector("a");
  link.setAttribute("data-type", "search");
  await flush();
  assert.ok(!hidden(thread));
  link.setAttribute("type", "goods");
  await flush();
  assert.ok(hidden(thread));
});
