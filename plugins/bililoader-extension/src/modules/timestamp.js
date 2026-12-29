import { isBvid } from "./watched.js";

function clock(seconds) {
  const fields = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) fields.unshift(Math.floor(seconds / 3600));
  return fields.map(value => String(value).padStart(2, "0")).join(":");
}

function manualCopy(doc, url) {
  const dialog = doc.createElement("dialog");
  dialog.style.cssText = "padding:18px;border:none;border-radius:12px;background:var(--bg1,#202124);color:var(--text1,white);-webkit-app-region:no-drag";
  dialog.innerHTML = `<label>无法访问剪贴板，请手动复制空降链接
    <input readonly style="display:block;width:min(70vw,450px);margin:12px 0;user-select:text"></label>
    <button type="button">关闭</button>`;
  const field = dialog.querySelector("input");
  field.value = url;
  const remove = () => {
    dialog.onclose = null;
    if (dialog.open) dialog.close();
    dialog.remove();
  };
  dialog.querySelector("button").onclick = remove;
  dialog.onclose = remove;
  doc.body.append(dialog);
  dialog.showModal();
  field.select();
  return remove;
}

export function mountTimestamp(host, current) {
  const doc = host.ownerDocument;
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "bc-copy-timestamp";
  button.style.cssText = "margin:0 0 0 auto;padding:2px 4px;font:inherit;color:var(--brand_pink,#fb7299);cursor:pointer;border:0;background:none;-webkit-app-region:no-drag";
  button.textContent = "复制空降链接";
  button.setAttribute("aria-live", "polite");
  host.append(button);
  let close, timer, version = 0;
  function reset() {
    version++;
    clearTimeout(timer);
    close?.();
    close = null;
    button.textContent = "复制空降链接";
  }
  function hint(text) {
    button.textContent = text;
    timer = setTimeout(reset, 2000);
  }
  button.onclick = async () => {
    reset();
    const request = version;
    const { bvid, video } = current();
    const seconds = video?.currentTime;
    if (!isBvid(bvid) || !Number.isFinite(seconds) || seconds < 0 || seconds > Number.MAX_SAFE_INTEGER) {
      return hint("请等待视频加载");
    }
    const time = Math.floor(seconds);
    const url = "https://www.bilibili.com/video/" + bvid + (time ? "?t=" + time : "");
    const valid = () => request === version && button.isConnected && current().bvid === bvid;
    try { await navigator.clipboard.writeText(url); }
    catch {
      if (valid()) close = manualCopy(doc, url);
      return;
    }
    if (valid()) hint("已复制空降链接 " + clock(time));
  };
  return { element: button, reset, dispose() { reset(); button.onclick = null; button.remove(); } };
}
