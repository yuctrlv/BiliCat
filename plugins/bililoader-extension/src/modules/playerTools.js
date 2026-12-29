import { isBvid, remember } from "./watched.js";
import { lists, mountSearch } from "./episodeSearch.js";
import { mountTimestamp } from "./timestamp.js";

const data = ".app_video--detail .video-data";
const number = ".app_video--detail .item.bvid";
const media = ".bpx-player-video-wrap video, .bpx-player-video-wrap bwp-video";
const targets = [data, number, lists].join(", ");

function stores() {
  const provides = window.app?.__vue_app__?._context?.provides;
  for (const key of Object.getOwnPropertySymbols(provides || {})) {
    const map = provides[key]?._s;
    if (map?.has?.("useUgcStore")) return map;
  }
}

function identity(doc) {
  const map = stores();
  const ugc = map?.get("useUgcStore");
  const player = map?.get("usePlayerStore");
  if (player?.isOgv || player?.isPlayLocal) return { excluded: true };
  const view = ugc?.videoData?.View;
  // 切片时两个字段可能暂时不同。优先用 store，以兼容显示 AV 号的设置。
  if (ugc?.bvid && view?.bvid && ugc.bvid !== view.bvid) return {};
  const bv = view?.bvid || ugc?.bvid || doc.querySelector(number)?.textContent.trim();
  return { bvid: isBvid(bv) ? bv : undefined, cid: ugc?.cid, pages: ugc?.pages };
}

function currentVideo(doc) {
  const videos = [...doc.querySelectorAll(media)];
  return videos.find(video => !video.paused && !video.ended) ||
    videos.find(video => !video.classList.contains("bpx-player-seamless-replacement"));
}

export function mountPlayerTools({ config, onDispose }) {
  const doc = document;
  const searches = new Map();
  const cancel = globalThis.cancelAnimationFrame;
  let button, host, frame, previous, pendingVideo, observer;
  let copy, search, record;
  const dirty = new Set();
  function savePlayback({ bvid, excluded }) {
    if (excluded) pendingVideo = null;
    if (!record || !pendingVideo || !bvid) return;
    if (pendingVideo === currentVideo(doc)) remember(bvid);
    pendingVideo = null;
  }
  function update() {
    const current = identity(doc);
    const { bvid, cid } = current;
    savePlayback(current);
    const changed = previous && (previous.bvid !== bvid || (previous.cid != null && cid != null && previous.cid !== cid));
    previous = { bvid, cid };
    if (!copy) {
      button?.dispose();
      button = host = null;
    } else {
      const next = doc.querySelector(data);
      if (next !== host || !button?.element?.isConnected) {
        button?.dispose();
        host = next;
        button = host && mountTimestamp(host, () => ({ ...identity(doc), video: currentVideo(doc) }));
      } else if (changed) button.reset();
    }
    for (const [list, ui] of searches) {
      if (!search || !list.isConnected || !list.matches(lists)) {
        ui.dispose();
        searches.delete(list);
      } else if (changed || dirty.has(list)) ui.refresh(!!changed);
    }
    if (search) {
      for (const list of doc.querySelectorAll(lists)) {
        if (!searches.has(list)) searches.set(list, mountSearch(list, () => identity(doc).pages));
      }
    }
  }
  function schedule() {
    if (frame != null) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      update();
      dirty.clear();
    });
  }
  function playback(event) {
    const video = event.target;
    if (!video.matches?.(media)) return;
    if (record && event.type === "playing") {
      // 详情可能比媒体事件晚挂载，等 BV 可用后再保存。
      pendingVideo = video;
      savePlayback(identity(doc));
    } else if (event.type === "loadedmetadata") pendingVideo = null;
    if (search || copy || pendingVideo) schedule();
  }
  function stop() {
    doc.removeEventListener("playing", playback, true);
    doc.removeEventListener("loadedmetadata", playback, true);
    pendingVideo = null;
    observer?.disconnect();
    observer = null;
    if (frame != null) cancel(frame);
    frame = undefined;
    dirty.clear();
    button?.dispose();
    button = host = previous = null;
    for (const ui of searches.values()) ui.dispose();
    searches.clear();
  }
  function mutations(records) {
    if (!copy && !search && !pendingVideo) return;
    for (const mutation of records) {
      const target = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
      if (target?.closest(".bpx-player-container, .bc-episode-search, .bc-copy-timestamp")) continue;
      const list = search && target?.closest(lists);
      if (list) dirty.add(list);
      if (list || target?.closest(number)) {
        schedule();
        continue;
      }
      for (const node of [...mutation.addedNodes, ...mutation.removedNodes]) {
        const owner = search && node.parentElement?.closest(lists);
        if (owner) dirty.add(owner);
        if (owner || node.parentElement?.closest(number) || node.matches?.(targets) || node.querySelector?.(targets)) schedule();
      }
    }
  }
  function start() {
    const wasRecording = record;
    record = config.get("mark-watched");
    search = config.get("episode-search");
    copy = config.get("copy-timestamp");
    if (!record) pendingVideo = null;
    if (!record && !search && !copy) return stop();
    doc.addEventListener("playing", playback, true);
    doc.addEventListener("loadedmetadata", playback, true);
    if (record && !wasRecording) {
      const video = currentVideo(doc);
      if (video && !video.paused && video.readyState >= 2) pendingVideo = video;
    }
    update();
    if (!observer) {
      observer = new doc.defaultView.MutationObserver(mutations);
      observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
    }
  }
  onDispose(stop);
  onDispose(config.onChange(key => {
    if (["mark-watched", "copy-timestamp", "episode-search"].includes(key)) start();
  }));
  start();
}
