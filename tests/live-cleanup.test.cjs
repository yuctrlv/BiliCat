const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const vm = require("node:vm");
const { parseHTML } = require("linkedom");
const { BiliLoader, manager, loadPluginsIfEnabled, patchConfig, mockMain, PluginMainLoader } = require("./helpers.cjs");

const id = "bililoader-extension";

async function room(t, route = "blanc/123", isMainFrame = false) {
  fs.cpSync(path.resolve(__dirname, "../plugins", id), path.join(BiliLoader.path.plugins, id), { recursive: true });
  loadPluginsIfEnabled();
  const app = mockMain(t);
  new PluginMainLoader().initialize();
  assert.deepEqual(BiliLoader.pluginErrors[id], undefined);
  const { document } = parseHTML("<html><head></head><body></body></html>");
  const location = new URL("https://live.bilibili.com/" + route);
  const frame = {
    get url() { return location.href; },
    set url(value) { location.href = value; },
    executeJavaScript(code) {
      vm.runInNewContext(code, { document, location });
      return Promise.resolve();
    },
  };
  const wc = new EventEmitter();
  wc.mainFrame = isMainFrame ? frame : { url: "https://live.bilibili.com/desktop/123", executeJavaScript: async () => {} };
  wc.mainFrame.framesInSubtree = [wc.mainFrame];
  app.emit("web-contents-created", {}, wc);
  if (!isMainFrame) wc.mainFrame.framesInSubtree.push(frame);
  wc.emit("did-frame-finish-load", {}, isMainFrame);
  // 模拟房间组件在页面脚本之后挂载。保留内联样式以检查停用时是否被改写。
  document.body.innerHTML = `
    <div id="player-ctnr">
      <div id="head-info-vm"><div class="header-left"></div><div class="header-center"></div></div>
      <div id="fullscreen-container" style="grid-template-rows:auto 99px">
        <div class="player-section">
          <div id="live-player"><video></video><div class="web-player-icon-roomStatus"></div><div class="web-player-icon-feedback"></div><button></button></div>
          <div id="shop-popover-vm"><div class="shop-popover"></div></div>
        </div>
        <div id="gift-control-vm" style="display:flex"></div>
      </div>
    </div>
    <div id="aside-area-vm">
      <div id="rank-list-vm"></div>
      <div class="chat-history-panel">
        <div id="chat-msg-bubble-vm"></div><div id="chat-gift-bubble-vm"></div>
        <div id="chat-history-list" style="padding-top:105px"><div id="chat-items">
          <div class="chat-item gift-item"></div><div class="chat-item danmaku-item"></div>
        </div></div>
      </div>
      <div id="chat-control-panel-vm"><input></div>
    </div>`;
  const original = document.body.outerHTML;
  // linkedom 不计算像素布局，用解析后的 CSS 规则匹配实际节点。
  function property(node, name) {
    for (const style of document.querySelectorAll("style")) {
      for (const rule of style.sheet.cssRules) {
        if (node.matches(rule.selectorText) && rule.style.getPropertyPriority(name) === "important") {
          const value = rule.style.getPropertyValue(name);
          if (value) return value;
        }
      }
    }
  }
  const css = (selector, name) => property(document.querySelector(selector), name);
  function hidden(selector) {
    for (let node = document.querySelector(selector); node; node = node.parentElement) {
      if (property(node, "display") === "none") return true;
    }
    return false;
  }
  function restored() {
    assert.equal(document.querySelector("style"), null);
    assert.equal(document.body.outerHTML, original);
  }
  return { document, css, hidden, restored, app, wc, frame };
}

test("内嵌直播间收起整行礼物，网页全屏填满，原生全屏保留单行网格", async t => {
  const { document, css, hidden } = await room(t);
  assert.ok(hidden("#gift-control-vm"));
  assert.equal(css(".player-section", "height"), "100%");
  for (const mode of ["", "player-full-win", "fullscreen-fix"]) {
    document.body.className = mode;
    assert.equal(css("#fullscreen-container", "grid-template-rows"),
      mode === "fullscreen-fix" ? undefined : "minmax(0, 1fr) 0");
  }
  document.body.className = "";
  patchConfig(id, { "hide-live-gift-bar": false });
  assert.ok(!hidden("#gift-control-vm"));
  assert.equal(css("#fullscreen-container", "grid-template-rows"), undefined);
  assert.equal(css(".player-section", "height"), undefined);
  assert.ok(hidden(".header-center"));
});

test("独立窗口可分别恢复顶部挂件和画面浮窗，保留主播、视频和播控", async t => {
  const { hidden, restored } = await room(t, "desktop/123", true);
  for (const s of [".header-left", ".web-player-icon-roomStatus", "video", "button", "#rank-list-vm", "#chat-gift-bubble-vm"]) assert.ok(!hidden(s), s);
  assert.ok(hidden(".header-center"));
  patchConfig(id, { "hide-live-header-widgets": false });
  assert.ok(!hidden(".header-center"));
  assert.ok(hidden(".shop-popover"));
  assert.ok(hidden(".web-player-icon-feedback"));
  patchConfig(id, { "hide-live-player-widgets": false });
  assert.ok(!hidden(".shop-popover"));
  assert.ok(!hidden(".web-player-icon-feedback"));
  assert.ok(hidden("#gift-control-vm"));
  patchConfig(id, { "hide-live-gift-bar": false });
  restored();
});

test("可选隐藏榜单和礼物，保留聊天和输入框，插件暂停、恢复、停止同步到 iframe", async t => {
  const { hidden, restored, css, app } = await room(t);
  patchConfig(id, { "hide-live-rank-and-gifts": true });
  for (const s of ["#rank-list-vm", "#chat-gift-bubble-vm", "#chat-msg-bubble-vm", ".gift-item"]) assert.ok(hidden(s), s);
  for (const s of [".danmaku-item", "input"]) assert.ok(!hidden(s), s);
  assert.equal(css(".chat-history-panel", "height"), "calc(100% - var(--chatCtrlHeight, 60px))");
  patchConfig(id, { "hide-live-rank-and-gifts": false });
  assert.ok(!hidden("#rank-list-vm"));
  assert.equal(css("#chat-history-list", "padding-top"), undefined);
  manager.setPluginEnabled(id, false);
  patchConfig(id, { "hide-live-rank-and-gifts": true });
  restored();
  manager.setPluginEnabled(id, true);
  assert.ok(hidden("#rank-list-vm"));
  app.emit("will-quit");
  patchConfig(id, { "hide-live-gift-bar": false });
  restored();
});

test("主窗口内嵌房间重新加载后恢复净化，重复通知不叠加，销毁后解除监听", async t => {
  const { document, wc, hidden } = await room(t);
  wc.mainFrame.url = "https://bilipc.bilibili.com/index.html#/page/home/live";
  document.head.innerHTML = "";
  wc.emit("did-frame-finish-load", {}, false);
  wc.emit("did-frame-finish-load", {}, false);
  assert.ok(hidden("#gift-control-vm"));
  assert.equal(document.querySelectorAll("style").length, 1);
  wc.emit("destroyed");
  assert.equal(wc.listenerCount("did-frame-finish-load"), 0);
});

test("同一文档离开直播间时移除样式，返回时重新应用", async t => {
  const { frame, wc, hidden, restored } = await room(t);
  frame.url = "https://live.bilibili.com/activity/index.html";
  wc.emit("did-navigate-in-page");
  restored();
  frame.url = "https://live.bilibili.com/blanc/23438368?from=home";
  wc.emit("did-navigate-in-page");
  assert.ok(hidden("#gift-control-vm"));
});

test("直播活动页不注入房间样式", async t => {
  (await room(t, "activity/index.html")).restored();
});
