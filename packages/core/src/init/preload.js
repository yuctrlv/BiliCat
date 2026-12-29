const { ipcRenderer } = require("electron");

const snapshot = ipcRenderer.sendSync("BiliLoader.bootstrap");
if (!snapshot) {
  module.exports = null;
  return;
}

// 激活失败可能早于渲染入口订阅。
const stopped = new Set();
const stopListeners = new Set();
const configListeners = new Map();
const activity = new Map(snapshot.plugins.map(({ id, active }) => [id, { active, listeners: new Set() }]));
const removers = [];
function listen(channel, listener) {
  ipcRenderer.on(channel, listener);
  removers.push(() => ipcRenderer.removeListener(channel, listener));
}

function notify(listeners, ...args) {
  for (const listener of listeners) {
    try { listener(...args); } catch (error) {
      console.error("[BiliLoader] 事件回调执行失败", error);
    }
  }
}

listen("BiliLoader.pluginsStopped", (_event, ids) => {
  for (const id of ids) {
    stopped.add(id);
    configListeners.delete(id);
    activity.delete(id);
  }
  notify(stopListeners, ids);
});

function onPluginsStopped(listener) {
  if (stopped.size) listener([...stopped]);
  stopListeners.add(listener);
  return () => stopListeners.delete(listener);
}

listen("BiliLoader.configChanged", (_event, id, config, changedKeys) => {
  const listeners = configListeners.get(id);
  if (listeners) notify(listeners, config, changedKeys);
});

listen("BiliLoader.pageScriptsActive", (_event, id, active) => {
  const state = activity.get(id);
  if (!state || state.active === active) return;
  state.active = active;
  notify(state.listeners, active);
});

function subscribe(id, listener) {
  if (!configListeners.has(id)) configListeners.set(id, new Set());
  const listeners = configListeners.get(id);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && configListeners.get(id) === listeners) configListeners.delete(id);
  };
}

function pluginBindings(id, signal) {
  function assertActive() {
    if (signal.aborted || stopped.has(id)) throw new Error("插件已停止：" + id);
  }
  function untilAbort(off) {
    signal.addEventListener("abort", off, { once: true });
    return () => {
      signal.removeEventListener("abort", off);
      off();
    };
  }
  return {
    onActiveChange(listener) {
      assertActive();
      const state = activity.get(id);
      listener(state.active);
      if (signal.aborted) return () => {};
      state.listeners.add(listener);
      return untilAbort(() => state.listeners.delete(listener));
    },
    ipc: {
      invoke(method, ...args) {
        assertActive();
        return ipcRenderer.invoke("BiliLoader.plugin." + id, method, ...args);
      },
    },
    config: {
      read() {
        assertActive();
        return ipcRenderer.invoke("BiliLoader.rendererConfig", id);
      },
      patch(changes) {
        assertActive();
        return ipcRenderer.invoke("BiliLoader.patchPluginConfig", id, changes);
      },
      onChange(listener) {
        assertActive();
        return untilAbort(subscribe(id, listener));
      },
    },
  };
}

function createManagement(versions) {
  const callbacks = new Map();
  let sequence = 0;
  listen("BiliLoader.progress", (_event, id, progress) => {
    try { callbacks.get(id)?.(progress); } catch (error) {
      console.error("[BiliLoader] 下载进度回调执行失败", error);
    }
  });
  async function invoke(method, args = [], onProgress) {
    const id = ++sequence;
    if (onProgress) callbacks.set(id, onProgress);
    try {
      return await ipcRenderer.invoke("BiliLoader.manage", method, args, id);
    } finally {
      callbacks.delete(id);
    }
  }
  return {
    versions,
    config: {
      read: () => invoke("readConfig"),
      patch: changes => invoke("patchConfig", [changes]),
      onChange: listener => subscribe("", listener),
    },
    openExternal: url => invoke("openExternal", [url]),
    exportDiagnostics: save => invoke("exportDiagnostics", [save]),
    openProfileFolder: () => invoke("openProfileFolder"),
    relaunch: () => invoke("relaunch"),
    checkBiliLoaderUpdate: options => invoke("checkBiliLoaderUpdate", [options]),
    updateBiliLoader: (url, progress) => invoke("updateBiliLoader", [url], progress),
    listPlugins: () => invoke("listPlugins"),
    setPluginEnabled: (id, enabled) => invoke("setPluginEnabled", [id, enabled]),
    installPluginFromRemote: (input, progress) => invoke("installPluginFromRemote", [input], progress),
    installPluginFromLocal: progress => invoke("installPluginFromLocal", [], progress),
    updatePlugin: (id, options, progress) => invoke("updatePlugin", [id, options], progress),
    uninstallPlugin: (id, options) => invoke("uninstallPlugin", [id, options]),
    checkPluginUpdate: () => invoke("checkPluginUpdate"),
    fetchPluginRegistry: url => invoke("fetchPluginRegistry", [url]),
    openPluginFolder: id => invoke("openPluginFolder", [id]),
  };
}

module.exports = {
  plugins: snapshot.plugins,
  pluginBindings,
  onPluginsStopped,
  management: snapshot.versions && createManagement(snapshot.versions),
  dispose() {
    for (const remove of removers.splice(0)) remove();
    activity.clear();
    configListeners.clear();
    stopListeners.clear();
  },
};

listen("BiliLoader.log", (_event, ...args) => {
  console.log(
    "%cBili%cLoader%c → %s",
    "color: #00BFFF; font-weight: bold",
    "color: #FF69B4; font-weight: bold",
    "color: #999999",
    args.join(" ")
  );
});
