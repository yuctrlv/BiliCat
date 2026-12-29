const { nativeImage } = require("electron");
const disk = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const owned = name => typeof name === "string" && /^wallpaper-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.jpg$/.test(name);
const limit = 5 * 1024 * 1024;

// 仅接收画布输出的基线 JPEG。解码前检查尺寸，拒绝任意路径和超大图。
function validate(bytes) {
  const invalid = () => { throw new Error("壁纸图片无效或过大"); };
  if (bytes.length > limit || bytes.length < 16 || bytes.readUInt16BE(0) !== 0xffd8
    || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) invalid();
  for (let i = 2; i + 9 < bytes.length;) {
    const marker = bytes.readUInt16BE(i);
    const length = bytes.readUInt16BE(i + 2);
    if (length < 2 || i + 2 + length > bytes.length) invalid();
    if (marker === 0xffc0) {
      const height = bytes.readUInt16BE(i + 5), width = bytes.readUInt16BE(i + 7);
      if (!height || !width || Math.max(height, width) > 2560) invalid();
      return;
    }
    if (marker !== 0xffdb && !(marker >= 0xffe0 && marker <= 0xffef) && marker !== 0xffc4) invalid();
    i += length + 2;
  }
  invalid();
}

function startupCSS(ctx) {
  const mode = ctx.config.get("splash-mode");
  if (mode === "native") return "";
  let image = "bililoader://plugin/bilicat-icon-studio/splash-default.svg";
  const name = ctx.config.get("splash-image-path");
  if (mode === "custom" && owned(name)) {
    try {
      const file = path.join(ctx.dataPath, name);
      const stat = disk.lstatSync(file);
      if (stat.isFile() && stat.nlink === 1 && stat.size <= limit) {
        const bytes = disk.readFileSync(file);
        validate(bytes);
        image = "data:image/jpeg;base64," + bytes.toString("base64");
      }
    } catch { /* 图片被移走时仍显示默认插画 */ }
  }
  // 保留客户端的显隐和移除时机，不创建第二层启动遮罩。
  return `
    #bili-splash { background: #101624 url("${image}") center / cover no-repeat !important; }
    #bili-splash > svg.bili_logo { display: none !important; }
    #bili-splash::before, #bili-splash::after { position: absolute; left: 50%; transform: translateX(-50%); }
    #bili-splash::before { content: "BiliCat"; bottom: 13%; color: #fff5ec;
      font: 600 clamp(24px,3vw,42px)/1.3 "Segoe UI",sans-serif; letter-spacing: .075em; text-shadow: 0 2px 14px #090e20; }
    #bili-splash::after { content: ""; bottom: 10%; width: 5px; height: 5px; border-radius: 50%;
      background: #ffbfca; box-shadow: -14px 0 #fff4dc,14px 0 #fff4dc; }
    @media (prefers-reduced-motion: no-preference) {
      #bili-splash::after { animation: bc-breathe 1.6s ease-in-out infinite alternate; }
      @keyframes bc-breathe { from { opacity: .35; } to { opacity: 1; } }
    }`;
}

exports.onActivate = ctx => {
  ctx.setStartupCSS(() => startupCSS(ctx));
  const folder = ctx.dataPath;
  const current = () => ctx.config.get("bg-image-path");
  async function remove(name) {
    if (owned(name)) await fs.rm(path.join(folder, name), { force: true });
  }
  // 也回收上次意外退出或文件占用留下的副本。只处理本插件生成的名称。
  async function cleanup() {
    const keep = new Set([current(), ctx.config.get("splash-image-path")]);
    for (const name of await fs.readdir(folder)) {
      if (!keep.has(name) && owned(name)) await remove(name);
    }
  }
  // 多窗口同时更换时，下一次操作必须读到已经提交的文件名。
  let pending = Promise.resolve();
  function register(method, action) {
    ctx.ipc.handle(method, (...args) => {
      const result = pending.then(() => action(...args));
      pending = result.catch(() => {});
      return result;
    });
  }
  registerFonts(ctx, register);
  register("readWallpaper", async () => {
    const name = current();
    if (!owned(name)) return "";
    const file = path.join(folder, name);
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > limit || stat.nlink !== 1) throw new Error("本地壁纸文件无效");
    const bytes = await fs.readFile(file);
    validate(bytes);
    return bytes.toString("base64");
  });
  register("saveWallpaper", data => saveImage(data, false));
  register("saveSplash", data => saveImage(data, true));
  async function saveImage(data, splash) {
    if (typeof data !== "string" || data.length > Math.ceil(limit / 3) * 4) throw new Error("壁纸过大");
    const bytes = Buffer.from(data, "base64");
    validate(bytes);
    if (bytes.toString("base64") !== data || nativeImage.createFromBuffer(bytes).isEmpty()) {
      throw new Error("壁纸解码失败");
    }
    const name = "wallpaper-" + randomUUID() + ".jpg";
    await fs.mkdir(folder, { recursive: true });
    const handle = await fs.open(path.join(folder, name), "wx");
    try {
      try { await handle.writeFile(bytes); } finally { await handle.close(); }
      await ctx.config.patch(splash ? { "splash-image-path": name, "splash-mode": "custom" } : {
        "bg-image-path": name, "bg-preset": "custom",
        ...(ctx.config.get("bg-scope") === "off" ? { "bg-scope": "home" } : {}),
      });
    } catch (error) {
      await remove(name);
      throw error;
    }
    await cleanup();
  }
  register("clearWallpaper", async () => {
    await ctx.config.patch({ "bg-image-path": "", "bg-preset": "none", "bg-scope": "off" });
    await cleanup();
  });
};

const fontLimit = 32 * 1024 * 1024;
const fontFile = name => typeof name === "string" && /^font-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(ttf|otf|woff2)$/.test(name);
function validateFont(bytes, type) {
  const signatures = { ttf: 0x00010000, otf: 0x4f54544f, woff2: 0x774f4632 };
  const invalid = () => { throw new Error("字体格式或大小无效"); };
  if (bytes.length < 48 || bytes.length > fontLimit || bytes.readUInt32BE() !== signatures[type]) invalid();
  if (type === "woff2") {
    if (bytes.readUInt32BE(8) !== bytes.length || !bytes.readUInt16BE(12)
      || bytes.readUInt32BE(16) > 128 * 1024 * 1024) invalid();
  } else {
    const count = bytes.readUInt16BE(4);
    if (!count || 12 + count * 16 > bytes.length) invalid();
    for (let i = 12; i < 12 + count * 16; i += 16) {
      if (bytes.readUInt32BE(i + 8) + bytes.readUInt32BE(i + 12) > bytes.length) invalid();
    }
  }
}

function registerFonts(ctx, register) {
  const file = name => path.join(ctx.dataPath, name);
  register("readFont", async () => {
    const name = ctx.config.get("font-file");
    if (!fontFile(name)) return "";
    const stat = await fs.lstat(file(name));
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > fontLimit) throw new Error("本地字体文件无效");
    const bytes = await fs.readFile(file(name));
    validateFont(bytes, name.split(".")[1]);
    return bytes.toString("base64");
  });
  register("setFont", async (family, type, data) => {
    if (typeof family !== "string" || family.length > 100 || /[^\p{L}\p{N}\p{M} ._-]/u.test(family)) {
      throw new Error("请填写有效的系统字体名称");
    }
    const previous = ctx.config.get("font-file");
    let name = "";
    if (type !== undefined) {
      if (!["ttf", "otf", "woff2"].includes(type) || typeof data !== "string" || data.length > Math.ceil(fontLimit / 3) * 4) {
        throw new Error("请上传 32 MB 以内的 TTF、OTF 或 WOFF2 字体");
      }
      const bytes = Buffer.from(data, "base64");
      validateFont(bytes, type);
      name = "font-" + randomUUID() + "." + type;
      await fs.mkdir(ctx.dataPath, { recursive: true });
      const handle = await fs.open(file(name), "wx");
      try {
        try { await handle.writeFile(bytes); } finally { await handle.close(); }
      } catch (error) {
        await fs.rm(file(name), { force: true });
        throw error;
      }
    }
    try {
      await ctx.config.patch({ "font-name": name ? "" : family.trim(), "font-file": name });
    } catch (error) {
      if (name) await fs.rm(file(name), { force: true });
      throw error;
    }
    if (fontFile(previous)) await fs.rm(file(previous), { force: true });
  });
}
