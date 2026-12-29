const electron = require("electron");
const log = require("./clientLog.js");
const BiliLoader = require("./runtime.js");

const { ensureDirectories, readConfig, patchConfig } = require("./config.js");
// 从 beta.2 升级时，旧入口在覆盖文件前已经缓存了缺少完整性校验的更新器。
const updaterPath = require.resolve("./updater.js");
if (require.cache[updaterPath] && !require.cache[updaterPath].exports.verifyPendingManifest) {
  delete require.cache[updaterPath];
}
const { checkBiliLoaderUpdate, updateBiliLoader } = require("./updater.js");
const {
  isClientIndex,
  isTrustedMainFrame,
  assertTrustedMainFrame,
  validateExternalUrl,
} = require("./security.js");
const {
  listPlugins,
  setPluginEnabled,
  installPluginFromRemote,
  installPluginFromLocal,
  updatePlugin,
  uninstallPlugin,
  checkPluginUpdate,
  fetchPluginRegistry,
  openPluginFolder,
} = require("../plugin_loader/manager.js");

// 初始化
ensureDirectories([
  BiliLoader.path.profile,
  BiliLoader.path.data,
  BiliLoader.path.plugins,
]);

exports.startupConfig = readConfig();

const { ipcMain } = electron;

ipcMain.on("BiliLoader.bootstrap", event => {
  if (!isTrustedMainFrame(event)) {
    event.returnValue = null;
    return;
  }
  const plugins = BiliLoader.pluginOrder.map(id => {
    const { manifest, path } = BiliLoader.plugins[id];
    return {
      id, manifest, preload: path.injects.preload, renderer: path.injects.renderer,
      active: BiliLoader.plugins[id].pageScriptsActive !== false,
      error: BiliLoader.pluginErrors[id],
    };
  });
  event.returnValue = { plugins, versions: isClientIndex(event.senderFrame.url) ? BiliLoader.versions : null };
});

function assertPlugin(event, id, ...entries) {
  assertTrustedMainFrame(event);
  if (typeof id !== "string" || !Object.hasOwn(BiliLoader.plugins, id) || BiliLoader.pluginErrors[id]
    || !entries.some(entry => BiliLoader.plugins[id].path.injects[entry])) {
    throw new Error("插件未激活或缺少入口");
  }
}

ipcMain.on("BiliLoader.preloadConfig", (event, id) => {
  try {
    assertPlugin(event, id, "preload");
    event.returnValue = { config: readConfig(id) };
  } catch (error) {
    event.returnValue = { error: error.message };
  }
});

ipcMain.handle("BiliLoader.rendererConfig", (event, id) => {
  assertPlugin(event, id, "renderer");
  return readConfig(id);
});

ipcMain.handle("BiliLoader.patchPluginConfig", (event, id, changes) => {
  assertPlugin(event, id, "renderer", "preload");
  return patchConfig(id, changes);
});

const { diagnostics } = require("./diagnostics.js");

const management = {
  async exportDiagnostics(save) {
    // 当配置文件或插件目录无法读取时，也能导出其余信息。不得把异常原文写入诊断。
    let clientVersion, inventory;
    try { clientVersion = electron.app.getVersion(); } catch {}
    try { inventory = listPlugins(); } catch {}
    const text = diagnostics(BiliLoader.versions, clientVersion, inventory);
    if (!save) return text;
    const { canceled, filePath } = await electron.dialog.showSaveDialog({
      title: "导出脱敏诊断日志", defaultPath: "BiliCat-diagnostics.txt",
      filters: [{ name: "文本文件", extensions: ["txt"] }],
    });
    if (canceled || !filePath) return false;
    try {
      await require("node:fs/promises").writeFile(filePath, text, "utf8");
      return true;
    } catch {
      throw new Error("无法保存诊断日志");
    }
  },
  readConfig: () => readConfig("", true),
  patchConfig: changes => patchConfig("", changes),
  openExternal: url => electron.shell.openExternal(validateExternalUrl(url)),
  async openProfileFolder() {
    ensureDirectories([BiliLoader.path.profile]);
    const error = await electron.shell.openPath(BiliLoader.path.profile);
    if (error) throw new Error("打开配置目录失败：" + error);
  },
  relaunch() {
    electron.app.relaunch();
    electron.app.quit();
  },
  checkBiliLoaderUpdate,
  listPlugins,
  setPluginEnabled,
  uninstallPlugin,
  checkPluginUpdate,
  fetchPluginRegistry,
  openPluginFolder,
};

ipcMain.handle("BiliLoader.manage", async (event, method, args, progressId) => {
  assertTrustedMainFrame(event);
  const frame = event.senderFrame;
  if (!isClientIndex(frame.url) || typeof method !== "string" || !Array.isArray(args)) {
    throw new Error("无效的管理请求");
  }
  function progress(value) {
    if (!event.sender.isDestroyed() && event.sender.mainFrame === frame && isClientIndex(frame.url)) {
      frame.send("BiliLoader.progress", progressId, value);
    }
  }
  try {
    switch (method) {
      case "installPluginFromLocal": return await installPluginFromLocal(progress);
      case "installPluginFromRemote": return await installPluginFromRemote(args[0], progress);
      case "updatePlugin": return await updatePlugin(args[0], args[1], progress);
      case "updateBiliLoader": return await updateBiliLoader(args[0], progress);
      default:
        if (!Object.hasOwn(management, method)) throw new Error("未知的管理方法：" + method);
        return await management[method](...args);
    }
  } catch (error) {
    log.error(`[BiliLoader] 管理操作失败: ${method}`, error);
    throw error;
  }
});
