import { readWatched, watchStorage, isBvid } from "../watched.js";

const item = ".app_home--video-item";
const row = ".home_recommends .app_home--video.row:not(.p_absolute)";
const keys = ["hide-live", "hide-charge", "mark-watched", "filter-short", "minimum-duration"];
export const durations = [30, 60, 120, 180, 300];

function seconds(text) {
  if (!/^(?:\d{2}:[0-5]\d|\d{1,2}:[0-5]\d:[0-5]\d)$/.test(text)) return;
  return text.split(":").reduce((value, part) => value * 60 + Number(part), 0);
}

function classify(card, settings, watched) {
  if (!card.parentElement?.matches(row)) return;
  if (card.querySelector(".bili-live-card")) return settings["hide-live"] && "hidden";
  const video = card.querySelector(".bili-video-card");
  if (!video) return;
  const info = video.__vueParentComponent?.props?.info;
  if (info?.goto === "live" || info?.cardType === "live") return settings["hide-live"] && "hidden";
  // 抢先看与充电专属共用图标，优先用原始类型区分。
  if (settings["hide-charge"] && (info?.elec_arc_type != null ? info.elec_arc_type === 1 :
    video.querySelector(".bili-video-card__icon-charge")?.textContent.trim() === "充电专属")) return "hidden";
  if (info?.isAd || (info?.cardType && info.cardType !== "video") || (info?.goto && info.goto !== "av")
    || video.querySelector(".bili-video-card__stats__ad-icon")) return;
  const href = video.querySelector('a[href*="/video/BV"]')?.getAttribute("href");
  const bv = info?.bvid ?? href?.match(/^(?:(?:https?:)?\/\/www\.bilibili\.com)?\/video\/(BV[\da-zA-Z]{10})(?:[/?#]|$)/)?.[1];
  if (!isBvid(bv) && info?.cardType !== "video" && info?.goto !== "av") return;
  if (settings["filter-short"]) {
    const time = seconds(video.querySelector(".bili-video-card__stats__duration")?.textContent.trim());
    if (time != null && time < settings["minimum-duration"]) return "hidden";
  }
  if (watched.has(bv)) return "watched";
}

export function mountCards({ config, onDispose }) {
  const doc = document;
  const cancel = globalThis.cancelAnimationFrame;
  const attr = "data-bc-feed";
  const style = doc.createElement("style");
  style.textContent = `
    ${row} > ${item}[${attr}="hidden"] { display:none !important }
    ${row} > ${item}[${attr}="watched"]:not(:hover):not(:focus-within) .bili-video-card { opacity:.72 }
    ${row} > ${item}[${attr}="watched"] .bili-video-card__image::after {
      content:"已看"; position:absolute; top:6px; left:6px; z-index:5; pointer-events:none;
      padding:0 5px; border-radius:5px; background:rgba(20,24,32,.72); color:white; font:11px/18px sans-serif;
    }`;
  const marked = new Set();
  const pending = new Set();
  let frame, settings, watched, unsubscribe;
  function scan(card) {
    const state = card.isConnected && classify(card, settings, watched);
    if (state) {
      if (card.getAttribute(attr) !== state) card.setAttribute(attr, state);
      marked.add(card);
    } else if (marked.delete(card)) card.removeAttribute(attr);
  }
  function refresh() {
    watched = settings["mark-watched"] ? readWatched() : new Set();
    for (const card of doc.querySelectorAll(row + " > " + item)) scan(card);
  }
  function flush() {
    frame = undefined;
    for (const node of pending) {
      if (node.matches(item)) scan(node);
      else for (const card of node.querySelectorAll(item)) scan(card);
    }
    pending.clear();
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const card = target?.closest(item);
      if (card) pending.add(card);
      else for (const node of [...record.addedNodes, ...record.removedNodes]) {
        const parent = node.parentElement?.closest(item);
        if (parent) pending.add(parent);
        else if (node.nodeType === 1) pending.add(node);
      }
    }
    if (pending.size && frame == null) frame = requestAnimationFrame(flush);
  });
  function stop() {
    observer.disconnect();
    unsubscribe?.();
    unsubscribe = null;
    if (frame != null) cancel(frame);
    frame = undefined;
    pending.clear();
    for (const card of marked) card.removeAttribute(attr);
    marked.clear();
    style.remove();
  }
  function update() {
    stop();
    settings = Object.fromEntries(keys.map(key => [key, config.get(key)]));
    if (!durations.includes(settings["minimum-duration"])) settings["minimum-duration"] = 60;
    if (!keys.some(key => key !== "minimum-duration" && settings[key])) return;
    if (settings["mark-watched"]) unsubscribe = watchStorage(refresh);
    doc.head.append(style);
    refresh();
    observer.observe(doc.body, { subtree: true, childList: true, characterData: true, attributeFilter: ["href", "src"] });
  }
  onDispose(stop);
  onDispose(config.onChange(key => { if (keys.includes(key)) update(); }));
  update();
}
