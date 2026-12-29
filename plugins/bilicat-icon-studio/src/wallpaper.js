export const scopes = { off: "关闭壁纸", home: "仅首页背景", settings: "仅设置与插件中心", global: "全局（所有页面）" };
export const presets = { none: "无预设", "starry-cat": "星空猫夜", "sakura-cat": "樱粉云雾", "aurora-cat": "极光猫影", custom: "本地自定义图片" };
export const opacity = { 45: "45% 通透", 60: "60% 均衡", 72: "72% 柔和护眼", 76: "76% 星夜柔光", 85: "85% 轻纹理" };
export const blurs = { none: 0, soft: 4, glass: 12, dream: 20 };
export const blurLabels = { none: "清晰 · 0px", soft: "轻柔 · 4px", glass: "毛玻璃 · 12px", dream: "梦幻 · 20px" };
export const wallpaperChoices = { "bg-scope": scopes, "bg-preset": presets, "bg-blur": blurs, "bg-opacity": opacity };

export function validChoice(key, value) {
  return (key === "bg-opacity" ? Number.isInteger(value) : typeof value === "string")
    && Object.hasOwn(wallpaperChoices[key], value);
}

export async function uploadWallpaper(file, ctx, splash = false) {
  if (!/\.(png|jpe?g|webp)$/i.test(file.name) || !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    || !file.size || file.size > 32 * 1024 * 1024) throw new Error("请选择 32 MB 以内的 PNG、JPG 或 WebP");
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const signature = String.fromCharCode(...header);
  if (!(signature.startsWith("\x89PNG\r\n\x1a\n") || signature.startsWith("\xff\xd8\xff")
    || (signature.startsWith("RIFF") && signature.slice(8) === "WEBP"))) throw new Error("图片格式无效");
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2560 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const painter = canvas.getContext("2d", { alpha: false });
    painter.fillStyle = "#e9e6f2";
    painter.fillRect(0, 0, canvas.width, canvas.height);
    painter.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", .88).split(",")[1];
    if (!ctx.signal.aborted) await ctx.ipc.invoke(splash ? "saveSplash" : "saveWallpaper", data);
  } finally {
    image.close();
  }
}

const starryCat = 'url("bililoader://plugin/bilicat-icon-studio/splash-default.svg")';
const gradients = {
  "starry-cat": starryCat,
  "sakura-cat": "radial-gradient(ellipse at 20% 30%,#ffe6ce,transparent 49%),radial-gradient(ellipse at 80% 70%,#d5bcff,transparent 53%),linear-gradient(130deg,#ed89b4,#f9c3d3)",
  "aurora-cat": "radial-gradient(ellipse at 75% 120%,#dcd6ff 39%,transparent 65%),linear-gradient(155deg,#ad95ff 10%,#84c7ec 34%,#86f3da 48%,#c9caff 62%,#8aa3f9)",
};
const night = {
  "starry-cat": starryCat,
  "sakura-cat": "radial-gradient(ellipse at 20% 8%, #cc7299, transparent 53%), radial-gradient(ellipse at 86% 85%, #9055ae, transparent 62%), linear-gradient(135deg,#55284f,#231938)",
  "aurora-cat": "radial-gradient(ellipse at 48% 8%, #488fac, transparent 56%), linear-gradient(154deg,#151c55 18%,#216377 40%,#5ac6af 46%,#504697 61%,#11132b)",
};
const texture = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 360" fill="none" stroke="white" stroke-linecap="round" stroke-linejoin="round">
  <ellipse cx="295" cy="183" rx="241" ry="75" transform="rotate(-23 295 183)" opacity=".5"/>
  <path stroke-width="2" d="M316 202Q430 192 526 232" opacity=".6"/>
  <path fill="white" d="M371 197q-5-25 12-45-10-11-6-38l14 12q10-3 19 0l14-12q4 25-7 38 19 20 10 48Z"/>
  <path stroke-width="7" d="M416 196q48 19 50-11t-17-9"/>
  <path d="M400 49a22 22 0 1 0 31 26 25 25 0 0 1-31-26" fill="white"/>
  <path fill="white" d="M90 89l3 10 10 3-10 3-3 10-3-10-10-3 10-3Zm189 174 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z"/>
  <circle cx="140" cy="292" r="4"/><circle cx="230" cy="54" r="2"/><circle cx="510" cy="220" r="2"/>
</svg>`);

// 背景独立于内容，模糊只作用在底图。使用客户端色板，切换主题时遮罩和标题底色同步变化。
const styles = `
  body { isolation: isolate; --bc-glass: rgba(255,255,255,.74); }
  .bili_dark body, body.bili_dark { --bc-glass: rgba(23,24,26,.74); }
  .bc-wallpaper { position: fixed; inset: 0; overflow: hidden; z-index: -1; pointer-events: none; background: var(--bg1); }
  .bc-wallpaper::before, .bc-wallpaper::after { content: ""; position: absolute; inset: 0; }
  .bc-wallpaper::before { inset: -60px; background: var(--bc-art) center / cover no-repeat; filter: blur(var(--bc-blur)); opacity: var(--bc-strength); }
  .bili_dark .bc-wallpaper[data-pattern]::before { background-image: var(--bc-night); }
  .bc-wallpaper[data-pattern] { background-image: radial-gradient(1px 1px at 17px 29px,var(--text3),transparent),radial-gradient(1px 1px at 51px 10px,var(--line_regular),transparent); background-size: 161px 149px,107px 83px; }
  .bc-wallpaper[data-pattern]::after { background: var(--text1);
    -webkit-mask: url("data:image/svg+xml,${texture}") right bottom / min(58vw,740px) auto no-repeat;
    opacity: calc(var(--bc-strength) * .52); }
  #app .app_settings, #app .app_settings :is(.app_settings--content,.settings_content,.settings_content--wrapper,.settings_content--padding),
  #app :has(.app_settings):not(.app_header,.app_sidebar) { background-color: transparent !important; }
  #app, #app :is(.app_layout,.app_main,.app_content,.app_home,.home_recommends),
  #app :has(.app_home,.app_header--wrapper,.app_sidebar--pages-wrap):not(:is(.app_header,.app_sidebar)) { background-color: transparent !important; }
  #app .home_recommends .bili-video-card__info {
    background-color: var(--bc-glass);
    border-radius: 8px;
  }
  #app .home_recommends :is(.bili-video-card__info,.bili-video-card__info--tit) {
    text-shadow: 0 0 3px var(--bg1), 0 0 6px var(--bg1);
  }
`;
const globalStyles = `
  #app :is(.app_layout--content,.app_container,.i_page_wrapper,.i_page_content,.feed_fragment,.dyn_all_scroll) {
    background-color: transparent !important;
  }
  #app :is(.app_header,.app_sidebar,.dynamic_card,.settings_catalog) {
    background-color: var(--bc-glass) !important;
    /* 使用同一张已模糊的壁纸，动态卡片不再逐张采样。 */
  }
`;

export function mountWallpaper(ctx) {
  let layer, style, source, disposed = false;
  function clear() {
    layer?.remove();
    style?.remove();
    layer = style = source = null;
  }
  function sync() {
    if (disposed) return;
    const get = key => ctx.config.get(key);
    const scope = get("bg-scope"), preset = get("bg-preset");
    const home = /^#\/page\/home(?:[/?#]|$)/.test(location.hash);
    const custom = preset === "custom";
    const file = custom && get("bg-image-path");
    const settings = /^#\/page\/settings(?:[/?#]|$)/.test(location.hash);
    if (!(scope === "global" || (scope === "settings" && settings) || (scope === "home" && home))
      || !validChoice("bg-preset", preset) || preset === "none" || (custom && !file)) return clear();
    const next = custom ? "local:" + file : preset;
    if (!layer || next !== source) {
      clear();
      source = next;
      layer = document.createElement("div");
      layer.className = "bc-wallpaper";
      layer.setAttribute("aria-hidden", "true");
      style = document.createElement("style");
      if (custom) {
        const target = layer;
        ctx.ipc.invoke("readWallpaper").then(data => {
          if (target !== layer) return;
          if (!data) return clear();
          target.style.setProperty("--bc-art", 'url("data:image/jpeg;base64,' + data + '")');
          document.body.append(target);
          document.head.append(style);
        }).catch(() => {
          if (target === layer) {
            clear();
            window.BiliComponents.Toast.show({ content: "本地壁纸读取失败，请重新上传" });
          }
        });
      } else {
        layer.setAttribute("data-pattern", preset);
        layer.style.setProperty("--bc-art", gradients[preset]);
        layer.style.setProperty("--bc-night", night[preset]);
        document.body.append(layer);
        document.head.append(style);
      }
    }
    const blur = get("bg-blur"), mask = get("bg-opacity");
    layer.style.setProperty("--bc-strength", String((100 - (validChoice("bg-opacity", mask) ? mask : 72)) / 100));
    layer.style.setProperty("--bc-blur", (validChoice("bg-blur", blur) ? blurs[blur] : 4) + "px");
    const css = styles + (scope === "global" ? globalStyles : "");
    if (style.textContent !== css) style.textContent = css;
  }
  ctx.onDispose(ctx.config.onChange(key => { if (key.startsWith("bg-")) sync(); }));
  ctx.onDispose(() => { disposed = true; clear(); });
  sync();
  return sync;
}
