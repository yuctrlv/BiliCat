const { app } = require("electron");
const playerInput = require("./playerInput.js");
const inputKey = "live-player-danmaku-input";

const rules = {
  // NOTICE_MSG 的独立跑马灯。gift-screen-animation-vm 还承载本房礼物与 SC 特效。
  "hide-live-announcements": `
    .announcement-wrapper { display: none !important; }
  `,
  "hide-live-gift-bar": `
    #fullscreen-container #gift-control-vm { display: none !important; }
    /* 普通、网页全屏分别预留 99px、84px。原生全屏只有一行。 */
    body:not(.fullscreen-fix) #player-ctnr #fullscreen-container {
      grid-template-rows: minmax(0, 1fr) 0 !important;
    }
    #player-ctnr #fullscreen-container > .player-section {
      min-height: 0 !important;
      height: 100% !important;
    }
  `,
  "hide-live-header-widgets": `
    #head-info-vm .header-center,
    #head-info-vm .activity-pendant,
    #head-info-vm .rank-entries,
    #head-info-vm .ecommerce-entry { display: none !important; }
  `,
  "hide-live-player-widgets": `
    #shop-popover-vm,
    #player-effect-vm,
    #interactive-sticker-vm,
    #research-container-vm,
    #like-moment-animation-vm,
    #live-player .web-player-icon-feedback,
    #fullscreen-container .player-section .activity-pendant,
    #fullscreen-container .player-section .ecommerce-entry { display: none !important; }
  `,
  "hide-live-rank-and-gifts": `
    #aside-area-vm #rank-list-vm,
    #aside-area-vm #chat-msg-bubble-vm,
    #aside-area-vm #chat-gift-bubble-vm,
    #aside-area-vm #gift-screen-animation-vm,
    #aside-area-vm #pay-note-panel-vm,
    #aside-area-vm #penury-gift-msg,
    #aside-area-vm #lottery-gift-toast,
    #chat-items .gift-item { display: none !important; }
    #aside-area-vm .chat-history-panel {
      height: calc(100% - var(--chatCtrlHeight, 60px)) !important;
    }
    #aside-area-vm #chat-history-list {
      padding-top: 5px !important;
    }
    #aside-area-vm #chat-history-list.with-penury-gift {
      height: 100% !important;
    }
    #aside-area-vm #chat-history-list.with-penury-gift.with-brush-prompt {
      height: calc(100% - 30px) !important;
    }
  `,
};

// Electron 22 的客户端窗口启用了 Node，不能为注入页面脚本向子帧开放 Node。
// 导航期间即使复用了 frame，也要在目标文档再次校验。
function isRoom(url) {
  return /^https:\/\/live\.bilibili\.com\/(?:(?:desktop|blanc)\/)?\d+\/?(?:[?#]|$)/.test(url);
}

function applyStyle(css, active, mainFrame) {
  const win = document.defaultView;
  const key = "__bilicatLiveSidebar";
  const pc = active && document.documentElement.matches(".pc-app");
  if (!pc) win[key]?.();
  if (pc && !win[key]) {
    const body = document.body;
    const attr = "data-bc-chat";
    let restore;
    const mode = () => body.classList.contains("fullscreen-fix") || document.fullscreenElement ? "full"
      : body.classList.contains("player-full-win") ? "web" : "normal";
    let current = mode();
    function reset() {
      restore?.();
      restore = null;
      body.removeAttribute(attr);
      body.removeAttribute("data-bc-chat-full");
      current = mode();
    }
    function toggle(event) {
      if (!event.target.closest?.("#fullscreen-container .player-section #toogle-right-btn")) return;
      const panel = document.getElementById("aside-area-vm");
      const container = document.getElementById("fullscreen-container");
      if (!panel || body.classList.contains("pure_room_root")) return;
      // PC 版在 document 捕获阶段把此按钮绑定到切换网页全屏。
      event.stopImmediatePropagation();
      event.preventDefault();
      if (current !== mode()) reset();
      const show = win.getComputedStyle(panel).display === "none";
      reset();
      // 全屏顶层之外的兄弟节点即使提高 z-index 也不可见。
      const root = document.fullscreenElement;
      if (show && root?.contains(container) && !root.contains(panel)) {
        const marker = document.createComment("BiliCat chat");
        panel.replaceWith(marker);
        root.append(panel);
        restore = () => marker.replaceWith(panel);
      }
      if (current === "full") body.setAttribute("data-bc-chat-full", "");
      body.setAttribute(attr, show ? "open" : "closed");
    }
    const observer = new win.MutationObserver(() => { if (mode() !== current) reset(); });
    observer.observe(body, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("fullscreenchange", reset);
    win.addEventListener("click", toggle, true);
    win[key] = () => {
      observer.disconnect();
      win.removeEventListener("click", toggle, true);
      document.removeEventListener("fullscreenchange", reset);
      reset();
      delete win[key];
    };
  }
  // Only the desktop shell owns window drag regions, never the player iframe.
  if (active && mainFrame && location.pathname.startsWith("/desktop/") && (css || document.querySelector(".app-live-header"))) css += `
    .app-live-header {
      position: relative !important; z-index: 1 !important;
      pointer-events: auto !important; -webkit-app-region: drag !important;
    }
    .app-live-header > .app-live-header-left,
    .app-live-header > .app-live-header-right {
      -webkit-app-region: no-drag !important;
    }
  `;
  if (pc) css += `
    .pc-app #fullscreen-container .player-section #toogle-right-btn {
      pointer-events: auto !important;
    }
    html.pc-app body[data-bc-chat="closed"]:not(.player-full-win):not(.fullscreen-fix):not([data-bc-chat-full]) #player-ctnr,
    html.pc-app body[data-bc-chat="closed"]:not(.player-full-win):not(.fullscreen-fix):not([data-bc-chat-full]) #head-info-vm {
      width: 100% !important;
    }
    .pc-app body[data-bc-chat="closed"] #aside-area-vm { display: none !important; }
    html.pc-app body:not(.pure_room_root)[data-bc-chat="open"] #aside-area-vm.aside-area {
      display: flex !important; position: fixed !important; inset: 0 0 0 auto !important;
      width: 300px !important; height: 100% !important; z-index: 1000 !important;
    }
    .pc-app body[data-bc-chat="open"] #player-ctnr #fullscreen-container { right: 300px !important; }
    .pc-app body[data-bc-chat="closed"] #player-ctnr #fullscreen-container { right: 0 !important; }
    .pc-app body.fullscreen-fix:not(.pure_room_root) #player-ctnr #fullscreen-container,
    .pc-app body[data-bc-chat-full] #player-ctnr #fullscreen-container {
      position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; box-sizing: border-box !important;
    }
    .pc-app body[data-bc-chat="open"][data-bc-chat-full] #fullscreen-container { padding-right: 300px !important; }
    .pc-app body[data-bc-chat="closed"][data-bc-chat-full] #fullscreen-container { padding-right: 0 !important; }
    .pc-app body.player-full-win[data-bc-chat="open"] #fullscreen-container #toogle-right-btn,
    .pc-app body:not(.player-full-win)[data-bc-chat="closed"] #fullscreen-container #toogle-right-btn { transform: translateY(-50%) rotate(180deg); }
  `;
  const id = "bilicat-live-cleanup";
  let style = document.getElementById(id);
  if (!css) return style?.remove();
  if (!style) {
    style = document.createElement("style");
    style.id = id;
    (document.head || document.documentElement).appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

exports.register = ctx => {
  const contents = new Map();
  const rooms = new WeakSet();
  let active = false;
  let css = "";
  let input = false;
  function sync(wc) {
    if (wc.isDestroyed?.()) return;
    let main, frames;
    try {
      main = wc.mainFrame;
      frames = main.framesInSubtree || [main];
    } catch { return; } // 跨进程导航和关闭时，主帧可能早于 webContents 失效。
    for (const frame of frames) {
      try {
        const url = frame.url;
        if (isRoom(url)) rooms.add(frame);
        else if (!rooms.delete(frame) || !url.startsWith("https://live.bilibili.com/")) continue;
        const code = `if (location.origin === "https://live.bilibili.com" && document.body) {
          const enabled = ${active} && (${isRoom})(location.href);
          (${applyStyle})(enabled ? ${JSON.stringify(css)} : "", enabled, ${frame === main});
          (${playerInput})(enabled && ${input});
        }`;
        frame.executeJavaScript(code).catch(error => {
          if (!wc.isDestroyed?.() && !frame.detached) console.warn("[BiliCat] 直播净化注入失败", error);
        });
      } catch (error) {
        console.warn("[BiliCat] 直播间帧已退出", error);
      }
    }
  }
  function refresh() {
    input = active && !!ctx.config.get(inputKey);
    css = active ? Object.entries(rules).filter(([key]) => ctx.config.get(key))
      .map(([, rule]) => rule).join("\n") : "";
    for (const wc of contents.keys()) sync(wc);
  }
  function observe(_, wc) {
    if (contents.has(wc)) return;
    const update = () => sync(wc);
    // 主帧可在 DOM 就绪时提前生效，子帧加载完成后重新枚举，覆盖跨进程 iframe。
    function dispose() {
      wc.off("dom-ready", update);
      wc.off("did-frame-finish-load", update);
      wc.off("did-navigate-in-page", update);
      wc.off("destroyed", dispose);
      contents.delete(wc);
    }
    contents.set(wc, dispose);
    wc.on("dom-ready", update);
    wc.on("did-frame-finish-load", update);
    wc.on("did-navigate-in-page", update);
    wc.once("destroyed", dispose);
  }
  app.on("web-contents-created", observe);
  ctx.onPageScriptsActiveChange(value => { active = value; refresh(); });
  ctx.config.onChange(key => { if (key === inputKey || Object.hasOwn(rules, key)) refresh(); });
  ctx.onDispose(() => {
    app.off("web-contents-created", observe);
    active = false;
    refresh();
    for (const dispose of contents.values()) dispose();
  });
};
