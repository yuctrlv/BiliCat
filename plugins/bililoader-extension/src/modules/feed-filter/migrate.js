const fs = require("fs");
const path = require("path");

function read(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch { /* 旧配置不存在或损坏，保留扩展自己的默认值。 */ }
  return {};
}

// 在客户端启动前补齐尚未写入扩展的字段，保留旧文件供回退版本使用。
module.exports = ctx => {
  const legacy = "bilicat-clean-feed";
  const current = read(path.join(ctx.dataPath, "config.json"));
  const keys = ["hide-charge", "hide-live", "hide-pinned-goods"].filter(key => !Object.hasOwn(current, key));
  if (!keys.length) return;
  const previous = read(path.join(ctx.dataPath, "..", legacy, "config.json"));
  const disabled = read(path.join(ctx.dataPath, "../..", "config.json")).disabledPlugins;
  const changes = {};
  for (const key of keys) {
    if (Array.isArray(disabled) && disabled.includes(legacy)) changes[key] = false;
    else if (typeof previous[key] === "boolean") changes[key] = previous[key];
  }
  if (Object.keys(changes).length) ctx.config.patch(changes).catch(() => {
    console.warn("[BiliCat] 暂时无法迁移净化设置，下次启动重试");
  });
};
