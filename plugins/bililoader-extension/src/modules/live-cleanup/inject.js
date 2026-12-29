const { app } = require("electron");

const rules = {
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
// 只把固定 CSS 发往房间；导航期间即使复用了 frame，也要在目标文档再次校验。
function isRoom(url) {
  return /^https:\/\/live\.bilibili\.com\/(?:(?:desktop|blanc)\/)?\d+\/?(?:[?#]|$)/.test(url);
}

function applyStyle(css) {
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
  function sync(wc) {
    if (wc.isDestroyed?.()) return;
    const main = wc.mainFrame;
    for (const frame of main.framesInSubtree || [main]) {
      try {
        if (isRoom(frame.url)) rooms.add(frame);
        else if (!rooms.delete(frame) || !frame.url.startsWith("https://live.bilibili.com/")) continue;
        const code = `location.origin === "https://live.bilibili.com" &&
          (${applyStyle})((${isRoom})(location.href) ? ${JSON.stringify(css)} : "")`;
        frame.executeJavaScript(code).catch(error => {
          if (!wc.isDestroyed?.() && !frame.detached) console.warn("[BiliCat] 直播净化注入失败", error);
        });
      } catch (error) {
        console.warn("[BiliCat] 直播间帧已退出", error);
      }
    }
  }
  function refresh() {
    css = active ? Object.entries(rules).filter(([key]) => ctx.config.get(key))
      .map(([, rule]) => rule).join("\n") : "";
    for (const wc of contents.keys()) sync(wc);
  }
  function observe(_, wc) {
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
  ctx.config.onChange(key => { if (Object.hasOwn(rules, key)) refresh(); });
  ctx.onDispose(() => {
    app.off("web-contents-created", observe);
    active = false;
    refresh();
    for (const dispose of contents.values()) dispose();
  });
};
