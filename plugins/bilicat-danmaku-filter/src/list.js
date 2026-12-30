import { videoKey } from "./rules.js";

const height = 34;
const css = `
  .bc-dm-list { margin: 10px 16px; border-radius: 10px; background: var(--bc-soft,var(--graph_bg_thin,#8881)); color: var(--bc-text,var(--text1,inherit)); font-size: 13px; overflow: hidden; }
  .bc-dm-list button { font: inherit; color: inherit; background: none; border: none; cursor: pointer; padding: 0; }
  .bc-dm-list .bc-dm-title { display: flex; align-items: center; gap: 8px; width: 100%; padding: 0 12px; height: 38px; font-weight: 600; }
  .bc-dm-title::after { content: ""; margin: 0 3px 3px auto; width: 6px; height: 6px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); transition: transform .2s; }
  .bc-dm-title[aria-expanded=true]::after { transform: rotate(225deg); margin-bottom: -3px; }
  .bc-dm-list small, .bc-dm-list time { color: var(--bc-secondary,var(--text2,inherit)); font-size: 12px; font-weight: 400; font-variant-numeric: tabular-nums; }
  .bc-dm-body { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .2s ease; }
  .bc-dm-title[aria-expanded=true] + .bc-dm-body { grid-template-rows: 1fr; }
  .bc-dm-body > div { min-height: 0; overflow: hidden; }
  .bc-dm-list input { box-sizing: border-box; width: calc(100% - 20px); margin: 0 10px 6px; padding: 6px 9px; background: var(--bc-surface,var(--bg1,transparent)); border: 1px solid var(--bc-line,var(--line_regular,#8884)); border-radius: 7px; font: inherit; color: inherit; user-select: text; }
  .bc-dm-scroll { overflow: auto; max-height: min(272px,32vh); scrollbar-width: thin; overscroll-behavior: contain; }
  .bc-dm-scroll > div { position: relative; }
  .bc-dm-row { display: flex; align-items: center; position: absolute; inset-inline: 10px; height: ${height}px; gap: 6px; }
  .bc-dm-row button:first-child { display: flex; flex: 1; min-width: 0; align-items: center; gap: 10px; height: 100%; }
  .bc-dm-row span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bc-dm-row button:last-child { opacity: 0; font-size: 12px; }
  .bc-dm-row:is(:hover,:focus-within) button:last-child { opacity: 1; }
  .bc-dm-list button:is(:hover,:focus-visible) { color: var(--bc-accent,var(--brand_pink,#ff6699)); }
  .bc-dm-scroll p { text-align: center; padding: 10px; }
`;

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function timestamp(seconds) {
  const pad = n => String(Math.floor(n)).padStart(2, "0");
  return pad(seconds / 60) + ":" + pad(seconds % 60);
}

export function createList(block) {
  const card = document.createElement("section");
  card.className = "bc-dm-list";
  card.innerHTML = `<button type="button" class="bc-dm-title" aria-expanded="false">弹幕列表<small></small></button>
    <div class="bc-dm-body" inert><div>
      <input type="search" placeholder="搜索弹幕" aria-label="搜索弹幕">
      <div class="bc-dm-scroll"><div></div></div>
    </div></div>`;
  card.append(element("style", css));
  const title = card.querySelector("button"), count = card.querySelector("small");
  const body = card.querySelector(".bc-dm-body"), input = card.querySelector("input");
  const scroll = card.querySelector(".bc-dm-scroll"), canvas = scroll.firstElementChild;
  let id, cid, source, length, first, last, open = false, disposed = false;
  let filter;
  let items = [], results = [], start = -1;

  function current() {
    const player = window.biliPlayer;
    try { return !disposed && videoKey(player) === id && player.getManifest().cid === cid; }
    catch { return false; }
  }
  function row(dm, index) {
    const line = document.createElement("div");
    line.className = "bc-dm-row";
    line.style.top = index * height + "px";
    const seek = document.createElement("button"), mute = element("button", "屏蔽");
    seek.type = mute.type = "button";
    seek.title = dm.text;
    seek.append(element("time", timestamp(dm.stime)), element("span", dm.text));
    seek.onclick = () => {
      if (!current()) return;
      const media = document.querySelector(".bpx-player-video-wrap :is(video,bwp-video)") || document.querySelector("video,bwp-video");
      if (media) media.currentTime = dm.stime;
    };
    mute.title = "仅本视频屏蔽此句";
    mute.onclick = async () => {
      if (!current()) return;
      mute.disabled = true;
      try { await block(id, dm.text.trim()); }
      finally { mute.disabled = false; }
    };
    line.append(seek, mute);
    return line;
  }
  function render() {
    if (!open || disposed) return;
    const offset = Math.max(0, Math.floor((scroll.scrollTop || 0) / height) - 3);
    if (start === offset) return;
    start = offset;
    // 视口最多 8 行，上下预留缓冲区。
    canvas.style.height = results.length * height + "px";
    if (!results.length) {
      canvas.style.height = "auto";
      canvas.replaceChildren(element("p", items.length ? "没有匹配的弹幕" : "暂无已加载的弹幕"));
    } else canvas.replaceChildren(...results.slice(start, start + 16).map((dm, i) => row(dm, start + i)));
  }
  function search(reset) {
    if (reset) scroll.scrollTop = 0;
    const query = input.value.trim().toLowerCase();
    results = query ? items.filter(dm => dm.text.toLowerCase().includes(query)) : items;
    count.textContent = (query ? results.length + " / " : "") + items.length;
    start = -1;
    render();
  }
  title.onclick = () => {
    open = !open;
    title.setAttribute("aria-expanded", String(open));
    body.toggleAttribute("inert", !open);
    if (open) search(false);
  };
  input.oninput = () => search(true);
  scroll.onscroll = render;
  const stop = event => event.stopPropagation();
  const events = ["click", "keydown", "keyup", "keypress", "pointerdown"];
  for (const type of events) card.addEventListener(type, stop);
  return {
    update(host, key, part, data, matches) {
      if (card.parentNode !== host) host.prepend(card);
      const changed = id !== key || cid !== part;
      const array = Array.isArray(data) ? data : null;
      if (!changed && filter === matches && source === array && length === array?.length && first === array?.[0] && last === array?.at(-1)) return;
      id = key;
      cid = part;
      filter = matches;
      source = array;
      length = array?.length;
      first = array?.[0];
      last = array?.at(-1);
      if (changed) input.value = "";
      // 换 P 时旧分段可能尚未清空。仅排序副本，保持播放器的数组顺序。
      items = (array || []).filter(dm => {
        const oid = dm?.oid ?? dm?.modeInfo?.cid;
        return (oid == null || String(oid) === String(cid)) && typeof dm?.text === "string"
          && dm.text.trim() && Number.isFinite(dm.stime) && dm.stime >= 0 && !matches(dm.text);
      }).sort((a, b) => a.stime - b.stime);
      search(changed);
    },
    remove() {
      disposed = true;
      for (const type of events) card.removeEventListener(type, stop);
      title.onclick = input.oninput = scroll.onscroll = null;
      canvas.replaceChildren();
      card.remove();
    },
  };
}
