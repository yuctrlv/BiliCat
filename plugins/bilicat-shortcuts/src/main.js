const { app, webContents } = require("electron");
const fs = require("fs");
const path = require("path");

const source = fs.readFileSync(path.join(__dirname, "inject.js"), "utf8");
function isRoom(url) {
  return /^https:\/\/live\.bilibili\.com\/(?:(?:desktop|blanc)\/)?\d+\/?(?:[?#]|$)/.test(url);
}

// 在目标帧内运行。已有 preload 时交给框架管理，无 preload 时只提供键位快照。
function syncRoom(config, install) {
  const current = window.__bilicatRoomKeys;
  if (!config) return current?.dispose();
  if (current) return current.update(config);
  if (window.__bilicatShortcuts) return;
  let refresh, cleanup;
  install({
    config: {
      get: key => config[key],
      onChange(fn) { refresh = fn; return () => { refresh = null; }; },
    },
    onActiveChange(fn) { fn(true); },
    onDispose(fn) { cleanup = fn; },
  });
  window.__bilicatRoomKeys = {
    update(next) { config = next; refresh(); },
    dispose() { cleanup(); delete window.__bilicatRoomKeys; },
  };
}

exports.onActivate = ctx => {
  const contents = new Map();
  const rooms = new WeakSet();
  let active = false;
  let config = null;

  function sync(wc) {
    if (wc.isDestroyed?.()) return;
    let frames;
    try {
      const main = wc.mainFrame;
      if (!main) return;
      frames = main.framesInSubtree || [main];
    } catch { return; } // 跨站导航或窗口销毁时，读取帧树本身也可能抛错。
    for (const frame of frames) {
      try {
        if (isRoom(frame.url)) rooms.add(frame);
        else if (!rooms.delete(frame) || !frame.url.startsWith("https://live.bilibili.com/")) continue;
        // 导航可能复用 frame，在执行时再次确认来源和路径。
        const code = config
          ? `(${syncRoom})((${isRoom})(location.href) ? ${config} : null, ctx => {\n${source}\n})`
          : "window.__bilicatRoomKeys?.dispose()";
        frame.executeJavaScript(`if (location.origin === "https://live.bilibili.com") { ${code} }`)
          .catch(error => {
            if (!wc.isDestroyed?.() && !frame.detached) console.warn("[BiliCat] 直播快捷键同步失败", error);
          });
      } catch (error) {
        console.warn("[BiliCat] 直播间帧已退出", error);
      }
    }
  }

  function observe(_, wc) {
    if (contents.has(wc) || wc.isDestroyed?.()) return;
    const update = () => sync(wc);
    const events = ["dom-ready", "did-frame-navigate", "did-frame-finish-load", "did-navigate-in-page"];
    function detach() {
      for (const event of events) wc.off(event, update);
      wc.off("destroyed", detach);
      contents.delete(wc);
    }
    contents.set(wc, detach);
    for (const event of events) wc.on(event, update);
    wc.once("destroyed", detach);
  }

  function refresh() {
    const next = active && ctx.config.get("enabled") ? JSON.stringify({
      enabled: true, rules: ctx.config.get("rules"), blockedKeys: ctx.config.get("blockedKeys"),
    }) : null;
    if (next === config) return;
    if (!config) {
      app.on("web-contents-created", observe);
      if (app.isReady()) {
        for (const wc of webContents.getAllWebContents()) observe(null, wc);
      }
    }
    config = next;
    for (const wc of contents.keys()) sync(wc);
    if (!config) {
      app.off("web-contents-created", observe);
      for (const detach of contents.values()) detach();
    }
  }

  ctx.onPageScriptsActiveChange(value => { active = value; refresh(); });
  ctx.config.onChange(refresh);
  ctx.onDispose(() => { active = false; refresh(); });
};
