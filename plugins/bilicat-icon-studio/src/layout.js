import { decorations } from "./decorations.js";
import { quickLinks, navigate } from "./sidebar.js";
import { artwork } from "./packs.js";

export const searchStyles = {
  default: "官方默认（靠右）", centered: "居中胶囊搜索 + 右侧快捷栏（推荐）", wide: "宽幅居中胶囊搜索",
};
export const homeLayouts = {
  default: "官方默认自适应", "cols-3": "舒享 3 列大图", "cols-4": "均衡 4 列",
  "cols-5": "高效 5 列", "cols-6": "极客 6 列", "list-2": "双列横向卡片", "list-1": "单列沉浸列表",
};

const home = "[data-bc-home-layout] .home_recommends";
const list = '[data-bc-home-layout^="list-"] .home_recommends';
const header = "[data-bc-search] .app_header--wrapper";
const styles = `
  .bc-brand-enabled:not(:has(.app_header--left-logo-game)) .app_header--left-logo,
  .bc-brand-enabled:has(.app_header--left-logo-game) .bc-header-brand { display: none !important; }
  .bc-header-brand, .bc-header-quick-actions, .bc-header-quick-actions button {
    display: inline-flex; align-items: center; flex: none; -webkit-app-region: no-drag;
  }
  .bc-brand-enabled { flex: none; height: 100%; display: flex; align-items: center; overflow: visible; }
  html:has(.bc-brand-enabled) .header_slot:not(.space_header_slot) {
    left: var(--bc-tabs-left, 224px); max-width: calc(100% - var(--bc-tabs-left, 224px));
  }
  .bc-header-brand {
    gap: 4px; height: 100%; overflow: visible; color: var(--brand_pink); cursor: pointer;
    font: 800 22px/1.2 "Segoe UI Variable", "Segoe UI", sans-serif; letter-spacing: -.6px;
  }
  .bc-header-brand > div { display: flex; }
  .bc-header-quick-actions { gap: 3px; }
  .bc-header-quick-actions button {
    justify-content: center; width: 30px; height: 30px; padding: 0;
    background: transparent; border: 0; border-radius: 9px; color: var(--text2); cursor: pointer;
  }
  .bc-header-quick-actions button:hover { color: var(--brand_pink); background: var(--brand_pink_thin); }
  .bc-header-quick-actions svg { width: 21px; height: 21px; }
  @media (width < 920px) { .bc-header-quick-actions { display: none; } }

  ${header} { position: relative; }
  [data-bc-search] { --bc-search-width: clamp(280px, 38vw, 440px); }
  [data-bc-search="wide"] { --bc-search-width: clamp(340px, 46vw, 540px); }
  [data-bc-pill] .app_header--right-search :is(.header_search--input, .header_search--bg) {
    border-radius: 999px !important;
  }
  /* 原生 search_active 会把输入框移到视口中央并展开整条背景。首页改用同一行的可收缩项。 */
  ${header} .app_header--center:empty { width: 0 !important; }
  ${header} .app_header--right {
    flex: 1 1 0; min-width: 0; align-items: center;
    box-sizing: border-box; padding-left: var(--bc-search-inset, 0px);
  }
  [data-bc-search] .header_slot:not(.space_header_slot) { width: max-content !important; }
  @media (width < 940px) {
    [data-bc-search] .header_slot .vui_tabs--nav-link { padding-inline: 5px !important; }
  }
  ${header} .app_header--right-divider { margin-left: 12px !important; }
  ${header} .bc-search-kitten { max-width: 80%; }
  [data-bc-compact] .bc-header-quick-actions { display: none; }
  ${header} .header_search--ipt { overflow: hidden; }
  ${header} .header_search--ipt input { min-width: 0; max-width: 100%; }
  ${header} .app_header--right > :not(.app_header--right-search) { flex-shrink: 0; }
  ${header} .app_header--right-search {
    position: relative !important; inset: auto !important; flex: 0 1 var(--bc-search-width);
    margin-left: auto; max-width: var(--bc-search-room, 100%); min-width: 0; width: auto !important; height: 32px !important;
    pointer-events: auto; -webkit-app-region: no-drag;
  }
  ${header} .app_header--right-search .header_search--bg { display: none !important; }
  ${header} .app_header--right-search .header_search--input {
    position: relative !important; inset: auto !important; width: 100% !important; height: 100% !important; transform: none !important;
    box-sizing: border-box; border-radius: 999px; transition: background .18s, border-color .18s !important;
  }
  ${header} .header_search--input .header_search--ipt { padding: 6px 12px; line-height: 18px; }
  ${header} .header_search--input:focus-within { border-color: var(--brand_pink); }
  ${header} .app_header--right-search :is(.search-panel,.search-panel-popover) {
    left: -1px !important; right: auto !important; width: calc(100% + 2px) !important;
    top: calc(100% + 6px); box-sizing: border-box; -webkit-app-region: no-drag;
  }
  [data-bc-search="default"] { --bc-search-width: 300px; }
  html[data-bc-search]:not([data-bc-search="default"]) .app_header--right-search:not(:has(+ .bc-layout-picker)),
  html[data-bc-search]:not([data-bc-search="default"]) .bc-layout-picker { margin-right: auto; }
  ${header} .bc-header-quick-actions { margin-left: 10px; }

  ${[3,4,5,6].map(n => `[data-bc-home-layout="cols-${n}"] { --bc-item: ${+(100/n).toFixed(4)}%; --bc-columns: ${n}; }`).join("\n")}
  [data-bc-home-layout="list-2"] { --bc-item: 50%; --bc-columns: 2; --bc-cover: 180px; }
  [data-bc-home-layout="list-1"] { --bc-item: 100%; --bc-columns: 1; --bc-cover: 240px; }
  html${home} .app_home--video.row > .app_home--video-item { width: var(--bc-item) !important; box-sizing: border-box; flex: 0 0 var(--bc-item) !important; max-width: var(--bc-item) !important; }
  /* 客户端用不可见的单卡测量行高。保留该卡百分比，实际流用等分轨道消除小数舍入换行。 */
  html${home} .app_home--video.row:not(.p_absolute) {
    display: grid !important; grid-template-columns: repeat(var(--bc-columns), minmax(0, 1fr)) !important;
  }
  html${home} .app_home--video.row:not(.p_absolute) > .app_home--video-item {
    width: 100% !important; max-width: none !important; min-width: 0;
  }
  ${home} .app_home--video-item.hide { display: block !important; }
  [data-bc-home-layout="list-1"] .home_recommends .app_home--video {
    max-width: 820px; margin-inline: auto;
  }
  ${list} .app_home--video-item { margin-bottom: 20px !important; }
  ${list} .bili-video-card__skeleton.hide { display: none !important; }
  ${list} .bili-video-card__wrap, ${list} .bili-video-card__skeleton {
    position: relative !important; display: grid !important; grid-template-columns: var(--bc-cover) minmax(0, 1fr);
    align-items: start; gap: 16px;
  }
  ${list} :is(.bili-video-card__info,.bili-video-card__skeleton--info) { margin-top: 4px; min-width: 0; }
  [data-bc-home-layout="list-1"] .home_recommends .bili-video-card__info--tit {
    height: auto; max-height: none; -webkit-line-clamp: unset; overflow-wrap: anywhere;
  }
  @media (width < 900px) {
    [data-bc-home-layout^="list-"] { --bc-cover: min(180px, 40%); }
  }
  [data-bc-settings] .app_header--right-search,
  [data-bc-settings] .app_header--right-divider { display: none !important; }
  .bc-layout-picker { position: relative; flex: none; margin-left: 9px; -webkit-app-region: no-drag; z-index: 993; }
  .bc-layout-picker button {
    display: flex; align-items: center; gap: 7px; cursor: pointer; font: inherit; font-size: 13px;
    border: 0; border-radius: 9px; padding: 8px 12px; color: var(--text1); background: transparent;
  }
  .bc-layout-picker > button {
    box-sizing: border-box; white-space: nowrap; height: 32px; border-radius: 18px; border: 1px solid var(--line_regular); background: var(--graph_bg_regular);
  }
  .bc-layout-picker > button::before { content: "⊞"; font-size: 18px; color: var(--brand_pink); }
  .bc-layout-picker > button::after { content: "▾"; }
  .bc-layout-menu {
    position: absolute; right: 0; top: 40px; width: 178px; padding: 6px; border-radius: 14px;
    background: var(--bg1_float,var(--bg1)); border: 1px solid var(--line_regular); box-shadow: 0 8px 28px #0002;
  }
  .bc-layout-menu[hidden] { display: none; }
  .bc-layout-menu button { width: 100%; }
  .bc-layout-picker button:hover, .bc-layout-menu [aria-pressed=true] { background: var(--brand_pink_thin); color: var(--brand_pink); }
  .bc-layout-menu [aria-pressed=true]::after { content: "✓"; margin-left: auto; }
  @media (width < 1060px) {
    .bc-layout-picker > button { padding-inline: 8px; gap: 3px; }
    .bc-layout-picker > button::before { display: none; }
  }
`;

function createActions() {
  const group = document.createElement("div");
  group.className = "bc-header-quick-actions";
  function add(title, svg, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.innerHTML = svg;
    button.onclick = action;
    group.append(button);
  }
  add("刷新当前页", '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 11a9.5 9.5 0 1 0 0 6M23 5v6h-6"/></svg>', () => location.reload());
  for (const key of ["watch-later", "favorite"]) {
    add(quickLinks[key], artwork.minimal[key], () => navigate("/page/mine/" + key));
  }
  return group;
}

function visibleRect(node) {
  if (node?.checkVisibility && !node.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) return;
  const rect = node?.getBoundingClientRect?.();
  if (rect?.width > 0 && rect.height > 0) return rect;
}

export function mountLayout(ctx) {
  const root = document.documentElement;
  const style = document.createElement("style");
  style.textContent = styles;
  document.head.append(style);
  const actions = createActions();
  const picker = document.createElement("div");
  picker.className = "bc-layout-picker";
  const trigger = document.createElement("button");
  trigger.type = "button";
  const menu = document.createElement("div");
  menu.className = "bc-layout-menu";
  picker.append(trigger);
  picker.append(menu);
  function toggle(open) {
    menu.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
  }
  trigger.onclick = () => toggle(menu.hidden);
  toggle(false);
  const choices = Object.entries(homeLayouts).map(([mode, label]) => {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("data-mode", mode);
    item.textContent = label;
    item.onclick = async () => {
      toggle(false);
      try { await ctx.config.set("home-layout", mode); }
      catch (error) { window.BiliComponents.Toast.show({ content: error.message }); }
    };
    menu.append(item);
    return { item, mode };
  });
  const outside = e => { if (!menu.hidden && !picker.contains(e.target)) toggle(false); };
  const escape = e => {
    if (e.key === "Escape" && !menu.hidden) { toggle(false); trigger.focus(); }
  };
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("keydown", escape);
  const brand = document.createElement("span");
  brand.className = "bc-header-brand";
  brand.title = "BiliCat 首页";
  brand.tabIndex = 0;
  brand.setAttribute("role", "link");
  brand.onclick = () => navigate("/page/home");
  brand.onkeydown = event => {
    if (event.key === "Enter") brand.click();
  };
  let left = null, search, decor;
  let observed = new Set();
  function measure() {
    if (left) root.style.setProperty("--bc-tabs-left", left.getBoundingClientRect().right + 14 + "px");
    const bar = document.querySelector(".app_header--wrapper");
    const controls = bar?.querySelector(".app_header--right");
    const host = bar?.querySelector(".app_header--left");
    const buttons = controls?.querySelector(".app_header--right-btns");
    // 固定标签栏不参与 flex 排版，外壳宽度也不是实际标签宽度。
    const tabs = root.dataset.bcSearch ? [
      ...document.querySelectorAll(".header_slot .vui_tabs--nav-item"),
      ...(bar?.querySelector(".app_header--center")?.querySelectorAll("*") ?? []),
    ] : [];
    const next = new Set([host, controls, buttons, ...tabs].filter(Boolean));
    for (const node of observed) if (!next.has(node)) sizes.unobserve?.(node);
    for (const node of next) if (!observed.has(node)) sizes.observe(node);
    observed = next;
    const row = visibleRect(controls);
    const limit = visibleRect(buttons)?.left;
    if (!root.dataset.bcSearch || !row || limit == null) {
      clearSearch();
      return;
    }
    let edge = visibleRect(host)?.right ?? 0;
    for (const tab of tabs) edge = Math.max(edge, visibleRect(tab)?.right ?? 0);
    const start = Math.max(row.left, edge + 16);
    const room = Math.max(0, limit - 12 - start);
    root.style.setProperty("--bc-search-inset", start - row.left + "px");
    root.style.setProperty("--bc-search-room", room + "px");
    if (room < 360) root.dataset.bcCompact = "";
    else delete root.dataset.bcCompact;
  }
  function clearSearch() {
    root.style?.removeProperty("--bc-search-inset");
    root.style?.removeProperty("--bc-search-room");
    delete root.dataset.bcCompact;
  }
  const sizes = new ResizeObserver(measure);
  function clearSize() {
    sizes.disconnect();
    clearSearch();
    root.style?.removeProperty("--bc-tabs-left");
  }
  function sync() {
    const bar = document.querySelector(".app_header--wrapper");
    const host = bar?.querySelector(".app_header--left");
    const target = ctx.config.get("replace-header-logo") && host?.querySelector(".app_header--left-logo")
      && !host.querySelector(".app_header--left-logo-game") ? host : null;
    const changed = left !== target;
    if (changed) {
      left?.classList.remove("bc-brand-enabled");
      brand.remove();
      left = target;
    }
    if (left && brand.parentNode !== left) {
      left.classList.add("bc-brand-enabled");
      left.append(brand);
    }
    const controls = bar?.querySelector(".app_header--right");
    const homePage = /^#\/page\/home(?:[/?#]|$)/.test(location.hash);
    const settings = /^#\/page\/settings(?:[/?#]|$)/.test(location.hash)
      || document.querySelector(".app_settings")?.checkVisibility?.({ checkVisibilityCSS: true });
    if (settings) root.dataset.bcSettings = "";
    else delete root.dataset.bcSettings;
    const feed = /^#\/page\/home(?:\/recommends)?(?:[?#]|$)/.test(location.hash)
      && !settings && document.querySelector(".home_recommends");
    const input = controls?.querySelector(".app_header--right-search");
    if (feed && input) {
      if (input.nextElementSibling !== picker) input.after(picker);
    } else if (picker.parentNode) {
      toggle(false);
      picker.remove();
    }
    const active = homePage && !settings && input && (search || "default");
    decor?.sync(active ? input : null);
    const previous = root.dataset.bcSearch;
    if (active && previous !== active) root.dataset.bcSearch = active;
    if (!active && previous) delete root.dataset.bcSearch;
    const divider = controls?.querySelector(".app_header--right-divider,.app_header--right-btns");
    if (root.dataset.bcSearch === "centered" && divider) {
      if (divider.previousElementSibling !== actions) divider.before(actions);
    } else actions.remove();
    if (changed && !left) root.style?.removeProperty("--bc-tabs-left");
    measure();
  }
  function update() {
    if (ctx.config.get("cat-decorations")) decor ??= decorations(brand);
    else {
      decor?.dispose();
      decor = null;
    }
    const mode = ctx.config.get("header-search-style");
    search = ["centered", "wide"].includes(mode) ? mode : null;
    const layout = ctx.config.get("home-layout");
    const current = Object.hasOwn(homeLayouts, layout) ? layout : "default";
    trigger.title = "排列方式 · " + homeLayouts[current];
    trigger.setAttribute("aria-label", trigger.title);
    trigger.textContent = ({ default: "默认", "list-1": "单列", "list-2": "双列" })[current] || current.slice(-1) + "列";
    for (const { item, mode } of choices) item.setAttribute("aria-pressed", String(mode === current));
    if (search) root.dataset.bcPill = "";
    else delete root.dataset.bcPill;
    if (layout !== "default" && Object.hasOwn(homeLayouts, layout)) root.dataset.bcHomeLayout = layout;
    else delete root.dataset.bcHomeLayout;
    sync();
  }
  const watched = ".app_header--wrapper, .header_slot, .app_settings, .home_recommends";
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.target.closest?.(".app_header--wrapper, .header_slot") ||
          record.target.matches?.(".app_settings, .home_recommends")) return sync();
      for (const node of [...record.addedNodes, ...record.removedNodes]) {
        if (node.matches?.(watched) || node.querySelector?.(watched)) return sync();
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ["class", "style", "hidden", "data-bl-hidden"] });
  window.addEventListener?.("resize", sync);
  ctx.onDispose(ctx.config.onChange(update));
  ctx.onDispose(() => {
    observer.disconnect();
    decor?.dispose();
    window.removeEventListener?.("resize", sync);
    clearSize();
    left?.classList.remove("bc-brand-enabled");
    Vue.render(null, brand);
    brand.remove();
    actions.remove();
    picker.remove();
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", escape);
    delete root.dataset.bcSettings;
    style.remove();
    delete root.dataset.bcSearch;
    delete root.dataset.bcPill;
    delete root.dataset.bcHomeLayout;
  });
  Vue.render(Vue.h(() => [window.BiliComponents.IconTools.catTV(34), "BiliCat"]), brand);
  update();
  return sync;
}
