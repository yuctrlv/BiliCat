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
          <div id="live-player"><video></video><div class="announcement-wrapper clearfix no-select"><div class="gift-prefix"></div></div><div class="web-player-icon-roomStatus"></div><div class="web-player-icon-feedback"></div><button></button></div>
          <div id="shop-popover-vm"><div class="shop-popover"></div></div>
        </div>
        <div id="gift-control-vm" style="display:flex"></div>
      </div>
    </div>
    <div id="aside-area-vm">
      <div id="rank-list-vm"></div><div id="gift-screen-animation-vm"><div id="gift-animation-cntr"></div></div>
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
      // linkedom 不识别 @container，以同样的分组结构模拟宽屏。
      const copy = style.cloneNode(true);
      copy.textContent = style.textContent.replaceAll("@container", "@media");
      for (const rule of copy.sheet.cssRules) {
        if (!rule.selectorText) continue;
        if (rule.style.getPropertyPriority(name) === "important" && node.matches(rule.selectorText)) {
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
    assert.equal(document.querySelectorAll("style").length, 0);
    assert.equal(document.body.outerHTML, original);
  }
  return { document, css, hidden, restored, app, wc, frame };
}

test("独立直播窗标题栏中间可拖动，两侧控件可点击", async t => {
  const { document, css } = await room(t, "desktop/123", true);
  document.body.innerHTML = '<div class="app-live-header"><div class="app-live-header-left"></div><div class="app-live-header-right"></div></div><div class="pc-live-main"><iframe></iframe></div>';
  assert.equal(css(".app-live-header", "-webkit-app-region"), "drag");
  for (const side of ["left", "right"]) assert.equal(css(".app-live-header-" + side, "-webkit-app-region"), "no-drag");
});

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
  patchConfig(id, { "hide-live-gift-bar": false, "hide-live-announcements": false });
  restored();
});

for (const route of ["desktop/123", "blanc/123", "123"]) {
  test(`直播 ${route} 横幅独立切换，普通弹幕、主播画面和本房特效不受影响`, async t => {
    const { hidden, restored, wc, app } = await room(t, route, route.startsWith("desktop"));
    if (route === "123") {
      wc.mainFrame.url = "https://bilipc.bilibili.com/index.html#/page/home/live";
      wc.emit("did-frame-finish-load", {}, false);
    }
    for (const enabled of [true, false, true]) {
      assert.equal(hidden(".gift-prefix"), enabled);
      for (const selector of ["video", ".danmaku-item", "#gift-animation-cntr", ".gift-item", "input"]) {
        assert.ok(!hidden(selector), selector);
      }
      patchConfig(id, { "hide-live-announcements": !enabled });
    }
    patchConfig(id, { "hide-live-announcements": true });
    manager.setPluginEnabled(id, false);
    restored();
    manager.setPluginEnabled(id, true);
    assert.ok(hidden(".announcement-wrapper"));
    app.emit("will-quit");
    restored();
  });
}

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

test("嵌套 desktop 帧不抢窗口拖动，销毁中的另一个窗口不阻断样式回收", async t => {
  const { document, css, wc, app, restored } = await room(t, "desktop/123");
  const header = document.createElement("div");
  header.className = "app-live-header";
  document.body.append(header);
  assert.equal(css(".app-live-header", "-webkit-app-region"), undefined);
  header.remove();
  const exiting = new EventEmitter();
  Object.defineProperty(exiting, "mainFrame", { get() { throw Error("frame detached"); } });
  app.emit("web-contents-created", {}, exiting);
  assert.doesNotThrow(() => exiting.emit("did-navigate-in-page"));
  app.emit("will-quit");
  assert.equal(wc.listenerCount("did-frame-finish-load"), 0);
  assert.equal(exiting.listenerCount("did-frame-finish-load"), 0);
  restored();
});
for (const mode of ["normal", "player-full-win over-hidden hide-aside-area", "fullscreen-fix"]) {
  test(`直播 ${mode} 点击 PC 侧栏按钮不切换全屏，聊天栏和播放器同步收放`, async t => {
    const { document, hidden, css, wc, app } = await room(t);
    document.documentElement.className = "pc-app";
    document.body.className = mode;
    const container = document.querySelector("#fullscreen-container");
    const aside = document.querySelector("#aside-area-vm");
    aside.className = "aside-area";
    if (mode === "fullscreen-fix") document.fullscreenElement = container;
    const button = document.createElement("div");
    button.id = "toogle-right-btn";
    document.querySelector(".player-section").append(button);
    wc.emit("did-frame-finish-load");
    document.defaultView.getComputedStyle = () => ({
      display: css("#aside-area-vm", "display") || (mode === "normal" ? "flex" : "none"),
    });
    let switches = 0;
    document.defaultView.addEventListener("click", () => switches++, true);
    const open = mode === "normal";
    for (const show of [!open, open, !open]) {
      button.click();
      assert.equal(switches, 0);
      assert.equal(document.body.className, mode);
      assert.equal(hidden("#toogle-right-btn"), false);
      assert.equal(css("#aside-area-vm", "display"), show ? "flex" : "none");
      if (mode === "normal") {
        for (const node of ["#player-ctnr", "#head-info-vm"]) assert.equal(css(node, "width"), show ? undefined : "100%");
      }
      if (show && document.fullscreenElement) assert.ok(container.contains(aside));
      assert.equal(css("#fullscreen-container", document.fullscreenElement ? "padding-right" : "right"), show ? "300px" : "0");
      assert.ok(hidden("#gift-control-vm"));
      assert.equal(css(".player-section", "height"), "100%");
    }
    app.emit("will-quit");
    assert.equal(aside.parentElement, document.body);
    button.click();
    assert.equal(switches, 1);
  });
}

async function playerRoom(t, main = false) {
  const state = await room(t, main ? "123" : "blanc/123", main);
  const { document, wc } = state;
  const aside = document.querySelector("#aside-area-vm");
  document.defaultView.getComputedStyle = node => ({ display: node.style.display || "block" });
  document.querySelector("#live-player").insertAdjacentHTML("beforeend", `
    <div id="web-player-controller-wrap-el" class="web-player-controller-wrap">
      <div class="live-web-player-controller"><div class="control-area">
        <div class="left-area"></div><div class="right-area"><div class="ext-nodes"></div></div>
      </div></div>
    </div>`);
  document.querySelector("#chat-control-panel-vm").innerHTML = `
    <div class="chat-input-area"><textarea class="chat-input" maxlength="30" placeholder="聊两句"></textarea></div>
    <div class="send-btn-wrapper" style="display:none"></div>`;
  Object.assign(document.defaultView, { innerWidth: 1280, innerHeight: 720 });
  aside.querySelector("#chat-control-panel-vm").getBoundingClientRect = () =>
    ({ width: 300, height: 60, top: 660, bottom: 720, left: 980, right: 1280 });
  const native = aside.querySelector("textarea");
  const send = aside.querySelector(".send-btn-wrapper");
  const box = () => document.querySelector(".right-area #bilicat-live-danmaku input");
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const fire = (node, type, props = {}) => node.dispatchEvent(Object.assign(
    new document.defaultView.Event(type, { bubbles: true, cancelable: true }), props));
  await tick();
  return { ...state, aside, native, send, box, tick, fire };
}

test("左右播控宽度不同仍按画面居中，空间不足时给清晰度按钮留边", async t => {
  const { aside, box, tick, document } = await playerRoom(t);
  const win = document.defaultView;
  const resize = win.ResizeObserver;
  t.after(() => { win.ResizeObserver = resize; });
  const observers = new Map();
  win.ResizeObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(target) { observers.set(target, this.cb); }
    disconnect() { for (const [n, cb] of observers) if (cb === this.cb) observers.delete(n); }
  };
  patchConfig(id, { "live-player-danmaku-input": false });
  aside.setAttribute("style", "display:none");
  patchConfig(id, { "live-player-danmaku-input": true });
  await tick();
  const capsule = box().parentElement;
  const slot = capsule.parentElement;
  const bar = document.querySelector(".control-area");
  bar.getBoundingClientRect = () => ({ left: 0, width: 1120 });
  slot.getBoundingClientRect = () => ({ left: 170, width: 654 });
  capsule.getBoundingClientRect = () => ({ width: 380 });
  const measure = () => observers.get(capsule)([{ target: capsule, contentRect: { width: 380 } }]);
  measure();
  assert.equal(capsule.style.transform, "translateX(63px)");
  slot.getBoundingClientRect = () => ({ left: 170, width: 420 });
  measure();
  assert.equal(capsule.style.transform, "translateX(12px)");
});

test("游客收起聊天栏可编辑本地草稿，禁用发送，登录后不带入旧草稿", async t => {
  const { aside, native, send, box, tick, fire, document } = await playerRoom(t);
  const hint = document.createElement("div");
  hint.className = "visitor-hint";
  native.replaceWith(hint);
  aside.setAttribute("style", "display:none");
  await tick();
  const draft = box();
  assert.ok(draft);
  assert.ok(document.querySelector("#bilicat-live-danmaku button").disabled);
  send.addEventListener("click", () => assert.fail("游客不能发送"));
  draft.value = "本地草稿";
  fire(draft, "keydown", { key: "Enter" });
  assert.equal(draft.value, "本地草稿");
  fire(draft, "keydown", { key: "Escape" });
  assert.equal(draft.value, "");
  draft.value = "仍未发送";
  hint.replaceWith(native);
  await tick();
  assert.equal(box().value, "");
  assert.ok(!document.querySelector("#bilicat-live-danmaku button").disabled);
});

test("同页换直播间不带走旧草稿，原生输入区整块卸载后不残留播控框", async t => {
  const { aside, box, frame, wc, tick, document } = await playerRoom(t);
  aside.setAttribute("style", "display:none");
  await tick();
  box().value = "只属于旧房间";
  frame.url += "?tab=1";
  wc.emit("did-navigate-in-page");
  assert.equal(box().value, "只属于旧房间");
  frame.url = "https://live.bilibili.com/blanc/555";
  wc.emit("did-navigate-in-page");
  assert.equal(box().value, "");
  document.querySelector("#chat-control-panel-vm").remove();
  await tick();
  assert.ok(!box());
});

test("启用播控框后聊天输入控件本身隐藏时仍可见，停用后迟到的尺寸回调不复活它", async t => {
  const { document, native, box, wc, tick } = await playerRoom(t);
  const win = document.defaultView;
  const callbacks = [];
  const resize = win.ResizeObserver;
  t.after(() => { win.ResizeObserver = resize; });
  win.ResizeObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(target) { callbacks.push(() => this.cb([{ target, contentRect: { width: 240 } }])); }
    disconnect() {}
  };
  patchConfig(id, { "live-player-danmaku-input": false });
  native.setAttribute("style", "display:none");
  patchConfig(id, { "live-player-danmaku-input": true });
  wc.emit("did-frame-finish-load");
  await tick();
  assert.ok(box());
  patchConfig(id, { "live-player-danmaku-input": false });
  assert.ok(callbacks.length);
  callbacks.slice().forEach(fn => fn());
  await tick();
  assert.ok(!box());
});

test("聊天栏可见时不重复显示，收起、全屏和恢复时跟随原生输入框", async t => {
  const { document, aside, native, box, tick, wc, hidden } = await playerRoom(t, true);
  assert.ok(!box());
  aside.setAttribute("style", "display:none");
  await tick();
  assert.equal(box()?.placeholder, "聊两句");
  assert.equal(box().getAttribute("maxlength"), "30");
  native.setAttribute("maxlength", "40");
  wc.emit("did-frame-finish-load");
  await tick();
  assert.equal(box().getAttribute("maxlength"), "40");
  assert.equal(document.querySelectorAll("#bilicat-live-danmaku").length, 1);
  aside.setAttribute("style", "display:flex");
  await tick();
  assert.ok(!box());
  document.fullscreenElement = document.querySelector("#fullscreen-container");
  document.fullscreenElement.insertAdjacentHTML("beforeend",
    '<div class="fullscreen-danmaku-container"><div class="fullscreen-danmaku"><input class="chat-input"><button>发送</button></div></div>');
  const nativeHidden = () => hidden(".fullscreen-danmaku button");
  document.dispatchEvent(new document.defaultView.Event("fullscreenchange"));
  assert.ok(box());
  assert.ok(nativeHidden());
  assert.ok(!hidden("#bilicat-live-danmaku input"));
  assert.ok(!hidden(".left-area"));
  patchConfig(id, { "live-player-danmaku-input": false });
  assert.ok(!nativeHidden());
  patchConfig(id, { "live-player-danmaku-input": true });
  assert.ok(nativeHidden());
  manager.setPluginEnabled(id, false);
  assert.ok(!nativeHidden());
  manager.setPluginEnabled(id, true);
  assert.ok(nativeHidden());
  document.fullscreenElement.append(aside);
  await tick();
  assert.ok(!box());
  assert.ok(nativeHidden(), "聊天栏可输入时不再重复显示原生全屏蓝框");
  patchConfig(id, { "live-player-danmaku-input": false });
  assert.ok(!nativeHidden());
});

test("跨源房间输入法选词不发送，回车同步原生 Vue 输入并点击一次，键鼠事件不触发播放器", async t => {
  const { document, aside, native, send, box, tick, fire } = await playerRoom(t);
  aside.setAttribute("style", "display:none");
  await tick();
  const input = box();
  assert.ok(input);
  let model;
  const messages = [];
  native.addEventListener("input", () => { model = native.value; });
  send.addEventListener("click", () => { messages.push(model); native.value = ""; });
  let leaked = 0;
  for (const type of ["keydown", "keyup", "click", "dblclick", "mousedown"]) {
    document.querySelector("#live-player").addEventListener(type, () => leaked++);
    fire(input, type, { key: "d" });
  }
  input.value = "弹幕";
  const enter = props => fire(input, "keydown", { key: "Enter", ...props });
  enter({ isComposing: true });
  fire(input, "compositionstart");
  enter();
  fire(input, "compositionend");
  enter({ keyCode: 229 });
  assert.deepEqual(messages, []);
  enter();
  await tick();
  assert.deepEqual(messages, ["弹幕"]);
  assert.equal(input.value, "");
  assert.equal(leaked, 0);
  let blurred = false;
  input.blur = () => { blurred = true; };
  input.value = "未提交的草稿";
  fire(input, "keydown", { key: "Escape" });
  assert.ok(blurred);
  assert.equal(input.value, "");
  assert.equal(messages.length, 1);
});

test("原生拒发保留草稿，关开开关和停用插件移除播控框、监听与样式", async t => {
  const { document, aside, box, send, tick, fire, app } = await playerRoom(t);
  aside.setAttribute("style", "display:none");
  await tick();
  let clicks = 0;
  send.addEventListener("click", () => clicks++);
  const input = box();
  assert.ok(input);
  input.value = "保留";
  document.querySelector("#bilicat-live-danmaku button").click();
  await tick();
  assert.equal(clicks, 1);
  assert.equal(input.value, "保留");
  const snapshot = document.body.cloneNode(true);
  snapshot.querySelector("#bilicat-live-danmaku").remove();
  const original = snapshot.outerHTML;
  patchConfig(id, { "live-player-danmaku-input": false });
  await tick();
  assert.equal(document.body.outerHTML, original);
  fire(input, "keydown", { key: "Enter" });
  assert.equal(clicks, 1);
  patchConfig(id, { "live-player-danmaku-input": true });
  assert.ok(box());
  manager.setPluginEnabled(id, false);
  await tick();
  assert.equal(document.body.outerHTML, original);
  assert.equal(document.querySelectorAll("style").length, 0);
  manager.setPluginEnabled(id, true);
  assert.ok(box());
  app.emit("will-quit");
  await tick();
  assert.equal(document.body.outerHTML, original);
  assert.equal(document.querySelectorAll("style").length, 0);
});

test("悬停和聚焦时唤醒原生播控，移出后仍可输入，关闭后停止续期", async t => {
  const { document, aside, box, tick, fire } = await playerRoom(t);
  aside.setAttribute("style", "display:none");
  await tick();
  const win = document.defaultView;
  const input = box();
  const slot = input.closest("#bilicat-live-danmaku");
  const player = document.querySelector("#live-player");
  let moves = 0;
  player.addEventListener("mousemove", () => moves++);
  const mouse = win.MouseEvent;
  win.MouseEvent = win.Event;
  t.after(() => { win.MouseEvent = mouse; });
  t.mock.timers.enable({ apis: ["setInterval"] });
  fire(slot, "mouseenter");
  assert.ok(moves);
  fire(input, "focusin");
  document.activeElement = input;
  fire(slot, "mouseleave");
  const start = moves;
  t.mock.timers.tick(2100);
  assert.ok(moves > start);
  patchConfig(id, { "live-player-danmaku-input": false });
  const end = moves;
  player.append(slot);
  fire(input, "focusin");
  t.mock.timers.tick(2100);
  assert.equal(moves, end);
});
