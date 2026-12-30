import { oncePerFrame } from "./frame.js";
import { artwork, nightIcons } from "./packs.js";
import { accentColor } from "./appearance.js";

export const quickLinks = {
  "watch-later": "稍后再看", favorite: "我的收藏", history: "历史记录", download: "离线缓存",
};

export function navigate(path) {
  const router = globalThis.app?.__vue_app__?.config.globalProperties?.$router
    ?? document.querySelector("#app")?.__vue_app__?.config.globalProperties?.$router;
  if (router?.push) return router.push(path);
  location.hash = "#" + path;
}

export const labels = {
  home: "首页", selected: "精选", dynamic: "动态", mine: "我的",
  upload: "投稿", message: "消息", theme: "主题", ...quickLinks, bilicat: "BiliCat", settings: "设置",
};

export function iconSource(key, pack, custom) {
  if (window.BiliComponents.IconTools.isIconURL(custom)) return custom;
  if (key === "theme" && Object.hasOwn(nightIcons, pack) && globalThis.document?.documentElement?.classList?.contains("bili_dark")) return nightIcons[pack];
  if (Object.hasOwn(artwork, pack) && Object.hasOwn(labels, key)) return artwork[pack][key];
  return key === "bilicat" || Object.hasOwn(quickLinks, key) ? artwork.bilicat[key] : "";
}

// 仅内置静态图形走内联 SVG，上传内容始终作为独立图片加载。
const rendered = new WeakMap();
function paint(slot, source) {
  if (rendered.get(slot) === source) return;
  if (source.startsWith("<svg ")) {
    slot.innerHTML = source;
  } else {
    const img = document.createElement("img");
    img.alt = "";
    img.src = source;
    slot.textContent = "";
    slot.append(img);
  }
  rendered.set(slot, source);
}

const selectors = {
  upload: '[title="投稿"]', message: ".message", theme: ".theme", settings: '[data-fold-key="settings"], [title="设置"]',
};
const scope = ".app_sidebar--pages-wrap, .app_sidebar--settings, .sidebar-more-menu";

function createShortcut(label, click) {
  const shortcut = document.createElement("li");
  shortcut.className = "settings-item bc-shortcut";
  shortcut.style.cssText = "display:flex;align-items:center;justify-content:center;cursor:pointer";
  shortcut.title = label;
  shortcut.tabIndex = 0;
  shortcut.setAttribute("role", "button");
  shortcut.onclick = click;
  shortcut.onkeydown = event => {
    if (["Enter", " "].includes(event.key)) { event.preventDefault(); click(); }
  };
  shortcut.setAttribute("aria-label", label);
  const logo = document.createElement("span");
  logo.className = "bc-custom-icon-slot";
  shortcut.append(logo);
  return { shortcut, logo };
}


export function mountSidebar(ctx, open) {
  const style = document.createElement("style");
  const baseStyle = `
    .bc-icon-replaced svg:not(.bc-custom-icon-slot *, .msg-num *, .msg-dot *, .b_text *) { display: none !important; }
    .bc-custom-icon-slot { display: inline-flex; vertical-align: middle; pointer-events: none; flex: none; }
    .app_sidebar--settings .settings-item .bc-custom-icon-slot > svg { color: inherit; width: 24px; height: 24px; }
    .bc-custom-icon-slot > :is(img, svg) { width: 24px; height: 24px; object-fit: contain; }
  `;
  const { shortcut, logo } = createShortcut("BiliCat", open);
  const links = new Map();
  let selected = [];
  const slots = new Map();
  const sources = {};
  let enabled;

  function restore(item, slot) {
    slot.remove();
    item.classList.remove("bc-icon-replaced");
    slots.delete(item);
  }

  function sync() {
    const settings = document.querySelector('.app_sidebar--settings > li[data-fold-key="settings"]')
      ?? document.querySelector('.app_sidebar--settings > li[title="设置"]');
    if (enabled && settings) {
      if (settings.previousElementSibling !== shortcut) settings.before(shortcut);
      paint(logo, sources.bilicat);
    } else shortcut.remove();

    // 从设置按钮向前插入，避免重排 Vue 自己的节点。
    let anchor = enabled ? shortcut : settings;
    for (const key of Object.keys(quickLinks).reverse()) {
      if (!settings || !selected.includes(key)) {
        links.get(key)?.shortcut.remove();
        links.delete(key);
        continue;
      }
      const path = "/page/mine/" + key;
      if (!links.has(key)) {
        const link = createShortcut(quickLinks[key], () => navigate(path));
        link.shortcut.classList.add("bc-mine-link");
        links.set(key, link);
      }
      const { shortcut: item, logo: icon } = links.get(key);
      item.setAttribute("aria-current", location.hash.split("?")[0] === "#" + path ? "page" : "false");
      paint(icon, sources[key]);
      if (anchor.previousElementSibling !== item) anchor.before(item);
      anchor = item;
    }

    const active = new Set();
    for (const item of document.querySelectorAll(".app_sidebar--pages-wrap > li.pages-item, .app_sidebar--settings > li.settings-item, .sidebar-more-menu li")) {
      if (item === shortcut || item.classList.contains("bc-mine-link")) continue;
      const href = item.querySelector("a.router-link")?.getAttribute("href");
      const key = Object.keys(selectors).find(k => item.matches(selectors[k]))
        || /^(?:#)?\/page\/(home|selected|dynamic|mine|settings)(?:[/?#]|$)/.exec(href)?.[1];
      const src = sources[key];
      if (!src) continue;
      const original = item.querySelector("svg:not(.bc-custom-icon-slot *, .msg-num *, .msg-dot *, .b_text *)");
      if (!original) continue;
      active.add(item);
      let slot = slots.get(item);
      if (!slot) {
        slot = document.createElement("span");
        slot.className = "bc-custom-icon-slot";
        slot.setAttribute("aria-hidden", "true");
        slots.set(item, slot);
      }
      paint(slot, src);
      if (original.previousElementSibling !== slot) original.before(slot);
      if (!item.classList.contains("bc-icon-replaced")) item.classList.add("bc-icon-replaced");
    }
    for (const [item, slot] of slots) if (!active.has(item)) restore(item, slot);
    if (links.size || slots.size || (enabled && settings)) {
      if (!style.isConnected) document.head.append(style);
    } else style.remove();
  }

  function refresh() {
    const actions = '.app_sidebar--settings > .settings-item:is([title="投稿"],.message,.bc-mine-link,[data-fold-key="settings"],[title="设置"])';
    const css = baseStyle + `
      ${actions} { border-radius: 8px; }
      ${actions} svg:not(.msg-num *, .msg-dot *, .b_text *) {
        color: var(--text1); opacity: 1; transition: none;
      }
      ${actions}:is(:hover,[aria-current="page"]) { background: ${accentColor(ctx.config)}1A; }
      ${actions}:is(:hover,[aria-current="page"],.active,.is-active,:has(.router-link-active)) svg:not(.msg-num *, .msg-dot *, .b_text *) {
        color: ${accentColor(ctx.config)};
      }
      .bc-shortcut:not(.bc-mine-link), .bc-icon-replaced:is(.active, .is-active, :hover) .bc-custom-icon-slot,
      .bc-icon-replaced .router-link-active .bc-custom-icon-slot { color: ${accentColor(ctx.config)}; }
    `;
    if (style.textContent !== css) style.textContent = css;
    const keys = ctx.config.get("sidebar-quick-links");
    selected = Array.isArray(keys) ? keys : [];
    enabled = ctx.config.get("sidebar-shortcut");
    const pack = ctx.config.get("sidebar-icon-pack");
    const custom = ctx.config.get("custom-sidebar-icons");
    for (const key of Object.keys(labels)) sources[key] = iconSource(key, pack, custom?.[key]);
    sync();
  }
  const schedule = oncePerFrame(ctx, sync);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "attributes" && record.target.tagName !== "LI") continue;
      if (record.target.closest?.(scope)) return schedule();
      if (record.type === "attributes" || record.target.closest?.(".app_settings")) continue;
      for (const node of [...record.addedNodes, ...record.removedNodes]) {
        if (node.matches?.(scope) || node.querySelector?.(scope)) return schedule();
      }
    }
  });
  const themeObserver = new MutationObserver(refresh);
  themeObserver.observe(document.documentElement, { attributeFilter: ["class"] });
  ctx.onDispose(() => themeObserver.disconnect());
  observer.observe(document.body, { subtree: true, childList: true, attributeFilter: ["class"] });
  ctx.onDispose(ctx.config.onChange(refresh));
  ctx.onDispose(() => {
    observer.disconnect();
    for (const [item, slot] of slots) restore(item, slot);
    shortcut.remove();
    for (const item of links.values()) item.shortcut.remove();
    style.remove();
  });
  refresh();
  return sync;
}
