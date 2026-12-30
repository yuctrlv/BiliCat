import { mountFontShortcut, mountFont, fontControls } from "./font.js";
import { mountWallpaper, scopes, presets, opacity, blurLabels, uploadWallpaper } from "./wallpaper.js";
import { mountLayout, searchStyles, homeLayouts } from "./layout.js";
import { quickLinks, labels, iconSource, mountSidebar } from "./sidebar.js";
import { packs, exportTheme, importTheme } from "./theme.js";
import { mountGlobalAccent, mountAppearance, radii, densities, accents, validColor } from "./appearance.js";

const report = content => window.BiliComponents.Toast.show({ content });
const button = (text, onClick, primary = false) => Vue.h("button", {
  type: "button", class: primary ? "bc-btn bc-save" : "bc-btn",
  onClick: async () => {
    try { await onClick(); } catch (error) { report(error.message); }
  },
}, text);

let syncSidebar, syncLayout, syncWallpaper;
let requested = false;
function activateTab() {
  const tab = document.querySelector(".app_settings [data-bc-settings-tab]");
  if (!tab) return false;
  requested = false;
  tab.click();
  return true;
}

export function onReady(ctx) {
  if (ctx.whileActive) ctx.whileActive(mount);
  else mount(ctx);
}

function mount(ctx) {
  mountGlobalAccent(ctx);
  mountFont(ctx);
  if (!location.pathname.endsWith("/index.html")) return;
  document.addEventListener("bilicat:settings-ready", () => {
    if (requested) activateTab();
  }, { signal: ctx.signal });
  const { IconTools } = window.BiliComponents;
  // 旧主题中的品牌字段仍可读写，展示统一使用默认猫耳电视。
  IconTools.setBrand();
  ctx.onDispose(() => { requested = false; });
  syncLayout = mountLayout(ctx);
  syncWallpaper = mountWallpaper(ctx);
  ctx.onDispose(() => { syncSidebar = syncLayout = syncWallpaper = null; });
  syncSidebar = mountSidebar(ctx, async () => {
    if (activateTab()) return;
    requested = true;
    try {
      await app.__vue_app__.config.globalProperties.$router.push("/page/settings");
      if (!ctx.signal.aborted && requested) activateTab();
    } catch (error) {
      requested = false;
      report(error.message);
    }
  });
}

export function onPageLoaded(url) {
  syncLayout?.();
  syncWallpaper?.();
  syncSidebar?.();
  if (!url.includes("#/page/settings")) requested = false;
}

function editSidebar(ctx) {
  const { ContentDialog, IconTools } = window.BiliComponents;
  const { h, ref } = Vue;
  const draft = ref({ ...ctx.config.get("custom-sidebar-icons") });
  const pack = ctx.config.get("sidebar-icon-pack");
  const dialog = new ContentDialog({
    title: "自定义侧边栏图标", width: 510,
    content: () => h("div", { class: "bc-icon-editor" }, [
      h("p", { class: "bc-muted" }, "自定义图片优先于风格包。支持 PNG、WebP、JPG 和 128 KB 以内的 SVG。"),
      h("div", { class: "bc-icon-list" }, Object.entries(labels).map(([key, label]) => {
        const src = iconSource(key, pack, draft.value[key]);
        return h("div", { key, class: "bc-row" }, [
          src.startsWith("<svg ") ? h("span", { innerHTML: src, "aria-hidden": "true" })
            : src ? h("img", { src, alt: "" }) : h("small", { class: "bc-muted" }, "原版"),
          h("span", { style: { flex: 1 } }, label),
          button("上传", () => IconTools.uploadIcon(url => { draft.value[key] = url; }, report)),
          button("重置", () => { delete draft.value[key]; }),
        ]);
      })),
      h("div", { class: "bc-actions" }, [
        button("全部重置", () => { draft.value = {}; }),
        h("span", { style: { flex: 1 } }),
        button("取消", () => dialog.hide()),
        button("保存", async () => {
          await ctx.config.set("custom-sidebar-icons", { ...draft.value });
          dialog.hide();
        }, true),
      ]),
    ]),
  });
  return dialog.show({ signal: ctx.signal });
}

function downloadTheme({ config, signal }) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([exportTheme(config)], { type: "application/json" }));
  link.download = "BiliCat-theme.json";
  link.click();
  const timer = setTimeout(release, 30000);
  function release() {
    clearTimeout(timer);
    signal.removeEventListener("abort", release);
    URL.revokeObjectURL(link.href);
  }
  signal.addEventListener("abort", release, { once: true });
}

export function onSettingsPageLoaded(view, ctx) {
  if (requested) activateTab();
  const { config } = ctx;
  const { Checkbox, CheckboxGroup, Select, IconTools } = window.BiliComponents;
  const decorate = active => {
    mountAppearance(active);
    mountFontShortcut(view, active);
  };
  if (ctx.whileActive) ctx.whileActive(decorate);
  else decorate(ctx);
  const color = Vue.ref(config.get("ui-accent-custom"));
  ctx.onDispose(config.onChange((key, value) => {
    if (key === "ui-accent-custom") color.value = value;
  }));
  const dropdown = (key, label, choices) => view.bind(config, key, Select, {
    label, options: Object.entries(choices).map(([value, label]) => ({ value: key === "bg-opacity" ? Number(value) : value, label })),
  });
  const row = children => Vue.h("div", { class: "bc-actions" }, children);
  view.createSettingsItem({
    id: "bilicat-icon-studio", name: "界面美化",
    children: [
      view.bind(config, "beautify-native-settings", Checkbox, { label: "统一美化 B 站原生设置页" }),
      dropdown("ui-accent", "强调色", accents),
      view.bind(config, "ui-accent-global", Checkbox, { label: "强调色应用到整个客户端" }),
      Vue.h(() => Vue.h("label", { class: "bc-row" }, [
        "自定义强调色（输入 #RRGGBB 后自动应用）",
        Vue.h("input", {
          class: "bc-input", value: color.value, maxlength: 7, spellcheck: false,
          style: { width: "90px", padding: "6px", color: "inherit", background: "var(--bc-soft)", border: "1px solid var(--bc-line)", borderRadius: "6px" },
          async onChange({ target }) {
            const value = target.value.trim();
            try {
              if (!validColor(value)) throw new Error("请输入六位十六进制颜色，例如 #FF6699");
              await config.patch({ "ui-accent-custom": value, "ui-accent": "custom" });
            } catch (error) {
              target.value = color.value;
              report(error.message);
            }
          },
        }),
      ])),
      { disclosure: "更多微调选项", children: [
        dropdown("ui-radius", "界面圆角", radii),
        dropdown("ui-density", "界面间距", densities),
      ] },
    ],
  });
  view.createSettingsItem({
    id: "bc-home-header", name: "主页与顶栏",
    children: [
      view.bind(config, "replace-header-logo", Checkbox, { label: "左上角 Logo 替换为 BiliCat 猫猫" }),
      view.bind(config, "cat-decorations", Checkbox, { label: "猫猫氛围装饰", description: "首页搜索框小猫、猫耳轻摇和 Logo 点击气泡" }),
      dropdown("header-search-style", "顶栏搜索栏布局", searchStyles),
      dropdown("home-layout", "主页视频排列方式", homeLayouts),
      fontControls(ctx, button, report),
      view.bind(config, "font-video", Checkbox, {
        label: "自定义字体应用到视频卡片与播放页",
        description: "关闭时视频区使用客户端原字体，弹幕始终保留原字体。",
      }),
    ],
  });
  view.createSettingsItem({
    id: "bc-branding", name: "图标与品牌",
    children: [
      dropdown("sidebar-icon-pack", "侧边栏图标风格包", packs),
      Vue.h("div", { class: "bc-icon-editor" }, [
        button("自定义侧边栏图标", () => editSidebar(ctx), true),
      ]),
      { disclosure: "主题包分享与备份", children: [
        Vue.h("p", { class: "bc-muted" }, "主题包包含外观与壁纸设置，本地壁纸图片不随包分享。导入旧版主题包时，未包含的选项保持不变。"),
        row([
          button("导出主题包 (.json)", () => downloadTheme(ctx)),
          button("导入主题包 (.json)", () => IconTools.chooseFile(".json", async file => {
            if (file.size > 2 * 1024 * 1024) throw new Error("主题包不能超过 2 MB");
            const changes = await importTheme(await file.text());
            if (!ctx.signal.aborted) {
              await config.patch(changes);
              report("已应用主题包");
            }
          }, report)),
        ]),
      ] },
    ],
  });
  view.createSettingsItem({
    id: "bc-wallpaper", name: "壁纸与开屏",
    children: [
      dropdown("bg-scope", "显示范围", scopes),
      dropdown("bg-preset", "壁纸预设", presets),
      dropdown("bg-opacity", "明暗遮罩", opacity),
      dropdown("bg-blur", "背景模糊", blurLabels),
      Vue.h("div", { class: "bc-icon-editor" }, [
        row([
          button("上传壁纸", () => IconTools.chooseFile(".png,.jpg,.jpeg,.webp",
            file => uploadWallpaper(file, ctx), report), true),
          button("清除壁纸", () => ctx.ipc.invoke("clearWallpaper")),
        ]),
        Vue.h("p", { class: "bc-muted" }, "图片仅保存在本机，最大 32 MB。关闭后保留图片，清除将删除本地副本。"),
      ]),
      dropdown("splash-mode", "启动画面", { default: "默认 · 星空猫夜", custom: "本地图片", native: "关闭 · 恢复原生" }),
      row([button("上传开屏图", () => IconTools.chooseFile(".png,.jpg,.jpeg,.webp",
        file => uploadWallpaper(file, ctx, true), report), true)]),
      Vue.h("p", { class: "bc-muted" }, "下次启动生效。未上传图片时使用默认插画，开屏图与壁纸独立保存。"),
    ],
  });
  view.createSettingsItem({
    id: "bc-sidebar-links", name: "侧边栏",
    children: [
      view.bind(config, "sidebar-quick-links", CheckboxGroup, {
        label: "新增侧边栏快捷按钮（勾选显示）",
        options: Object.entries(quickLinks).map(([value, label]) => ({ value, label })),
      }),
      view.bind(config, "sidebar-page-actions", Checkbox, {
        label: "将刷新和回顶部移到侧边栏",
        description: "隐藏主窗口右下角的悬浮按钮组。支持刷新的页面显示刷新图标，向下滚动后显示回顶部。",
      }),
      { disclosure: "高级入口选项", children: [
        view.bind(config, "sidebar-shortcut", Checkbox, { label: "显示 BiliCat 侧边栏快捷入口" }),
      ] },
    ],
  });
}
