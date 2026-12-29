const BiliLoader = require("./runtime.js");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const log = require("./clientLog.js");
const defaults = require("./defaults.json");

const electron = require("electron");
const { isTrustedAppUrl, isClientIndex, isBilibiliWebUrl } = require("./security.js");

const listeners = new Map();

// 主窗口和独立播放器收到客户端事件，普通网页及内嵌帧只收到允许注入网页的插件事件。
function broadcast(channel, clientArgs, webArgs, indexOnly = false) {
  if (!electron.app.isReady()) return;
  for (const wc of electron.webContents.getAllWebContents()) {
    try {
      if (wc.isDestroyed()) continue;
      const main = wc.mainFrame;
      const url = main?.url || wc.getURL();
      if (indexOnly ? isClientIndex(url) : isTrustedAppUrl(url)) {
        wc.send(channel, ...clientArgs);
      } else if (webArgs && isBilibiliWebUrl(url)) {
        wc.send(channel, ...webArgs);
      }
      if (!webArgs) continue;
      for (const frame of main?.framesInSubtree || []) {
        try {
          if (frame !== main && isBilibiliWebUrl(frame.url)) frame.send(channel, ...webArgs);
        } catch (error) {
          log.warn("[BiliLoader] 发送子帧事件失败", error);
        }
      }
    } catch (error) {
      // 窗口可能在配置落盘后退出，其他窗口仍需收到通知。
      log.warn("[BiliLoader] 发送配置变更失败", error);
    }
  }
}

function broadcastPluginEvent(pluginId, channel, ...args) {
  if (pluginId && BiliLoader.pluginErrors[pluginId]) return;
  const payload = [pluginId, ...args];
  broadcast(channel, payload, pluginId && BiliLoader.canInjectWebScripts(pluginId) && payload, !pluginId);
}

function broadcastStopped(ids) {
  // 失败插件已不允许注入，但旧的网页脚本仍需收到清理通知。
  const web = ids.filter(BiliLoader.hasWebScripts);
  broadcast("BiliLoader.pluginsStopped", [ids], web.length && [web]);
}

function onConfigChange(pluginId, listener) {
  if (!listeners.has(pluginId)) listeners.set(pluginId, new Set());
  const group = listeners.get(pluginId);
  group.add(listener);
  return () => {
    group.delete(listener);
    if (!group.size && listeners.get(pluginId) === group) listeners.delete(pluginId);
  };
}

function getDefaultUpdateChannel() {
  const version = BiliLoader.versions.bili_loader;
  return version.includes("-") ? "beta" : "stable";
}

function getGlobalDefaults() {
  return {
    ...defaults,
    updateChannel: defaults.updateChannel || getDefaultUpdateChannel(),
  };
}

function ensureDirectories(paths) {
  for (const dir of paths) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        log.info(`[BiliLoader] 创建目录: ${dir}`);
      }
    } catch (e) {
      log.error(`[BiliLoader] 创建目录失败: ${dir}`, e);
    }
  }
}

function getConfigPath(pluginId) {
  if (pluginId === "") {
    return BiliLoader.path.config;
  }
  if (typeof pluginId !== "string" || !Object.hasOwn(BiliLoader.plugins, pluginId)) {
    throw new Error("未知的插件配置");
  }
  const plugin = BiliLoader.plugins[pluginId];
  ensureDirectories([plugin.path.data]);
  return path.join(plugin.path.data, "config.json");
}

function readStoredConfig(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("配置必须是 JSON 对象");
    }
    return value;
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function effectiveConfig(pluginId, stored) {
  if (pluginId) return { ...BiliLoader.plugins[pluginId].defaults, ...stored };
  const config = { ...getGlobalDefaults(), ...stored };
  for (const key of ["enabled", "blockAppUpdate", "enableMcpServer"]) {
    if (typeof config[key] !== "boolean") throw new Error(`${key} 必须是布尔值`);
  }
  // 主进程调试服务使用 CDP 端口的下一个端口。
  if (!Number.isInteger(config.mcpDebugPort) || config.mcpDebugPort < 1 || config.mcpDebugPort > 65534) {
    throw new Error("mcpDebugPort 必须是 1 至 65534 的整数");
  }
  if (!Array.isArray(config.disabledPlugins) || config.disabledPlugins.some(id => typeof id !== "string")) {
    throw new Error("disabledPlugins 必须是插件 ID 数组");
  }
  return config;
}

function readConfig(pluginId = "", strict = false) {
  const file = getConfigPath(pluginId);
  try {
    return effectiveConfig(pluginId, readStoredConfig(file));
  } catch (error) {
    if (strict) throw error;
    log.error(`[BiliLoader] 读取配置失败: ${file}`, error);
    // 文件缺失已在 readStoredConfig 中处理。读取失败时无法确定用户禁用了哪些插件。
    if (!pluginId) return { ...getGlobalDefaults(), enabled: false };
    return effectiveConfig(pluginId, {});
  }
}

// 在主进程一次同步完成读取、合并与替换，避免窗口用旧快照覆盖其他字段。
function patchConfig(pluginId, changes) {
  // 主进程插件也按磁盘 JSON 的实际表示合并，避免通知中带入未落盘的值。
  const keys = Object.keys(changes ?? {});
  changes = JSON.parse(JSON.stringify(changes));
  if (!changes || typeof changes !== "object" || Array.isArray(changes) ||
      keys.some(key => !Object.hasOwn(changes, key))) {
    throw new Error("无效的配置变更");
  }
  const file = getConfigPath(pluginId);
  const stored = readStoredConfig(file);
  const previous = effectiveConfig(pluginId, stored);
  const config = { ...stored, ...changes };
  const saved = effectiveConfig(pluginId, config);
  const changedKeys = Object.keys(changes).filter(key =>
    JSON.stringify(previous[key]) !== JSON.stringify(saved[key]));
  const temp = file + "." + randomUUID() + ".tmp";
  let created = false;
  try {
    fs.writeFileSync(temp, JSON.stringify(config, null, 4), { flag: "wx" });
    created = true;
    fs.renameSync(temp, file);
  } catch (error) {
    if (created || error.code !== "EEXIST") fs.rmSync(temp, { force: true });
    throw error;
  }
  if (!changedKeys.length) return saved;
  broadcastPluginEvent(pluginId, "BiliLoader.configChanged", saved, changedKeys);
  for (const key of changedKeys) {
    for (const listener of listeners.get(pluginId) || []) {
      try { listener(key, saved[key]); } catch (error) {
        log.error("[BiliLoader] 插件配置监听失败", error);
      }
    }
  }
  return saved;
}

module.exports = { onConfigChange, ensureDirectories, readConfig, patchConfig, broadcastPluginEvent, broadcastStopped };
