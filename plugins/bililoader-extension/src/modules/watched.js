// 主窗和播放窗同源。仅保存最近播放的 BV，不把历史放到会分发给网页子帧的插件配置中。
const key = "bilicat.watched.v1";
const limit = 2000;
export const isBvid = value => typeof value === "string" && /^BV[0-9A-Za-z]{10}$/.test(value);

function history() {
  try {
    const list = JSON.parse(window.localStorage.getItem(key));
    if (Array.isArray(list)) {
      // 先按最后一次出现去重，损坏项和重复项不占用最近 2000 条的名额。
      const latest = new Set();
      for (let i = list.length - 1; i >= 0 && latest.size < limit; i--) {
        if (isBvid(list[i])) latest.add(list[i]);
      }
      return { recent: new Set([...latest].reverse()), clean: latest.size === list.length, last: list.at(-1) };
    }
  } catch (error) {
    // 读取权限暂时失效时不能用空记录覆盖原值。
    if (!(error instanceof SyntaxError)) return;
  }
  return { recent: new Set() };
}

export function readWatched() {
  return history()?.recent ?? new Set();
}

export function remember(bvid) {
  if (!isBvid(bvid)) return;
  const stored = history();
  if (!stored || (stored.clean && stored.last === bvid)) return;
  const { recent } = stored;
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
