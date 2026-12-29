// 主窗和播放窗同源。仅保存最近播放的 BV，不把历史放到会分发给网页子帧的插件配置中。
const key = "bilicat.watched.v1";
const limit = 2000;
export const isBvid = value => typeof value === "string" && /^BV[0-9A-Za-z]{10}$/.test(value);

export function readWatched() {
  try {
    const list = JSON.parse(window.localStorage.getItem(key));
    if (Array.isArray(list)) return new Set(list.slice(-limit).filter(isBvid));
  } catch { /* 存储不可用或数据损坏时不影响播放。 */ }
  return new Set();
}

export function remember(bvid) {
  if (!isBvid(bvid)) return;
  const recent = readWatched();
  if ([...recent].at(-1) === bvid) return;
  recent.delete(bvid);
  recent.add(bvid);
  try { window.localStorage.setItem(key, JSON.stringify([...recent].slice(-limit))); }
  catch { /* 配额不足时仍可正常播放。 */ }
}

export function clearWatched() {
  try {
    window.localStorage.removeItem(key);
    window.dispatchEvent(new Event(key));
  } catch {
    return window.BiliComponents.Toast.show({ content: "无法清空本地已看记录" });
  }
  return window.BiliComponents.Toast.show({ content: "已清空已看记录" });
}

export function watchStorage(refresh) {
  const win = window;
  const changed = event => { if (event.key === key || event.key === null) refresh(); };
  win.addEventListener("storage", changed);
  win.addEventListener(key, refresh);
  return () => {
    win.removeEventListener("storage", changed);
    win.removeEventListener(key, refresh);
  };
}
