const { webFrame, ipcRenderer } = require("electron");

const isTrustedClientFrame = process.isMainFrame && (
  location.origin === "https://bilipc.bilibili.com" || location.protocol === "file:"
);
const isBilibiliWebFrame = location.protocol === "https:" && (
  location.hostname === "bilibili.com" || location.hostname.endsWith(".bilibili.com")
);

// 仅在受信任客户端主帧或 B 站网页帧内运行，第三方页面与未知来源不注入任何脚本。
if (!isTrustedClientFrame && !isBilibiliWebFrame) return;

// 跨上下文传递函数，由 Electron 代理调用。只把各入口所需的能力传给它。
async function loadFunction(world, code, url = "") {
  const run = await webFrame.executeJavaScriptInIsolatedWorld(world, [{ code, url }]);
  if (typeof run !== "function") throw new Error("脚本入口加载失败");
  return run;
}

// 首屏脚本和普通页面脚本各自持有只读快照，配置变化时在原来的页面上下文中更新。
const configUpdates = new Map();
const stoppedScripts = new Set();
const scriptActivity = new Map();
const startupStyles = new Map();
const pendingConfig = new Map();
const page = new AbortController();
let disposeRuntime;

function stopScripts(id) {
  stoppedScripts.add(id);
  pendingConfig.delete(id);
  scriptActivity.delete(id);
  const updates = configUpdates.get(id);
  configUpdates.delete(id);
  for (const update of updates?.reverse() || []) {
    try { update(null, null); } catch (error) {
      console.error("[BiliLoader] 停止页面脚本失败", error);
    }
  }
  if (startupStyles.has(id)) {
    try { webFrame.removeInsertedCSS(startupStyles.get(id)); } catch (error) {
      console.error("[BiliLoader] 移除首屏样式失败", error);
    }
    startupStyles.delete(id);
  }
}

async function injectScripts({ id, sources, config, active = true }) {
  if (page.signal.aborted || stoppedScripts.has(id)) return;
  const run = await loadFunction(0, `((current, active) => {
    const listeners = new Set();
    const cleanups = new Set();
    const activityListeners = new Set();
    let disposed = false;
    function dispose() {
      disposed = true;
      activityListeners.clear();
      listeners.clear();
      for (const cleanup of [...cleanups].reverse()) {
        try { cleanup(); } catch (error) { console.error("[BiliLoader] 页面脚本清理失败", error); }
      }
      cleanups.clear();
    }
    const config = {
      get: key => current[key],
      onChange(listener) {
        if (!disposed) listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    try {
      ((ctx) => {
        ${sources.join("\n;\n")}
      })({
        config,
        onDispose(fn) { if (disposed) fn(); else cleanups.add(fn); },
        onActiveChange(fn) {
          if (!disposed) { activityListeners.add(fn); fn(active); }
          return () => activityListeners.delete(fn);
        },
      });
    } catch (error) {
      dispose();
      throw error;
    }
    return (next, keys, activity) => {
      if (typeof activity === "boolean") {
        active = activity;
        for (const fn of activityListeners) {
          try { fn(active); } catch (error) { console.error("[BiliLoader] 状态回调失败", error); }
        }
        return;
      }
      if (!keys) return dispose();
      current = next;
      for (const key of keys) {
        for (const listener of listeners) listener(key, current[key]);
      }
    };
  })`);
  if (page.signal.aborted || stoppedScripts.has(id)) return;
  const update = run(pendingConfig.get(id) ?? config, scriptActivity.get(id) ?? active);
  pendingConfig.delete(id);
  if (!configUpdates.has(id)) configUpdates.set(id, []);
  configUpdates.get(id).push(update);
}

function listen(channel, listener) {
  ipcRenderer.on(channel, listener);
  page.signal.addEventListener("abort", () => ipcRenderer.removeListener(channel, listener), { once: true });
}

listen("BiliLoader.pageScriptsActive", (_event, id, active) => {
  scriptActivity.set(id, active);
  for (const update of configUpdates.get(id) || []) {
    try { update(null, null, active); } catch (error) {
      console.error("[BiliLoader] 同步页面脚本状态失败", error);
    }
  }
});
listen("BiliLoader.configChanged", (_event, id, config, changedKeys) => {
  if (pendingConfig.has(id)) pendingConfig.set(id, config);
  for (const update of configUpdates.get(id) || []) {
    try { update(config, changedKeys); } catch (error) {
      console.error("[BiliLoader] 同步页面脚本配置失败", error);
    }
  }
});
listen("BiliLoader.pluginsStopped", (_event, ids) => ids.forEach(stopScripts));

window.addEventListener("pagehide", () => {
  page.abort();
  for (const id of [...configUpdates.keys()].reverse()) stopScripts(id);
  for (const id of startupStyles.keys()) stopScripts(id);
  pendingConfig.clear();
  disposeRuntime?.();
}, { once: true });

async function injectEntries(channel) {
  const errors = new Map();
  const entries = ipcRenderer.sendSync(channel);
  // 执行上一插件时，下一插件也可能已收到比初始快照更新的配置。
  for (const { id, config } of entries) if (config) pendingConfig.set(id, config);
  for (const entry of entries) {
    if (page.signal.aborted) break;
    if (stoppedScripts.has(entry.id)) continue;
    try {
      if (entry.css) startupStyles.set(entry.id, webFrame.insertCSS(entry.css));
      else await injectScripts(entry);
    } catch (error) {
      stopScripts(entry.id);
      errors.set(entry.id, error.message || String(error));
      console.error(`[BiliLoader] 插件 ${entry.id} 页面脚本执行失败`, error);
    }
  }
  return errors;
}

// 非受信任主帧（如直播间 iframe、活动页）仅注入只读 pageScripts，不暴露 BiliLoader API、插件 preload 或 renderer。
if (!isTrustedClientFrame) {
  injectEntries("BiliLoader.getPageScripts").catch(error => console.error("[BiliLoader] 注入页面脚本失败", error));
  return;
}

// 框架内部脚本执行
async function loadCore(file) {
  const response = await fetch("bililoader://root/src/" + file, { signal: page.signal });
  if (!response.ok) throw new Error(`加载 ${file} 失败: HTTP ${response.status}`);
  const code = await response.text();
  if (page.signal.aborted) return;
  const run = new Function("require", "module", code);
  const module = {};
  run(require, module);
  return module.exports;
}

// 先安装首屏过滤，再异步加载依赖 DOM、客户端桥接和 Vue 的插件。
async function loadPreload() {
  const errors = location.pathname.endsWith("/index.html")
    ? await injectEntries("BiliLoader.documentStart") : new Map();
  const runtime = await loadCore("init/preload.js");
  if (!runtime) return;
  disposeRuntime = runtime.dispose;
  if (page.signal.aborted) return disposeRuntime();
  const loadPlugins = await loadCore("plugin_loader/preload.js");
  if (page.signal.aborted) return;
  return loadPlugins(runtime, injectScripts, loadFunction, errors, stopScripts);
}

// 框架只等待 DOM 和插件任务注册。各渲染入口自行等待对应的预加载任务。
const domReady = new Promise(resolve => {
  document.addEventListener("DOMContentLoaded", resolve, { once: true, signal: page.signal });
});
Promise.all([domReady, loadPreload()]).then(async ([, runtime]) => {
  if (!runtime || page.signal.aborted) return;
  const start = await loadFunction(0, `(runtime =>
    import("bililoader://root/src/renderer.js").then(module => module.start(runtime))
  )`);
  if (!page.signal.aborted) await start(runtime);
}).catch(error => {
  if (!page.signal.aborted) console.error("[BiliLoader] 加载 Preload 失败", error);
});
