import { enhance } from "./enhance.js";
import { seriesCount, update, migrate } from "./records.js";

function currentSeries() {
  const app = window.app?.__vue_app__;
  const provides = app?._context?.provides;
  const stores = app?.config?.globalProperties?.$pinia?._s ||
    Object.getOwnPropertySymbols(provides || {}).map(key => provides[key]?._s).find(map => map?.has?.("useUgcStore"));
  const ugc = stores?.get("useUgcStore");
  const series = window.BiliComponents.readSeries(ugc, stores?.get("usePlayerStore"));
  if (series) return { ...series, sections: ugc.sectionList, pages: ugc.pages };
}

function mediaFor(cid) {
  try {
    const manifest = window.biliPlayer?.getManifest?.();
    if (!manifest || String(manifest.cid) !== String(cid)) return;
    const video = document.querySelector(".bpx-player-video-wrap :is(video,bwp-video)");
    if (video && Number.isFinite(video.duration) && video.duration > 0 &&
        Number.isFinite(video.currentTime) && !video.seeking && video.readyState !== 0) return video;
  } catch { /* 播放内核正在换源 */ }
}

function report(error) {
  window.BiliComponents.Toast.show({ content: "分 P 进度保存失败 " + error.message });
}

export function onReady(ctx) {
  if (!location.pathname.endsWith("/player.html")) return;
  if (ctx.whileActive) ctx.whileActive(mount);
  else mount(ctx);
}

function mount({ config, onDispose, signal }) {
  let series, cid, ui, media, timer;
  let records = config.get("records");
  let sample, savedAt, restore, readyAt, writes = 0;
  const record = item => records[series.id + "/" + item.cid];

  // 连续操作基于最新本地快照，避免上一次 IPC 回执覆盖刚加的书签。
  function save(item, changes) {
    return persist(update(records, series.id, item.cid, changes));
  }
  async function persist(next) {
    records = next;
    render();
    writes++;
    try { await config.set("records", records); }
    catch (error) { report(error); }
    finally {
      if (!--writes && !signal?.aborted) {
        records = config.get("records");
        render();
      }
    }
  }
  function render() {
    ui?.update(series, record, !!media && mediaFor(cid) === media);
  }
  function flush() {
    if (!sample) return;
    const changes = sample;
    sample = null;
    savedAt = Date.now();
    save({ cid }, changes);
  }
  function capture() {
    if (!media || media !== mediaFor(cid) || restore != null || Date.now() < readyAt) return;
    const seconds = media.currentTime;
    if (seconds <= 0 || seconds > media.duration || seconds === (sample || record({ cid }))?.seconds) return;
    sample = { seconds, duration: media.duration, viewedAt: Date.now() };
    if (Date.now() - savedAt >= 10000) flush();
  }
  function pause() { capture(); flush(); }
  function detach() {
    media?.removeEventListener("timeupdate", capture);
    media?.removeEventListener("pause", pause);
    media?.removeEventListener("ended", pause);
    media = null;
  }
  function leave() {
    flush();
    detach();
    cid = null;
    restore = null;
  }
  function remove() {
    leave();
    window.removeEventListener("pagehide", pause);
    ui?.dispose();
    ui = series = null;
  }
  function seek(seconds) {
    media.currentTime = Math.min(seconds, media.duration);
    restore = null;
  }
  function jump(time) {
    if (media && mediaFor(cid) === media) seek(time);
  }
  function position() {
    if (media && mediaFor(cid) === media) return media.currentTime;
  }
  function sync() {
    const next = currentSeries();
    if (!next) { if (series) remove(); return; }
    if (series && series.id !== next.id) remove();
    const item = next.list[next.index];
    if (cid !== item.cid) {
      leave();
      series = next;
      cid = item.cid;
      window.addEventListener("pagehide", pause);
      savedAt = Date.now();
      restore = config.get("restore") ? record(item)?.seconds : null;
    } else series = next;
    const video = mediaFor(cid);
    if (media && !media.isConnected) detach();
    if (video && video !== media) {
      detach();
      media = video;
      // 等内核完成首轮历史定位，再恢复本机进度；期间不记录初始化位置。
      readyAt = Date.now() + (restore != null ? 1200 : 0);
      media.addEventListener("timeupdate", capture);
      media.addEventListener("pause", pause);
      media.addEventListener("ended", pause);
    }
    if (video && restore != null && Date.now() >= readyAt) seek(restore);
    if (video && !video.paused) capture();
    ui ??= enhance(save, jump, position);
    render();
  }
  function stop() {
    clearInterval(timer);
    remove();
  }
  function start() {
    stop();
    if (!config.get("enabled")) return;
    const converted = migrate(records);
    if (converted !== records) persist(converted);
    timer = setInterval(sync, 400);
    sync();
  }
  onDispose(config.onChange((key, value) => {
    if (key === "enabled") start();
    if (key === "restore" && !value) restore = null;
    if (key === "records" && (!writes || !Object.keys(value).length)) {
      records = value;
      if (!Object.keys(value).length) {
        sample = restore = null;
        savedAt = Date.now();
      }
      render();
    }
  }));
  onDispose(stop);
  start();
}

export function onSettingsPageLoaded(view, { config, onDispose }) {
  const { Checkbox } = window.BiliComponents;
  const count = Vue.ref(seriesCount(config.get("records")));
  onDispose(config.onChange((key, value) => {
    if (key === "records") count.value = seriesCount(value);
  }));
  view.createSettingsItem({
    id: "bilicat-series-progress", name: "分 P / 合集进度助手",
    description: "在官方选集内记录每集进度、多段书签和已看标记，仅保存在本机。",
    children: [
      view.bind(config, "enabled", Checkbox, { label: "启用分 P / 合集进度助手" }),
      view.bind(config, "restore", Checkbox, { label: "自动恢复每集上次进度" }),
      Vue.h(() => Vue.h("div", { class: "bc-row" }, [
        "已记录 " + count.value + " 个系列",
        Vue.h("button", { class: "bc-btn", disabled: !count.value,
          onClick: () => config.set("records", {}).catch(report) }, "清空本机记录"),
      ])),
    ],
  });
}
