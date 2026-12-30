const { getRecentEvents } = require("../logger.js");

// 仅允许仓库内固定标识。第三方清单、目录名和错误信息都可能含有私人数据。
const known = new Set([
  "account-switcher", "bilicat-danmaku-filter", "bilicat-fun", "bilicat-icon-studio",
  "bilicat-series-progress", "bilicat-shortcuts", "bililoader-extension", "download-enhance", "image-viewer-enhance",
]);

function version(value) {
  return typeof value === "string" && /^v?\d{1,5}(?:\.\d{1,5}){1,3}(?:-(?:alpha|beta|rc)(?:\.\d{1,5})?)?$/.test(value)
    ? value : "未知";
}

function diagnostics(versions, clientVersion, { globalEnabled, plugins } = {}) {
  const groups = { 已启用: [], 已禁用: [], 异常: [] };
  let anonymous = 0;
  for (const plugin of plugins || []) {
    const id = known.has(plugin.id) ? plugin.id : "其他插件 #" + ++anonymous;
    const failed = plugin.blocked || plugin.error || plugin.pendingError;
    const state = failed ? "异常" : globalEnabled && plugin.enabled ? "已启用" : "已禁用";
    groups[state].push(id);
  }
  return [
    "BiliCat " + version(versions.bili_loader),
    "客户端 " + version(clientVersion),
    "Electron " + version(versions.electron),
    "Node.js " + version(versions.node),
    "平台 " + process.platform + " " + process.arch,
    "",
    ...(plugins ? Object.entries(groups).map(([state, ids]) => state + "：" + (ids.join("、") || "无"))
      : ["插件列表读取失败，请检查配置和插件目录。"]),
    "",
    "近期运行日志（UTC，仅保留事件摘要）",
    ...getRecentEvents(),
  ].join("\n");
}

module.exports = { diagnostics };
