const setting = "video-cover";

// 只取图片站上的原始资源，丢弃缩略图转换、查询参数与片段。
function original(source) {
  if (typeof source !== "string" || source.length > 2048 || !/^(?:https?:)?\/\//i.test(source)) return;
  try {
    const url = new URL(source, "https://i0.hdslb.com");
    if (url.username || url.password || url.port || !/^i\d+\.hdslb\.com$/.test(url.hostname)) return;
    const path = url.pathname.split("@", 1)[0];
    if (/^\/bfs\/(?:archive|bangumi|pgc|video|album|cheese)\/[\w./-]+\.(?:jpe?g|png|webp|gif|avif)$/i.test(path)) {
      return "https://" + url.hostname + path;
    }
  } catch { /* 卡片尚未完成加载 */ }
}

function cardCover(card) {
  const video = card.matches(".bili-video-card") ? card : card.querySelector(".bili-video-card");
  const info = video?.__vueParentComponent?.props?.info;
  if (info?.isAd || info?.goto === "live" || card.querySelector(".bili-video-card__stats__ad-icon")) return;
  const cover = original(info?.cover) || original(info?.pic) || original(card.__vueParentComponent?.props?.item?.pic);
  if (cover) return cover;
  // 客户端会在封面前放一张占位图，不要取整卡的第一张图（也可能是头像）。
  for (const image of card.querySelectorAll("img.bili-video-card__cover, .bili-video-card__cover img")) {
    const url = original(image.currentSrc) || original(image.getAttribute("src")) || original(image.dataset.src);
    if (url) return url;
  }
}

function playingCover() {
  const provides = window.app?.__vue_app__?._context?.provides;
  for (const key of Object.getOwnPropertySymbols(provides || {})) {
    const stores = provides[key]?._s;
    const ugc = stores?.get?.("useUgcStore");
    if (!ugc || stores.get("usePlayerStore")?.isOgv) continue;
    const view = ugc.videoData?.View;
    if (ugc.bvid && view?.bvid && ugc.bvid !== view.bvid) return;
    return original(view?.pic);
  }
}

function preview(url, copyFailed) {
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "视频封面");
  dialog.style.cssText = "padding:12px;border:none;border-radius:10px;background:var(--bg1,#202124);color:var(--text1,white);max-width:94vw;max-height:92vh;box-sizing:border-box;-webkit-app-region:no-drag";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "关闭";
  close.style.cssText = "display:block;margin:0 0 10px auto;color:inherit;background:none;border:none;cursor:pointer";
  const image = document.createElement("img");
  // 播放器会取消 Esc 的默认行为，不能只等原生 dialog 的 close。
  const win = dialog.ownerDocument.defaultView;
  function escape(event) {
    if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || !dialog.open) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    remove();
  }
  function remove() {
    win.removeEventListener("keydown", escape, true);
    close.onclick = dialog.onclick = dialog.onclose = null;
    image.onerror = null;
    image.removeAttribute("src");
    if (dialog.open) dialog.close();
    dialog.remove();
  }
  function fallback(message) {
    image.remove();
    const label = document.createElement("label");
    label.textContent = message;
    const field = document.createElement("input");
    field.style.cssText = "display:block;width:min(70vw,540px);margin-top:8px;user-select:text";
    field.readOnly = true;
    field.value = url;
    label.append(field);
    dialog.append(label);
    field.select();
  }
  close.onclick = remove;
  dialog.onclose = remove;
  dialog.onclick = event => { if (event.target === dialog || event.target === image) remove(); };
  dialog.append(close);
  document.body.append(dialog);
  dialog.showModal();
  win.addEventListener("keydown", escape, true);
  if (copyFailed) fallback("无法访问剪贴板，请手动复制封面链接");
  else {
    image.alt = "视频封面";
    image.style.cssText = "display:block;max-width:calc(94vw - 24px);max-height:calc(92vh - 70px);object-fit:contain;cursor:zoom-out";
    image.referrerPolicy = "no-referrer";
    image.crossOrigin = "anonymous";
    image.onerror = () => fallback("封面加载失败，可复制链接");
    dialog.append(image);
    image.src = url;
  }
  return remove;
}

export function mountVideoCover({ config, signal, onDispose }, player) {
  // 页面销毁时全局 document 可能已消失，解绑要用注册时的文档。
  const doc = typeof document !== "undefined" ? document : null;
  if (!doc) return;
  let closeMenu, closePreview;
  function context(event) {
    const target = event.target;
    if (event.defaultPrevented || !target.closest || target.isContentEditable ||
        target.closest("input, textarea, button, [contenteditable=true], .more_dropdown, .bpx-player-container, .bili-live-card")) return;
    const card = target.closest(".bili-video-card, .app_video--rec-card");
    const anchor = card || (player && target.closest(".app_video--detail .video-title"));
    if (!anchor) return;
    const read = () => card ? cardCover(card) : playingCover();
    const url = read();
    if (!url) return;
    const valid = () => !signal.aborted && config.get(setting) && anchor.isConnected && read() === url;
    const show = failed => {
      if (!valid()) return;
      closePreview?.();
      closePreview = preview(url, failed);
    };
    closeMenu = window.BiliComponents.ContextMenu.show(event, [
      { label: "查看封面大图", onClick: () => show(false) },
      { label: "复制封面链接", onClick: async () => {
        if (!valid()) return;
        try { await navigator.clipboard.writeText(url); }
        catch { show(true); }
      } },
    ]);
  }
  function stop() {
    doc.removeEventListener("contextmenu", context);
    closeMenu?.();
    closePreview?.();
    closeMenu = closePreview = null;
  }
  function update() {
    if (config.get(setting)) doc.addEventListener("contextmenu", context);
    else stop();
  }
  onDispose(config.onChange(key => { if (key === setting) update(); }));
  onDispose(stop);
  update();
}
