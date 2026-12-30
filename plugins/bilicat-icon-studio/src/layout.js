import { oncePerFrame } from "./frame.js";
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
const floating = ".app_layout > .app_layout--content > .app_container > .fixed_buttons > .fixed_buttons--wrapper > .fixed_buttons--wrapper-btns";
const toolGaps = [11, 8, 5];
const styles = `
  .app_sidebar--settings[data-bc-tool-gap] > .settings-item.pb_xs:first-child {
    padding-bottom: 0 !important; margin-bottom: 10px !important;
  }
  ${toolGaps.map(gap => `
    .app_sidebar--settings[data-bc-tool-gap="${gap}"] > .settings-item:not(:first-child):not(:last-child) {
      margin-bottom: ${gap}px !important;
    }`).join("")}
  .bc-page-action {
    position: absolute; z-index: 2; transform: translate(-50%, -50%); -webkit-app-region: no-drag;
  }
  .bc-page-action[hidden] { display: none; }
  .bc-page-action, .bc-layout-picker > button {
    display: flex; flex-direction: column; align-items: center; justify-content: flex-start;
    margin: 0; padding: 0; border: 0; border-radius: 9px; cursor: pointer;
    min-width: 0; min-height: 0; box-sizing: border-box; white-space: nowrap; overflow: hidden;
    background: transparent; color: var(--text2); font: inherit;
  }
  .bc-page-action svg, .bc-layout-picker svg { flex: none; }
  .bc-page-action:hover { background: var(--graph_bg_regular); color: var(--brand_pink); }
  .bc-page-action:active svg { transform: scale(.9); }
  @media (prefers-reduced-motion: no-preference) {
    .bc-page-top { animation: bc-top-in .16s ease-out; }
    @keyframes bc-top-in { from { opacity: 0; } }
  }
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
    box-sizing: border-box; border-radius: 999px; transition: background-color .08s, border-color .08s !important;
  }
  ${header} .header_search--input .header_search--ipt { padding: 6px 12px; line-height: 18px; }
  ${header} .header_search--input:focus-within { border-color: var(--brand_pink); }
  ${header} .app_header--right-search :is(.search-panel,.search-panel-popover) {
    left: -1px !important; right: auto !important; width: calc(100% + 2px) !important;
    top: calc(100% + 6px); box-sizing: border-box; -webkit-app-region: no-drag;
  }
  /* 面板展开时客户端给背景加 no_drag。让 Electron 将空白拖动区的点击也送到页面。 */
  [data-bc-search]:has(.app_header--right-search:not([data-bc-dismissed]) .header_search--bg.no_drag)
    :is(.app_header--dragbar, .app_sidebar) {
    -webkit-app-region: no-drag !important;
  }
  ${header} [data-bc-dismissed] :is(.search-panel,.search-panel-popover) {
    display: none !important;
  }
  ${header} [data-bc-dismissed] .header_search--input:not(:focus-within) {
    border-color: transparent !important; transition: none !important;
  }
  [data-bc-search="default"] { --bc-search-width: 300px; }
  html[data-bc-search]:not([data-bc-search="default"]) .app_header--right-search { margin-right: auto; }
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
  .bc-layout-picker {
    position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
    z-index: 2; -webkit-app-region: no-drag;
  }
  .bc-layout-menu button {
    display: flex; align-items: center; gap: 7px; cursor: pointer; font: inherit; font-size: 13px;
    border: 0; border-radius: 9px; padding: 8px 12px; color: var(--text1); background: transparent;
  }
  .bc-layout-picker svg { color: var(--brand_pink); }
  .bc-layout-menu {
    position: fixed; z-index: 2147483647; -webkit-app-region: no-drag;
    box-sizing: border-box; width: min(178px, 100vw - 16px); max-height: calc(100vh - 16px);
    overflow: auto; padding: 6px; border-radius: 14px;
    background: var(--bg1_float,var(--bg1)); border: 1px solid var(--line_regular); box-shadow: 0 8px 28px #0002;
  }
  .bc-layout-menu[hidden], .bc-layout-picker[hidden] { display: none; }
  .bc-layout-menu button { width: 100%; box-sizing: border-box; }
  .bc-layout-picker button:is(:hover,[aria-expanded=true]), .bc-layout-menu button:is(:hover,[aria-pressed=true]) {
    background: var(--brand_pink_thin); color: var(--brand_pink);
  }
  .bc-layout-menu [aria-pressed=true]::after { content: "✓"; margin-left: auto; }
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
  trigger.innerHTML = '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" aria-hidden="true"><rect x="5" y="5" width="7" height="7" rx="1.5"/><rect x="16" y="5" width="7" height="7" rx="1.5"/><rect x="5" y="16" width="7" height="7" rx="1.5"/><rect x="16" y="16" width="7" height="7" rx="1.5"/></svg>';
  const caption = document.createElement("span");
  trigger.append(caption);
  function positionMenu() {
    if (menu.hidden) return;
    const side = picker.parentNode.getBoundingClientRect();
    const button = trigger.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(side.right + 8, window.innerWidth - menu.offsetWidth - 8)) + "px";
    menu.style.top = Math.max(8, Math.min(button.top + (button.height - menu.offsetHeight) / 2,
      window.innerHeight - menu.offsetHeight - 8)) + "px";
  }
  function toggle(open) {
    menu.hidden = !open;
    if (open) positionMenu();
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
  const outside = e => { if (!menu.hidden && !picker.contains(e.target) && !menu.contains(e.target)) toggle(false); };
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
  // 客户端面板由焦点和悬停共同控制，blur 延迟 200ms 才清焦点。
  let pressed, dismissed;
  function hidePanel(host) {
    if (host.hasAttribute("data-bc-dismissed")) return;
    host.setAttribute("data-bc-dismissed", "");
    dismissed = host;
    host.querySelector(".header_search--input")?.dispatchEvent(new Event("mouseleave"));
  }
  function dismissSearch() {
    if (!root.dataset.bcSearch) return;
    const host = document.querySelector(".app_header--right-search");
    if (!host || host.hasAttribute("data-bc-dismissed")) return;
    const input = host.querySelector(".header_search--input input");
    if (document.activeElement !== input && !host.classList.contains("search_active") &&
        !host.querySelector(".search-panel,.search-panel-popover")) return;
    hidePanel(host);
    input?.blur();
  }
  function keydown(event) {
    if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229) dismissSearch();
  }
  function pointer(event) {
    const inside = event.target.closest?.(".header_search--input,.search-panel,.search-panel-popover");
    if (event.type !== "click") pressed = inside;
    if (!inside) dismissSearch();
  }
  function release() { pressed = null; }
  function focus(event) {
    const host = event.target.closest?.(".app_header--right-search");
    if (!host || !root.dataset.bcSearch) return;
    if (event.type === "focusin") {
      host.removeAttribute("data-bc-dismissed");
    } else if (!host.contains(event.relatedTarget || null) && !(pressed && host.contains(pressed))) {
      hidePanel(host);
    }
  }
  const events = { pointerdown: pointer, mousedown: pointer, click: pointer, keydown, pointerup: release, mouseup: release, pointercancel: release, focusin: focus, focusout: focus };
  const frame = document.defaultView ?? document;
  const capture = { capture: true };
  for (const [type, fn] of Object.entries(events)) frame.addEventListener(type, fn, capture);
  ctx.onDispose(() => {
    for (const [type, fn] of Object.entries(events)) frame.removeEventListener(type, fn, capture);
    dismissed?.removeAttribute("data-bc-dismissed");
  });
  const hideFloating = document.createElement("style");
  hideFloating.textContent = `${floating} { display: none !important; }`;
  let active = window.__bilicatPageActionsActive !== false;
  function pageButton(name, label, path) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bc-page-action bc-page-" + name;
    button.title = label;
    button.innerHTML = `<svg viewBox="0 0 28 28" fill="none" stroke="currentColor"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg><span>${label}</span>`;
    return button;
  }
  const refresh = pageButton("refresh", "刷新", "M22 11a8.5 8.5 0 1 0 0 6M22 5v6h-6");
  const toTop = pageButton("top", "回顶部", "M5 5h18M14 23V10m-6 6 6-6 6 6");
  const buttonChanges = new MutationObserver(records => {
    if (records.some(record => !record.target.closest?.(".icon-playing"))) schedule();
  });
  function syncButtons(side) {
    buttonChanges.disconnect();
    const enabled = active && ctx.config.get("sidebar-page-actions");
    const group = enabled && side ? document.querySelector(floating) : null;
    if (group) buttonChanges.observe(group, { childList: true, subtree: true, attributeFilter: ["title"] });
    // 新版把听视频、发布动态和刷新都包在同款提示框里，只有刷新有这组标记。
    const icon = group?.querySelector('.fixed-button-tip--trigger > button.vui_button:not(.fixed-player-btn) > svg.pe_none');
    const reload = group?.querySelector('button[title="刷新页面"]') ??
      (icon?.parentNode.querySelector('[data-tp="fixedBtn"]') && icon.parentNode);
    // 原生按钮由滚动阈值控制，复用其动画和滚动容器选择逻辑。
    for (const [button, target] of [[refresh, reload], [toTop, group?.querySelector('button[title="回到顶部"]')]]) {
      button.onclick = target ? () => target.click() : null;
      if (!target) button.remove();
      else if (button.parentNode !== side) side.append(button);
    }
  }
  function activityChanged() {
    active = window.__bilicatPageActionsActive !== false;
    sync();
  }
  document.addEventListener("bilicat:page-actions-active", activityChanged);
  let compactSettings;
  function restoreSettings() {
    compactSettings?.removeAttribute("data-bc-tool-gap");
    compactSettings = null;
  }
  function fitTools(settings, requiredTop, count) {
    compactSettings = settings;
    // 先只收紧头像下的 5px 内边距和 15px 外边距，再按实际位置逐档收紧工具。
    let bestGap, bestTop, bestCount = -1;
    for (const gap of ["avatar", ...toolGaps]) {
      settings.dataset.bcToolGap = gap;
      const top = visibleRect(settings.firstElementChild)?.top;
      if (top == null) break;
      let fits = count;
      while (fits && top < requiredTop(fits)) fits--;
      if (fits === count) return top;
      if (fits > bestCount) {
        bestGap = gap;
        bestTop = top;
        bestCount = fits;
      }
    }
    // 放不下整组时，只为能保留的按钮收紧间距。
    if (bestGap) settings.dataset.bcToolGap = bestGap;
    else restoreSettings();
    return bestTop;
  }
  let observed = new Set();
  function measure() {
    restoreSettings();
    const tabsLeft = left && left.getBoundingClientRect().right + 14 + "px";
    const bar = document.querySelector(".app_header--wrapper");
    const controls = bar?.querySelector(".app_header--right");
    const host = bar?.querySelector(".app_header--left");
    const buttons = controls?.querySelector(".app_header--right-btns");
    // 固定标签栏不参与 flex 排版，外壳宽度也不是实际标签宽度。
    const tabs = root.dataset.bcSearch ? [
      ...document.querySelectorAll(".header_slot .vui_tabs--nav-item"),
      ...(bar?.querySelector(".app_header--center")?.querySelectorAll("*") ?? []),
    ] : [];
    const side = picker.parentNode ?? refresh.parentNode ?? toTop.parentNode;
    const pages = side?.querySelector(".app_sidebar--pages-wrap");
    const settings = side?.querySelector(".app_sidebar--settings");
    const next = new Set([host, controls, buttons, side, pages, settings, ...tabs].filter(Boolean));
    for (const node of observed) if (!next.has(node)) sizes.unobserve?.(node);
    for (const node of next) if (!observed.has(node)) sizes.observe(node);
    observed = next;
    const row = visibleRect(controls);
    const limit = visibleRect(buttons)?.left;
    let edge = visibleRect(host)?.right ?? 0;
    for (const tab of tabs) edge = Math.max(edge, visibleRect(tab)?.right ?? 0);
    if (side) {
      const bounds = visibleRect(side);
      // 列表容器可能撑满余下空间，以实际可见图标为准。
      const items = group => Array.from(group?.children ?? [], visibleRect).filter(Boolean);
      const rows = Array.from(pages?.children ?? [], node => ({ node, rect: visibleRect(node) }))
        .filter(row => row.rect);
      const last = rows.at(-1);
      const previous = rows.at(-2);
      let bottom = items(settings)[0]?.top ?? visibleRect(settings)?.top;
      if (bounds && last && bottom != null) {
        const { node: reference, rect } = last;
        const step = previous ? rect.top - previous.rect.top : rect.height + 20;
        const icon = Array.from(reference.querySelectorAll("svg,img")).find(node => visibleRect(node));
        const label = reference.querySelector(".b_text");
        const image = visibleRect(icon);
        const text = visibleRect(label);
        const font = label && window.getComputedStyle(label);
        const gap = image && text ? text.top - image.bottom : 4.5;
        // 统一用 28 单位画布，按原图的 viewBox 换算线宽。
        const stroke = icon?.getAttribute("stroke") && parseFloat(window.getComputedStyle(icon).strokeWidth);
        const weight = stroke ? stroke * 28 / (icon.viewBox?.baseVal.width || 28) : 1.9;
        const stack = [picker, refresh, toTop].filter(node => node.parentNode === side);
        const requiredTop = count => rect.bottom + count * step + 14;
        if (stack.some(node => node !== picker) && settings?.firstElementChild?.matches(".settings-item.pb_xs")) {
          bottom = fitTools(settings, requiredTop, stack.length) ?? bottom;
        }
        stack.forEach((node, i) => {
          node.hidden = step < rect.height || requiredTop(i + 1) > bottom;
        });
        const parent = stack[0].offsetParent;
        const origin = parent?.getBoundingClientRect() ?? bounds;
        const centerX = rect.width <= bounds.width && rect.left != null ?
          rect.left + rect.width / 2 : bounds.left + bounds.width / 2;
        const x = centerX - origin.left - (parent?.clientLeft || 0) + (parent?.scrollLeft || 0);
        const y = origin.top + (parent?.clientTop || 0) - (parent?.scrollTop || 0);
        stack.forEach((node, index) => {
          if (node.hidden) return;
          const button = node === picker ? trigger : node;
          Object.assign(button.style, {
            width: Math.min(rect.width, bounds.width) + "px", height: rect.height + "px",
            fontFamily: font?.fontFamily || "inherit", fontWeight: font?.fontWeight || "inherit",
            fontSize: font?.fontSize || "12px", lineHeight: font?.lineHeight || "16.2px", gap: gap + "px",
          });
          const svg = button.querySelector("svg");
          svg.style.width = (image?.width ?? 26) + "px";
          svg.style.height = (image?.height ?? 26) + "px";
          svg.setAttribute("stroke-width", String(weight));
          node.style.left = x + "px";
          node.style.top = rect.bottom - rect.height / 2 + (index + 1) * step - y + "px";
        });
        if (picker.hidden) toggle(false);
      } else {
        for (const node of [picker, refresh, toTop]) node.hidden = true;
        toggle(false);
      }
      positionMenu();
    }
    if ([refresh, toTop].some(button => button.isConnected && !button.hidden)) {
      if (!hideFloating.isConnected) document.head.append(hideFloating);
    } else hideFloating.remove();
    if (tabsLeft) root.style.setProperty("--bc-tabs-left", tabsLeft);
    if (!root.dataset.bcSearch || !row || limit == null) {
      clearSearch();
      return;
    }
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
  const schedule = oncePerFrame(ctx, sync);
  const sizes = new ResizeObserver(schedule);
  function clearSize() {
    sizes.disconnect();
    clearSearch();
    root.style?.removeProperty("--bc-tabs-left");
  }
  function sync() {
    const bar = document.querySelector(".app_header--wrapper");
    const host = bar?.querySelector(".app_header--left");
    // 只跟踪顶栏和侧栏的属性，视频进度、设置项和搜索联想的样式无需重算布局。
    attributes.disconnect();
    for (const node of document.querySelectorAll(".app_header--wrapper,.header_slot,.app_sidebar,.app_settings,.home_recommends")) {
      attributes.observe(node, {
        subtree: !node.matches(".app_settings,.home_recommends"),
        attributeFilter: ["class", "style", "hidden", "data-bl-hidden"],
      });
    }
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
    const settings = /^#\/page\/settings(?:[/?#]|$)/.test(location.hash)
      || document.querySelector(".app_settings")?.checkVisibility?.({ checkVisibilityCSS: true });
    if (settings) root.dataset.bcSettings = "";
    else delete root.dataset.bcSettings;
    const feed = /^#\/page\/home(?:\/recommends)?(?:[?#]|$)/.test(location.hash)
      && !settings && document.querySelector(".home_recommends");
    const input = controls?.querySelector(".app_header--right-search");
    const sidebar = document.querySelector(".app_sidebar");
    syncButtons(sidebar);
    const side = feed && sidebar;
    if (side) {
      if (picker.parentNode !== side) {
        toggle(false);
        side.append(picker);
        document.body.append(menu);
      }
    } else if (picker.parentNode) {
      toggle(false);
      picker.remove();
      menu.remove();
    }
    const active = !settings && input && (search || "default");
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
    caption.textContent = ({ default: "默认", "list-1": "单列", "list-2": "双列" })[current] || current.slice(-1) + "列";
    for (const { item, mode } of choices) item.setAttribute("aria-pressed", String(mode === current));
    if (search) root.dataset.bcPill = "";
    else delete root.dataset.bcPill;
    if (layout !== "default" && Object.hasOwn(homeLayouts, layout)) root.dataset.bcHomeLayout = layout;
    else delete root.dataset.bcHomeLayout;
    sync();
  }
  const watched = ".fixed_buttons, .fixed_buttons--wrapper-btns, .app_header--wrapper, .header_slot, .app_settings, .home_recommends, .app_sidebar, .app_sidebar--pages-wrap, .app_sidebar--settings";
  function changedLayout(records) {
    for (const record of records) {
      if (record.attributeName === "data-bc-tool-gap") continue;
      if (record.target.closest?.(".app_header--right-search,.bc-layout-picker,.bc-header-quick-actions")) continue;
      if (record.target.closest?.(".app_header--wrapper, .header_slot") ||
          record.target.matches?.(".app_settings, .home_recommends") ||
          record.target.closest?.(".app_sidebar--pages-wrap, .app_sidebar--settings")) return schedule();
      if (record.type === "attributes" || record.target.closest?.(".app_settings")) continue;
      for (const node of [...record.addedNodes, ...record.removedNodes]) {
        if (node.matches?.(watched) || node.querySelector?.(watched)) return schedule();
      }
    }
  }
  const attributes = new MutationObserver(changedLayout);
  const observer = new MutationObserver(changedLayout);
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener?.("resize", schedule);
  ctx.onDispose(ctx.config.onChange(update));
  ctx.onDispose(() => {
    observer.disconnect();
    attributes.disconnect();
    document.removeEventListener("bilicat:page-actions-active", activityChanged);
    buttonChanges.disconnect();
    restoreSettings();
    hideFloating.remove();
    refresh.remove();
    toTop.remove();
    decor?.dispose();
    window.removeEventListener?.("resize", schedule);
    clearSize();
    left?.classList.remove("bc-brand-enabled");
    Vue.render(null, brand);
    brand.remove();
    actions.remove();
    picker.remove();
    menu.remove();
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
