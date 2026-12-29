const { test } = require("node:test");
const assert = require("node:assert/strict");
const { manager, patchConfig } = require("./helpers.cjs");
const { page, id, flush } = require("./extension-page.cjs");
const pic = "https://i1.hdslb.com/bfs/archive/abcdef123.jpg";

test("播放页预览封面时 Esc 关闭弹窗，即使播放器接管原生对话框快捷键", async t => {
  const { right, items, Event, document } = await page(t,
    '<div class="app_video--detail"><h1 class="video-title">标题</h1></div>', "player.html");
  const ugc = { videoData: { View: { pic } } };
  window.app = { __vue_app__: { _context: { provides: { [Symbol()]: { _s: new Map([["useUgcStore", ugc]]) } } } } };
  right("h1");
  items()[0].click();
  const escape = composing => document.defaultView.dispatchEvent(Object.assign(
    new Event("keydown", { cancelable: true }), { key: "Escape", isComposing: composing }));
  escape(true);
  assert.ok(document.querySelector("dialog img"));
  escape(false);
  assert.ok(!document.querySelector("dialog"));
  assert.ok(escape(false), "关闭后不再接管 Esc");
});

test("视频卡片从占位图后取原图，预览前不加载，切换开关、暂停和离页不留菜单样式", async t => {
  const { right, items, copied, navigation } = await page(t, '<div class="bili-video-card"><img class="avatar">' +
    '<div class="bili-video-card__cover"><img src="data:,"></div><img class="bili-video-card__cover" src="' +
    pic.slice(6) + '@336w_189h_1c.webp?from=private#ignored"></div>');
  const clean = document.body.outerHTML;
  assert.ok(right(".avatar"));
  assert.deepEqual(items().map(b => b.textContent), ["查看封面大图", "复制封面链接"]);
  assert.equal(document.querySelector("dialog"), null);
  items()[1].click();
  assert.deepEqual(copied, [pic]);
  assert.ok(right(".bili-video-card"));
  items()[0].click();
  const image = document.querySelector("dialog img");
  assert.equal(image.src, pic);
  assert.equal(image.referrerPolicy, "no-referrer");
  assert.equal(image.crossOrigin, "anonymous");
  patchConfig(id, { "video-cover": false });
  assert.equal(document.body.outerHTML, clean);
  assert.equal(document.head.childElementCount, 0);
  assert.ok(!right(".avatar"));
  patchConfig(id, { "video-cover": true });
  assert.ok(right(".avatar"));
  manager.setPluginEnabled(id, false);
  assert.equal(document.body.outerHTML, clean);
  assert.ok(!right(".avatar"));
  manager.setPluginEnabled(id, true);
  assert.ok(right(".avatar"));
  items()[0].click();
  navigation.abort();
  assert.equal(document.body.outerHTML, clean);
  assert.ok(!right(".avatar"));
});

test("页面全局 document 已移除时，停用仍释放原页面的菜单、样式、预览和右键监听", async t => {
  const { right, items, loader } = await page(t, '<div class="bili-video-card"><img class="bili-video-card__cover" src="' + pic + '"></div>');
  const doc = document;
  assert.ok(right("img"));
  items()[0].click();
  assert.ok(doc.querySelector("dialog"));
  assert.ok(right(".bili-video-card"));
  delete global.document;
  loader.dispose();
  assert.equal(doc.querySelector(".bl-context-menu, dialog, style"), null);
  assert.ok(!right(".bili-video-card"));
});

test("换片时不复制旧封面，播放器原生菜单、输入和站外地址不受影响", async t => {
  const { right, items, copied, loader } = await page(t, '<div class="app_video--detail"><h1 class="video-title">标题</h1></div>' +
    '<div class="bpx-player-container"></div><div class="bili-video-card"><input><span></span></div>', "player.html");
  const view = { bvid: "BV1", pic };
  const ugc = { videoData: { View: view }, bvid: "BV1" };
  window.app = { __vue_app__: { _context: { provides: { [Symbol()]: { _s: new Map([["useUgcStore", ugc]]) } } } } };
  assert.ok(!right(".bpx-player-container"));
  assert.ok(right("h1"));
  ugc.bvid = "BV2";
  items()[1].click();
  assert.deepEqual(copied, []);
  assert.ok(!right("h1"));
  view.bvid = "BV2";
  view.pic = pic.replace("https:", "http:") + "?private";
  assert.ok(right("h1"));
  items()[1].click();
  assert.deepEqual(copied, [pic]);
  const info = { cover: pic };
  document.querySelector(".bili-video-card").__vueParentComponent = { props: { info } };
  assert.ok(!right("input"));
  for (const url of ["javascript:alert(1)", "data:,", "data:text/html,<svg/onload=alert(1)>",
    pic.replace("i1", "i1.hdslb.com@evil"), pic.replace("i1", "i1.hdslb.com.evil"),
    pic.replace("https:", "file:"), pic.replace(".com", ".com.invalid"),
    pic.replace("i1", "account:pass@i1"), pic.replace(".com", ".com:8080"), pic.replace("archive", "face"), pic + ".html"]) {
    info.cover = url;
    assert.ok(!right("span"), url);
  }
  info.cover = pic;
  assert.ok(right("span"));
  loader.dispose();
  assert.equal(items().length, 0);
  assert.ok(!right("span"));
});

test("剪贴板被拒时可手动复制，关闭后的异步失败不再唤起预览", async t => {
  const { right, items, clipboard } = await page(t, '<div class="app_video--rec-card"></div>');
  document.querySelector(".app_video--rec-card").__vueParentComponent = { props: { item: { pic } } };
  clipboard.writeText = async () => { throw Error("denied"); };
  right(".app_video--rec-card");
  items()[1].click();
  await flush();
  assert.equal(document.querySelector("dialog input").value, pic);
  document.querySelector("dialog button").click();
  right(".app_video--rec-card");
  items()[1].click();
  patchConfig(id, { "video-cover": false });
  await flush();
  assert.equal(document.querySelector("dialog"), null);
});
