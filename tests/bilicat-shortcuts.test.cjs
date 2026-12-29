const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { getEventListeners } = require("node:events");
const { BiliLoader, manager, loadPluginsIfEnabled, patchConfig, startPreloads, readPluginFiles } = require("./helpers.cjs");

const id = "bilicat-shortcuts";
const dir = path.resolve(__dirname, "../plugins", id);
class KeyEvent extends Event {
  constructor(type, { bubbles, cancelable = true, composed, ...fields }) {
    super(type, { bubbles, cancelable, composed });
    Object.assign(this, fields);
  }
}

async function player(t, rules, options) {
  fs.cpSync(dir, path.join(BiliLoader.path.plugins, id), { recursive: true });
  loadPluginsIfEnabled();
  patchConfig(id, { rules });
  const { jobs, worlds, ipc } = await startPreloads(t, options);
  if (jobs) assert.equal(await jobs.get(id), null);
  const page = worlds.get(0);
  page.KeyboardEvent = KeyEvent;
  const win = page.window;
  const received = [];
  win.addEventListener("keydown", event => received.push(event));
  function press(code, extra = {}) {
    const event = new KeyEvent("keydown", { code, ...extra });
    win.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return { win, received, press, ipc };
}

test("快捷键内置清单通过客户端 schema 并解析三个入口", () => {
  const manifest = require("../plugins/bilicat-shortcuts/manifest.json");
  const plugin = readPluginFiles(dir, manifest);
  assert.equal(manifest.id, id);
  assert.equal(plugin.injects.pageScripts.length, 1);
  assert.ok(plugin.injects.renderer);
  assert.ok(plugin.injects.main);
});

test("禁用只拦截原组合，关总开关和停止插件都释放捕获监听", async t => {
  const { press, received, ipc, win } = await player(t, { play: { disabled: true } });
  assert.equal(press("Space"), true);
  assert.equal(received.length, 0);
  assert.equal(press("Space", { ctrlKey: true }), false);
  patchConfig(id, { enabled: false });
  assert.equal(getEventListeners(win, "keydown").length, 1);
  assert.equal(press("Space"), false);
  patchConfig(id, { enabled: true });
  assert.equal(press("Space"), true);
  ipc.emit("BiliLoader.pluginsStopped", {}, [id]);
  assert.equal(getEventListeners(win, "keydown").length, 1);
  assert.equal(press("Space"), false);
});

test("插件中心停用、重新启用和待卸载立即影响已打开的播放窗口", async t => {
  const { press, win } = await player(t, { play: { disabled: true } });
  manager.setPluginEnabled(id, false);
  assert.equal(press("Space"), false);
  manager.setPluginEnabled(id, true);
  assert.equal(press("Space"), true);
  manager.uninstallPlugin(id);
  assert.equal(getEventListeners(win, "keydown").length, 1);
  assert.equal(press("Space"), false);
});

test("改键释放 D，Shift+D 只转发一次原键，互换键位也不会循环", async t => {
  const { press, received } = await player(t, { danmaku: { customKey: "Shift+D" } });
  assert.equal(press("KeyD"), true);
  assert.equal(received.length, 0);
  assert.equal(press("KeyD", { shiftKey: true }), true);
  assert.deepEqual(received.map(e => [e.key, e.code, e.keyCode, e.shiftKey]), [["d", "KeyD", 68, false]]);
  patchConfig(id, { rules: { danmaku: { customKey: "F" }, fullscreen: { customKey: "KeyD" } } });
  assert.equal(press("KeyF"), true);
  assert.equal(press("KeyD"), true);
  assert.deepEqual(received.map(e => e.code), ["KeyD", "KeyD", "KeyF"]);
});

test("搜索、弹幕、评论、选择框及输入法合成期间不吞键", async t => {
  const { press, received } = await player(t, { danmaku: { disabled: true } });
  for (const target of [{ tagName: "INPUT" }, { tagName: "TEXTAREA" }, { tagName: "SELECT" }, { isContentEditable: true }]) {
    assert.equal(press("KeyD", { composedPath: () => [target] }), false);
  }
  assert.equal(press("KeyD", { isComposing: true }), false);
  assert.equal(received.length, 5);
});

test("输入法选字或移出编辑框后松键，不补发未按下的快捷键", async t => {
  const { win, press } = await player(t, { play: { customKey: "K" } });
  const released = [];
  win.addEventListener("keyup", event => released.push(event.code));
  const release = () => win.dispatchEvent(new KeyEvent("keyup", { code: "KeyK" }));
  win.dispatchEvent(new Event("compositionstart"));
  assert.equal(press("KeyK"), false);
  win.dispatchEvent(new Event("compositionend"));
  release();
  for (const extra of [{ key: "Process" }, { keyCode: 229 }, { composedPath: () => [{ tagName: "INPUT" }] }]) {
    assert.equal(press("KeyK", extra), false);
    release();
  }
  assert.equal(press("KeyK"), true);
  release();
  assert.deepEqual(released, ["KeyK", "KeyK", "KeyK", "KeyK", "Space"]);
});

test("冲突检查识别默认键、组合键别名和已释放的按键", async t => {
  const { win } = await player(t, {});
  const { conflict } = win.__bilicatShortcuts;
  assert.equal(conflict("play", "KeyD", {}), "弹幕开关");
  assert.equal(conflict("play", "Shift+W", {}), "投币（组合键）");
  assert.equal(conflict("play", "Alt+F", { mute: { customKey: "Alt+KeyF" } }), "静音切换");
  assert.equal(conflict("play", "D", { danmaku: { disabled: true } }), undefined);
});

async function editor(t) {
  const { win, press } = await player(t, {});
  const { onSettingsPageLoaded } = await import("../plugins/bilicat-shortcuts/src/renderer.js");
  let section, render, notify;
  const cleanups = [];
  const changes = [];
  const config = {
    get: key => key === "blockedKeys" ? [] : {},
    async patch(data) { for (const [key, value] of Object.entries(data)) notify(key, value); changes.push(data); },
    onChange(fn) { notify = fn; return () => { notify = null; }; },
    async set(key, value) { changes.push(value); notify(key, value); },
  };
  global.window = win;
  global.document = { querySelector: () => null };
  t.after(() => { delete global.document; });
  global.Vue = { ref: value => ({ value }), h: (type, props, children) => ({ type, props, children }) };
  win.BiliComponents = { ContentDialog: class {
    constructor({ content }) { this.content = content; }
    show() { render = this.content; }
    hide() {}
  } };
  t.after(() => {
    cleanups.forEach(fn => fn());
    delete global.window;
    delete global.Vue;
  });
  onSettingsPageLoaded({ bind() {}, createSettingsItem(item) { section = item; } }, {
    config, onDispose: fn => cleanups.push(fn),
  });
  function find(node, predicate) {
    if (predicate(node)) return node;
    if (Array.isArray(node?.children)) {
      for (const child of node.children) {
        const match = find(child, predicate);
        if (match) return match;
      }
    }
  }
  const click = (node, text) => find(node, child => child?.type === "button" && child.children?.startsWith(text))
    .props.onClick({ currentTarget: { focus() {} } });
  click(section.children.find(child => typeof child?.type === "function").type(), "管理快捷键");
  return { find, render, click, press, changes, win };
}

test("管理弹窗录制时 Esc 取消、冲突不保存，改键后能还原", async t => {
  const { find, render, click, press, changes } = await editor(t);
  const row = () => find(render(), child => child?.props?.key === "danmaku");
  click(row(), "点击改键");
  assert.equal(press("Escape", { key: "Escape" }), true);
  assert.equal(press("KeyG"), false);
  click(row(), "点击改键");
  press("KeyF", { key: "f" });
  assert.equal(changes.length, 0);
  click(row(), "点击改键");
  press("KeyD", { shiftKey: true, key: "D" });
  await Promise.resolve();
  assert.equal(changes[0].danmaku.customKey, "Shift+D");
  await click(row(), "还原");
  assert.deepEqual(changes[1], {});
  const toggle = () => find(row(), child => child?.props?.role === "switch").props.onClick();
  await toggle();
  assert.equal(changes[2].danmaku.disabled, true);
  await toggle();
  assert.deepEqual(changes[3], {});
});

test("播放窗口禁用窗口与直播七键，保留带修饰键的组合", async t => {
  const ids = ["openMain", "switchWindow", "focusLive", "toggleMaximize", "showBiliPet", "focusUniversal", "toggleComment"];
  const { press } = await player(t, Object.fromEntries(ids.map(key => [key, { disabled: true }])));
  for (const key of "ABZGPLC") {
    assert.equal(press("Key" + key), true, key);
    assert.equal(press("Key" + key, { altKey: true }), false);
  }
});

for (const isMainFrame of [true, false]) {
  test("直播间" + (isMainFrame ? "独立窗口" : "子帧") + "注入快捷键并响应停用", async t => {
    const { press } = await player(t, { focusLive: { disabled: true } }, { webURL: "https://live.bilibili.com/123", isMainFrame });
    assert.equal(press("KeyZ"), true);
    manager.setPluginEnabled(id, false);
    assert.equal(press("KeyZ"), false);
  });
}

test("直接屏蔽组合键和 Tab，编辑、合成和删除后放行", async t => {
  const { press } = await player(t, {});
  patchConfig(id, { blockedKeys: ["Shift+Ctrl+KeyK", "Ctrl+Shift+K", "Tab", 1] });
  const mods = { ctrlKey: true, shiftKey: true };
  assert.equal(press("KeyK", mods), true);
  assert.equal(press("KeyK"), false);
  assert.equal(press("Tab"), true);
  for (const target of [{ tagName: "INPUT" }, { tagName: "TEXTAREA" }, { tagName: "SELECT" }, { isContentEditable: true }]) {
    assert.equal(press("Tab", { composedPath: () => [target] }), false);
  }
  assert.equal(press("Tab", { keyCode: 229 }), false);
  patchConfig(id, { blockedKeys: ["Tab"] });
  assert.equal(press("KeyK", mods), false);
  assert.equal(press("Tab"), true);
});

test("录制屏蔽时可取消、避免改键冲突、去重、单独删除和全部恢复", async t => {
  const { find, render, click, press, changes } = await editor(t);
  const block = async (code, extra) => {
    click(render(), "＋ 录制屏蔽按键");
    press(code, extra);
    await Promise.resolve();
  };
  click(find(render(), child => child?.props?.key === "mute"), "点击改键");
  press("KeyK", { ctrlKey: true });
  await Promise.resolve();
  await block("Escape", { key: "Escape" });
  await block("KeyK", { ctrlKey: true });
  assert.equal(changes.length, 1);
  await block("KeyA");
  await block("KeyA");
  await block("Tab");
  assert.equal(changes.length, 3);
  assert.deepEqual([...changes.at(-1)], ["A", "Tab"]);
  await click(render(), "×");
  assert.deepEqual([...changes.at(-1)], ["Tab"]);
  await click(render(), "全部恢复默认");
  assert.deepEqual(changes.at(-1), { rules: {}, blockedKeys: [] });
});

test("单独松开修饰键可录制屏蔽，组合键不提前结束录制", async t => {
  const { render, click, press, changes, win } = await editor(t);
  const ctrl = { key: "Control", ctrlKey: true };
  click(render(), "＋ 录制屏蔽按键");
  press("ControlLeft", ctrl);
  assert.equal(changes.length, 0);
  win.dispatchEvent(new KeyEvent("keyup", { code: "ControlLeft", key: "Control" }));
  await Promise.resolve();
  assert.deepEqual([...changes[0]], ["ControlLeft"]);
  assert.equal(getEventListeners(win, "keyup").length, 0);
  patchConfig(id, { blockedKeys: ["ControlLeft"] });
  assert.equal(press("ControlLeft", ctrl), true);
  assert.equal(press("KeyK", { ctrlKey: true }), false);
});

test("录制不把中文候选键和切换输入法的 Shift 误保存，结束后释放合成监听", async t => {
  const { render, click, press, changes, win } = await editor(t);
  click(render(), "＋ 录制屏蔽按键");
  press("ShiftLeft", { key: "Shift", shiftKey: true });
  win.dispatchEvent(new Event("compositionstart"));
  assert.equal(press("Space", { key: " " }), false);
  win.dispatchEvent(new Event("compositionend"));
  win.dispatchEvent(new KeyEvent("keyup", { code: "ShiftLeft", key: "Shift" }));
  assert.equal(press("KeyA", { key: "Process" }), false);
  assert.equal(changes.length, 0);
  press("Tab");
  assert.deepEqual([...changes[0]], ["Tab"]);
  for (const kind of ["compositionstart", "compositionend"]) assert.equal(getEventListeners(win, kind).length, 0);
});

for (const embedded of [false, true]) {
  test((embedded ? "主窗口内嵌" : "独立") + "直播间在无 preload 子帧中拦截、改键并随停用还原", async t => {
    const { EventEmitter } = require("node:events");
    const vm = require("node:vm");
    const { mockMain, PluginMainLoader } = require("./helpers.cjs");
    fs.cpSync(dir, path.join(BiliLoader.path.plugins, id), { recursive: true });
    loadPluginsIfEnabled();
    const rules = Object.fromEntries(["openMain", "switchWindow", "focusLive", "toggleMaximize",
      "showBiliPet", "focusUniversal", "toggleComment", "play", "mute", "fullscreen", "danmaku"]
      .map(name => [name, { disabled: true }]));
    patchConfig(id, { rules, blockedKeys: ["Tab"] });
    const app = mockMain(t);
    new PluginMainLoader().initialize();
    const wc = new EventEmitter();
    wc.isDestroyed = () => false;
    const preload = embedded ? null : await startPreloads(t, { webURL: "https://live.bilibili.com/desktop/123" });
    wc.send = (channel, ...args) => preload?.ipc.emit(channel, {}, ...args);
    t.mock.method(require("./helpers.cjs").electron.webContents, "getAllWebContents", () => [wc]);
    function room(route, world) {
      const location = new URL("https://live.bilibili.com/" + route);
      const window = world?.window || new EventTarget();
      const document = { activeElement: null };
      const page = world || vm.createContext({ window, location });
      Object.assign(page, { document, KeyboardEvent: KeyEvent });
      const received = [];
      return {
        get url() { return location.href; },
        location, window, document, received, send() {},
        executeJavaScript(code) { vm.runInContext(code, page); return Promise.resolve(); },
        press(code, type = "keydown", fields = {}) {
          const event = new KeyEvent(type, { code, ...fields });
          window.dispatchEvent(event);
          return event.defaultPrevented;
        },
      };
    }
    const shell = room("desktop/123", preload?.worlds.get(0));
    const child = room("blanc/123?liteVersion=true");
    wc.mainFrame = embedded ? { url: "https://bilipc.bilibili.com/index.html" } : shell;
    wc.mainFrame.framesInSubtree = [...new Set([wc.mainFrame, shell])];
    app.emit("web-contents-created", {}, wc);
    wc.emit("dom-ready");
    const other = { url: "https://example.org/123", executeJavaScript: t.mock.fn() };
    wc.mainFrame.framesInSubtree.push(child, other);
    wc.emit("did-frame-finish-load", {}, false);
    wc.emit("did-frame-finish-load", {}, false);
    for (const frame of [shell, child]) {
      for (const type of ["keydown", "keyup"]) {
        frame.window.addEventListener(type, e => frame.received.push([type, e.code, e.keyCode]));
        for (const code of [...Array.from("ABZGPLCMFD", k => "Key" + k), "Space", "Tab"]) {
          assert.equal(frame.press(code, type), true, frame.url + " " + type + " " + code);
        }
      }
      assert.deepEqual(frame.received, []);
    }
    for (const target of [{ tagName: "TEXTAREA" }, { tagName: "INPUT" }, { isContentEditable: true }]) {
      assert.equal(child.press("KeyA", "keydown", { composedPath: () => [target] }), false);
      child.document.activeElement = target;
      assert.equal(child.press("KeyA"), false);
      child.document.activeElement = null;
    }
    assert.equal(child.press("KeyA", "keydown", { isComposing: true }), false);
    assert.equal(child.press("KeyA", "keydown", { keyCode: 229 }), false);
    child.window.dispatchEvent(new Event("compositionstart"));
    assert.equal(child.press("KeyA"), false);
    child.window.dispatchEvent(new Event("compositionend"));
    assert.equal(child.press("KeyA"), true);
    assert.equal(other.executeJavaScript.mock.callCount(), 0);
    const frames = wc.mainFrame.framesInSubtree;
    Object.defineProperty(wc.mainFrame, "framesInSubtree", {
      configurable: true, get() { throw new Error("Frame was disposed"); },
    });
    assert.doesNotThrow(() => wc.emit("did-frame-navigate"));
    Object.defineProperty(wc.mainFrame, "framesInSubtree", { value: frames });
    patchConfig(id, { rules: { openMain: { customKey: "Shift+K" }, fullscreen: { customKey: "T" } } });
    for (const frame of [shell, child]) {
      frame.received.length = 0;
      assert.equal(frame.press("KeyA"), true);
      assert.equal(frame.press("KeyK", "keydown", { shiftKey: true }), true);
      assert.equal(frame.press("KeyK", "keyup"), true);
      assert.equal(frame.press("KeyT"), true);
      assert.deepEqual(frame.received, [["keydown", "KeyA", 65], ["keyup", "KeyA", 65], ["keydown", "KeyF", 70]]);
    }
    patchConfig(id, { enabled: false });
    assert.equal(child.press("KeyA"), false);
    assert.equal(wc.listenerCount("did-frame-finish-load"), 0);
    patchConfig(id, { enabled: true });
    assert.equal(child.press("KeyA"), true);
    manager.setPluginEnabled(id, false);
    for (const frame of [shell, child]) {
      assert.equal(frame.press("KeyA"), false);
      assert.equal(getEventListeners(frame.window, "keyup").length, 1);
      assert.equal(getEventListeners(frame.window, "keydown").length, 1);
      assert.equal(frame.window.__bilicatRoomKeys, undefined);
    }
    assert.equal(app.listenerCount("web-contents-created"), 0);
    manager.setPluginEnabled(id, true);
    assert.equal(child.press("KeyA"), true);
    child.location.pathname = "/activity";
    wc.emit("did-navigate-in-page");
    assert.equal(child.press("KeyA"), false);
    assert.equal(child.window.__bilicatShortcuts, undefined);
    wc.emit("destroyed");
    assert.equal(wc.listenerCount("did-frame-navigate"), 0);
  });
}
