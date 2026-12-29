export const lists = ".app_sections--area .video-section-content-list, .app_ugc--page .cur-list";

export function mountSearch(list, pages) {
  const doc = list.ownerDocument;
  const bar = doc.createElement("div");
  bar.className = "bc-episode-search";
  bar.innerHTML = `<input type="text" placeholder="筛选合集 / 分 P…" aria-label="筛选合集 / 分 P">
    <span aria-live="polite"></span><button type="button" aria-label="清空筛选" title="清空">×</button>`;
  const input = bar.querySelector("input");
  const count = bar.querySelector("span");
  const clear = bar.querySelector("button");
  const style = doc.createElement("style");
  style.textContent = `
    .bc-episode-search { display:flex; align-items:center; gap:6px; padding:0 8px 0 12px; height:30px;
      margin:8px 12px; border-radius:15px; background:var(--bg1,#202124); color:var(--text2,#aaa);
      font-size:12px; box-shadow:inset 0 0 0 1px var(--line_regular,#8885); -webkit-app-region:no-drag }
    .bc-episode-search:focus-within { box-shadow:inset 0 0 0 1px var(--brand_pink,#fb7299) }
    .bc-episode-search input, .bc-episode-search button { color:inherit; background:none; border:0; padding:0; font:inherit }
    .bc-episode-search input { flex:1; min-width:0; outline:none; color:var(--text1,inherit); user-select:text }
    .bc-episode-search button { cursor:pointer; width:20px; font-size:16px }
    .bc-episode-search button:disabled { visibility:hidden }
    [data-bc-episode="hide"] { display:none !important }
    [data-bc-episode="expand"] { display:block !important }
  `;
  const marked = new Set();
  const groups = new Set();
  let entries = [], composing = false, previousScroll;
  function restore() {
    for (const node of marked) node.removeAttribute("data-bc-episode");
    marked.clear();
  }
  function mark(node, value) {
    node.setAttribute("data-bc-episode", value);
    marked.add(node);
  }
  function apply() {
    restore();
    const term = input.value.trim().toLowerCase();
    const visible = new Set();
    let matches = 0;
    for (const { node, title, group } of entries) {
      if (title.includes(term)) {
        matches++;
        if (group) visible.add(group);
      } else mark(node, "hide");
    }
    // 仅在筛选期间展开匹配分 P，不改 Vue 保存的折叠状态。
    if (term) for (const group of groups) {
      if (!visible.has(group)) mark(group, "hide");
      else {
        const parts = group.querySelector(".video-pages-card__list");
        if (parts) mark(parts, "expand");
      }
    }
    count.textContent = matches + "/" + entries.length;
    clear.disabled = !input.value;
  }
  function refresh(reset = false) {
    if (reset) {
      previousScroll = undefined;
      composing = false;
      input.value = "";
    }
    const season = list.matches(".video-section-content-list");
    const nodes = list.querySelectorAll(season ? ".video-episode-card" : ".list-box > li, .module-box > li");
    if (nodes.length < 5) {
      unmount();
      return;
    }
    groups.clear();
    const parts = list.querySelector(".module-box") ? pages() : null;
    entries = [...nodes].map((node, index) => {
      const group = node.closest(".video-pages-card");
      if (group) groups.add(group);
      const parent = group?.querySelector(".video-pages-card__info-title")?.textContent || "";
      const part = node.querySelector(".video-episode-card__info-title, .part")?.textContent
        ?? (node.textContent + " " + (parts?.[index]?.part ?? ""));
      return { node, title: (parent + " " + part).toLowerCase(), group };
    });
    if (!bar.isConnected) {
      for (const name of keyboard) win.addEventListener(name, shield, true);
    }
    if (bar.nextElementSibling !== list) list.before(bar);
    if (!style.isConnected) doc.head.append(style);
    apply();
  }
  function restoreScroll() {
    if (previousScroll != null) list.scrollTop = previousScroll;
    previousScroll = undefined;
  }
  function type(event) {
    if (event.isComposing || composing) return;
    if (input.value && previousScroll == null) previousScroll = list.scrollTop;
    apply();
    if (input.value) list.scrollTop = 0;
    else restoreScroll();
  }
  input.addEventListener("input", type);
  function begin() { composing = true; }
  function end(event) { composing = false; type(event); }
  input.addEventListener("compositionstart", begin);
  input.addEventListener("compositionend", end);
  // 保留浏览器编辑、选字等默认操作，截断播放器和全局快捷键。
  const keyboard = ["keydown", "keypress", "keyup"];
  const win = window;
  function shield(event) {
    if (event.target === input || doc.activeElement === input) event.stopImmediatePropagation();
  }
  for (const name of keyboard) input.addEventListener(name, shield);
  function unmount() {
    for (const name of keyboard) win.removeEventListener(name, shield, true);
    input.value = "";
    composing = false;
    entries = [];
    groups.clear();
    restore();
    restoreScroll();
    bar.remove();
    style.remove();
  }
  clear.onclick = () => {
    composing = false;
    input.value = "";
    apply();
    restoreScroll();
    input.focus();
  };
  refresh();
  return {
    refresh,
    dispose() {
      unmount();
      for (const name of keyboard) input.removeEventListener(name, shield);
      input.removeEventListener("input", type);
      input.removeEventListener("compositionstart", begin);
      input.removeEventListener("compositionend", end);
      clear.onclick = null;
    },
  };
}
