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
async function injectScripts({ id, sources, config, active = true }) {
  const run = await loadFunction(0, `((current, active) => {
    const listeners = new Set();
    const cleanups = new Set();
    const activityListeners = new Set();
    const config = {
      get: key => current[key],
      onChange(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    ((ctx) => {
      ${sources.join("\n;\n")}
    })({
      config,
      onDispose(fn) { cleanups.add(fn); },
      onActiveChange(fn) { activityListeners.add(fn); fn(active); },
    });
    return (next, keys, activity) => {
      if (typeof activity === "boolean") {
        for (const fn of activityListeners) fn(activity);
        return;
      }
      if (!keys) {
        activityListeners.clear();
        listeners.clear();
        for (const cleanup of cleanups) {
          try { cleanup(); } catch (error) { console.error("[BiliLoader] 页面脚本清理失败", error); }
        }
        cleanups.clear();
        return;
      }
      current = next;
      for (const key of keys) {
        for (const listener of listeners) listener(key, current[key]);
      }
    };
  })`);
  if (stoppedScripts.has(id)) return;
  const update = run(config, scriptActivity.get(id) ?? active);
  if (!configUpdates.has(id)) configUpdates.set(id, []);
  configUpdates.get(id).push(update);
}

ipcRenderer.on("BiliLoader.pageScriptsActive", (_event, id, active) => {
  scriptActivity.set(id, active);
  for (const update of configUpdates.get(id) || []) {
    try { update(null, null, active); } catch (error) {
      console.error("[BiliLoader] 同步页面脚本状态失败", error);
    }
  }
});
ipcRenderer.on("BiliLoader.configChanged", (_event, id, config, changedKeys) => {
  for (const update of configUpdates.get(id) || []) {
    try { update(config, changedKeys); } catch (error) {
      console.error("[BiliLoader] 同步页面脚本配置失败", error);
    }
  }
});
ipcRenderer.on("BiliLoader.pluginsStopped", (_event, ids) => {
  for (const id of ids) {
    stoppedScripts.add(id);
    const updates = configUpdates.get(id);
    configUpdates.delete(id);
    for (const update of updates || []) {
      try { update(null, null); } catch (error) {
        console.error("[BiliLoader] 停止页面脚本失败", error);
      }
    }
  }
});

async function injectEntries(channel) {
  const errors = new Map();
  for (const entry of ipcRenderer.sendSync(channel)) {
    try {
      if (entry.css) webFrame.insertCSS(entry.css);
      else await injectScripts(entry);
    } catch (error) {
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
  const response = await fetch("bililoader://root/src/" + file);
  if (!response.ok) throw new Error(`加载 ${file} 失败: HTTP ${response.status}`);
  const run = new Function("require", "module", await response.text());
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
  const loadPlugins = await loadCore("plugin_loader/preload.js");
  return loadPlugins(runtime, injectScripts, loadFunction, errors);
}

// 框架只等待 DOM 和插件任务注册。各渲染入口自行等待对应的预加载任务。
const domReady = new Promise(resolve => {
  document.addEventListener("DOMContentLoaded", resolve, { once: true });
});
Promise.all([domReady, loadPreload()]).then(async ([, runtime]) => {
  if (!runtime) return;
  const start = await loadFunction(0, `(runtime =>
    import("bililoader://root/src/renderer.js").then(module => module.start(runtime))
  )`);
  await start(runtime);
}).catch(error => console.error("[BiliLoader] 加载 Preload 失败", error));
