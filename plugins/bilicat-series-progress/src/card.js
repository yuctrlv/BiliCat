import { percent } from "./records.js";

const css = `
.bc-series {margin:10px 16px;border-radius:10px;background:var(--bc-soft,var(--graph_bg_thin,#8881));color:var(--bc-text,var(--text1,inherit));font-size:13px;overflow:hidden;--ink:var(--bc-accent,var(--brand_pink,#fb7299));--edge:var(--bc-line,var(--line_regular,#8884))}
.bc-series button {font:inherit;color:inherit;border:0;background:none;cursor:pointer;padding:0}
.bc-series button:hover,.bc-series [aria-current=true] {color:var(--ink)}
.bc-series button:disabled {opacity:.5;cursor:default}
.bc-series .bc-series-title {width:100%;height:38px;display:flex;align-items:center;padding:0 12px;font-weight:600}
.bc-series-title::after {content:"";margin:0 3px 3px auto;width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);transition:transform .2s}
.bc-series-title[aria-expanded=true]::after {transform:rotate(225deg);margin-bottom:-3px}
.bc-series [hidden] {display:none !important}
.bc-series article {overflow:hidden}
.bc-series article > div {padding:0 10px 10px}
.bc-series input[type=search] {font:inherit;color:inherit;background:var(--bc-surface,var(--bg1,transparent));border:1px solid var(--edge);box-sizing:border-box;border-radius:7px;padding:6px 9px;width:100%;user-select:text}
.bc-series nav,.bc-series-row {display:flex;gap:8px;align-items:center;padding:6px 0}
.bc-series nav {flex-wrap:wrap;color:var(--ink);font-size:12px}
.bc-series-list {overflow:auto;max-height:min(272px,32vh);overscroll-behavior:contain;scrollbar-width:thin}
.bc-series-row button {flex:1;min-width:0;text-align:left}
.bc-series-row span {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bc-series-row small {color:var(--bc-secondary,var(--text2,inherit));font-variant-numeric:tabular-nums}
.bc-series-row i {display:block;height:3px;margin-top:5px;border-radius:2px;background:linear-gradient(to right,var(--ink) var(--progress),var(--edge) var(--progress))}
.bc-series-row input {accent-color:var(--ink);cursor:pointer}
`;

function clock(seconds) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

export function createCard(select, mark, bookmark, expanded = false) {
  const card = document.createElement("section");
  card.className = "bc-series";
  card.innerHTML = `<style>${css}</style><button type="button" class="bc-series-title">分 P 进度</button>
    <article><div><input type="search" placeholder="筛选关键词 / 集号" aria-label="筛选关键词或集号">
    <nav><button></button><button>清除书签</button><button></button></nav><div class="bc-series-list"></div></div></article>`;
  const [title, add, clear, watched] = card.querySelectorAll("button");
  const body = card.querySelector("article"), search = card.querySelector("input");
  const list = card.querySelector(".bc-series-list");
  let series, records, ready;
  const get = item => records[series.id + "/" + item.cid];
  const current = () => series.list[series.index];
  let animation;
  title.setAttribute("aria-expanded", String(expanded));
  body.hidden = !expanded;
  title.onclick = event => {
    event.stopPropagation();
    const from = body.offsetHeight;
    animation?.cancel();
    expanded = !expanded;
    title.setAttribute("aria-expanded", String(expanded));
    body.inert = !expanded;
    if (expanded) {
      body.hidden = false;
      draw();
    }
    if (!body.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      body.hidden = !expanded;
      return;
    }
    // 连点时从当前高度反向过渡，收起结束再隐藏内容。
    const to = expanded ? body.scrollHeight : 0;
    const transition = body.animate({ height: [from + "px", to + "px"] },
      { duration: 200, easing: "ease", fill: "forwards" });
    animation = transition;
    transition.onfinish = () => {
      if (animation !== transition) return;
      body.hidden = !expanded;
      transition.cancel();
      animation = null;
    };
  };
  search.oninput = draw;
  search.onkeydown = event => event.stopPropagation();
  add.onclick = () => get(current())?.bookmark != null ? select(series.index) : bookmark();
  clear.onclick = () => bookmark(true);
  watched.onclick = () => mark(current(), !get(current())?.watched);
  function draw() {
    if (!expanded) return;
    const record = get(current());
    const pinned = record?.bookmark != null;
    add.textContent = pinned ? "定位到 " + clock(record.bookmark) : "＋定位书签";
    add.disabled = !ready;
    clear.hidden = !pinned;
    watched.textContent = record?.watched ? "撤销已看" : "标为已看";
    const q = search.value.trim().toLowerCase();
    const rows = document.createDocumentFragment();
    series.list.forEach((item, i) => {
      const label = [item.title, item.part || item.page?.part].filter(Boolean).join(" · ");
      if (q && !label.toLowerCase().includes(q) && !("p" + (i+1)).includes(q)) return;
      const value = get(item), progress = percent(value);
      const row = document.createElement("div");
      row.className = "bc-series-row";
      row.innerHTML = '<input type="checkbox"><button><span></span><i></i></button><small></small>';
      const check = row.firstElementChild, button = row.querySelector("button");
      check.checked = !!value?.watched;
      check.setAttribute("aria-label", "第 " + (i+1) + " 集已看");
      check.onchange = () => mark(item, check.checked);
      button.title = label;
      button.setAttribute("aria-current", String(i === series.index));
      button.firstElementChild.textContent = (i+1) + ". " + label;
      button.lastElementChild.style.setProperty("--progress", progress + "%");
      button.onclick = () => select(i);
      row.lastElementChild.textContent = (value?.bookmark != null ? "★ " : "") + progress + "%";
      rows.append(row);
    });
    if (!rows.firstChild) rows.append("未找到匹配的集数");
    list.replaceChildren(rows);
  }
  return {
    card,
    get expanded() { return expanded; },
    update(next, values, available) {
      if (series?.list === next.list && series.index === next.index && records === values && ready === available) return;
      series = next;
      records = values;
      ready = available;
      draw();
    },
  };
}
