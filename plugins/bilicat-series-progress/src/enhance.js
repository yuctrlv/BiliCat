import { percent } from "./records.js";
import { toolbar } from "./bookmarks.js";

const css = `
.bc-sp-bar,[data-bc-sp] {--sp-ink:var(--bc-accent,var(--brand_pink,#fb7299));--sp-soft:var(--graph_bg_thick,#8882);--sp-tint:rgba(251,114,153,.12)}
.bc-sp-bar {padding:0 14px 9px;font-size:12px;line-height:18px;color:var(--text2,inherit)}
.bc-sp-bar [hidden] {display:none!important}
.bc-sp-actions,.bc-sp-list,.bc-sp-editor {display:flex;align-items:center;gap:6px}
.bc-sp-bar button,button.bc-sp-check {border:none;cursor:pointer;color:inherit;background:none;font:inherit;white-space:nowrap;padding:0}
.bc-sp-actions button,.bc-sp-editor button,.bc-sp-chip {background:var(--sp-soft);border-radius:14px;padding:3px 9px}
.bc-sp-bar .bc-sp-add,.bc-sp-bar button[aria-pressed=true],button.bc-sp-check:is(:hover,[aria-pressed=true]) {color:var(--sp-ink);background-color:var(--sp-tint,var(--sp-soft))}
.bc-sp-bar button:hover {color:var(--sp-ink);box-shadow:inset 0 0 0 1px currentColor;border-radius:14px}
.bc-sp-bar button:disabled {opacity:.5;cursor:default;box-shadow:none}
.bc-sp-bar .bc-sp-fold {margin-left:auto;background:none}
.bc-sp-list {flex-wrap:wrap;max-height:114px;overflow:auto;scrollbar-width:thin}
.bc-sp-list:not(:empty),.bc-sp-editor {margin-top:7px}
.bc-sp-chip {display:inline-flex;align-items:center;max-width:100%;padding:0;overflow:hidden}
.bc-sp-chip .bc-sp-jump {padding:3px 6px 3px 9px;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums;color:var(--text1,inherit)}
.bc-sp-chip :is(.bc-sp-edit,.bc-sp-delete) {width:21px;flex:none;font-size:14px}
.bc-sp-delete {opacity:0}
.bc-sp-chip:is(:hover,:focus-within) .bc-sp-delete {opacity:1}
.bc-sp-editor .bc-sp-note {min-width:0;flex:1;border-radius:12px;font:inherit;background:var(--bg1,transparent);color:var(--text1,inherit);padding:3px 9px;border:1px solid var(--sp-ink);user-select:text}
[data-bc-sp] {position:relative;overflow:hidden}
[data-bc-sp=season] {border-radius:2px}
/* 客户端和主题插件把悬停画成播放态。只覆盖已增强列表，保留原生播放样式。 */
.app_sections--area .bc-sp-bar ~ .video-section-content-list .video-pages-card__info:hover,
[data-bc-sp=season].video-episode-card:hover > .video-episode-card__info:not(.video-episode-card__info-playing),
.app_ugc--page .cur-list .list-box li[data-bc-sp]:hover:not(.on) {background:transparent!important}
.app_sections--area .bc-sp-bar ~ .video-section-content-list .video-pages-card__info-title,
[data-bc-sp=season]:hover > .video-episode-card__info:not(.video-episode-card__info-playing) .video-episode-card__info-title,
.app_ugc--page .cur-list li[data-bc-sp]:hover:not(.on,.watched) {color:var(--text1,inherit)}
[data-bc-sp=list] > .clickitem,[data-bc-sp=season] .video-episode-card__info-duration {margin-right:26px}
[data-bc-sp] .duration,[data-bc-sp] .video-episode-card__info-duration {flex:none}
.bc-sp-track {position:absolute;pointer-events:none;bottom:0;left:0;right:0;height:2px;background:var(--line_regular,#8883)}
.bc-sp-track::before {content:"";display:block;width:var(--played);height:100%;background:var(--sp-ink);background-image:linear-gradient(90deg,#fff5,#fff0)}
button.bc-sp-check {position:absolute;top:50%;transform:translateY(-50%);right:9px;width:19px;height:19px;border-radius:7px;font:600 12px/19px sans-serif;color:var(--text3,#999);box-shadow:inset 0 0 0 1px var(--line_regular,#8885)}
[data-bc-sp=grid] .bc-sp-check {top:2px;right:2px;transform:none;width:16px;height:16px;line-height:16px}
`;

// 合集只渲染选中的分组，折叠的分 P 仍在 DOM 中。
function entries(root, series, season) {
  if (!season) return series.pages?.length ? series.pages : series.list;
  const sections = series.sections;
  if (!sections?.length) return series.list;
  const tabs = [...root.querySelectorAll(".video-section-tabs .video-section-tab")];
  const index = sections.length === 1 ? 0 : tabs.findIndex(tab => tab.classList.contains("active"));
  return sections[index]?.episodes?.flatMap(item => item.pages?.length > 1 ? item.pages : item) || [];
}

function decorate(row, kind, save) {
  const track = document.createElement("span");
  track.className = "bc-sp-track";
  const button = document.createElement("button");
  button.className = "bc-sp-check";
  button.type = "button";
  button.textContent = "✓";
  row.setAttribute("data-bc-sp", kind);
  row.append(track, button);
  let target, checked, progress;
  button.onclick = event => {
    event.stopPropagation();
    event.preventDefault();
    save(target, { watched: !checked });
  };
  return {
    track, button,
    update(item, value) {
      target = item;
      if (checked === !!value?.watched && progress === percent(value)) return;
      checked = !!value?.watched;
      progress = percent(value);
      track.style.setProperty("--played", progress + "%");
      button.setAttribute("aria-pressed", String(checked));
      button.title = progress + "% · " + (checked ? "撤销已看" : "标为已看");
      button.setAttribute("aria-label", button.title);
    },
    remove() {
      row.removeAttribute("data-bc-sp");
      track.remove();
      button.remove();
    },
  };
}

export function enhance(save, jump, position) {
  const style = document.createElement("style");
  style.textContent = css;
  const controls = toolbar(save, jump, position);
  const rows = new Map();
  function dispose() {
    for (const entry of rows.values()) entry.remove();
    rows.clear();
    controls.bar.remove();
    style.remove();
  }
  function update(series, record, ready) {
    const host = document.querySelector(".ugc_right--area");
    const list = host?.querySelector(".app_sections--area .video-section-content-list, .app_ugc--page .cur-list");
    if (!list) return dispose();
    const season = list.matches(".video-section-content-list");
    const root = list.closest(".app_sections--area,.app_ugc--page");
    const items = entries(root, series, season);
    const nodes = list.querySelectorAll(season ? ".video-episode-card" : ".list-box > li,.module-box > li");
    // Vue 换组时可能先替换数据，再替换行。数量不符时不猜测对应关系。
    if (!nodes.length || nodes.length !== items.length) return dispose();
    if (!style.isConnected) document.head.append(style);
    const anchor = list.previousElementSibling?.matches(".bc-episode-search") ? list.previousElementSibling : list;
    if (controls.bar.nextElementSibling !== anchor) anchor.before(controls.bar);
    controls.update(series.list[series.index], record(series.list[series.index]), ready);
    const keep = new Set(nodes);
    for (const [node, entry] of rows) {
      if (keep.has(node) && entry.track.parentNode === node && entry.button.parentNode === node) continue;
      entry.remove();
      rows.delete(node);
    }
    nodes.forEach((node, i) => {
      if (!rows.has(node)) {
        const kind = season ? "season" : node.parentNode.matches(".module-box") ? "grid" : "list";
        rows.set(node, decorate(node, kind, save));
      }
      rows.get(node).update(items[i], record(items[i]));
    });
  }
  return { update, dispose };
}
