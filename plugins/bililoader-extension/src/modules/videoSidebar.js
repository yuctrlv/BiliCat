export function mountVideoSidebar(ctx) {
  const style = document.createElement("style");
  style.textContent = `
    .app_player .app_player--right > .btn-toggle-panel {
      -webkit-app-region: no-drag;
      pointer-events: auto !important;
    }
    .app_player:not(.screen_mini):not(.play_local) .app_player--wrap:hover .btn-toggle-panel:hover {
      visibility: visible !important;
      opacity: 1 !important;
    }
  `;
  document.head.append(style);

  // 1.16.5 使用 isWinSizeEnough 同时控制扩窗和详情可见性。
  // 全屏或受限窗口不能靠扩窗打开，关闭时归还原生尺寸判断。
  let override;
  function release() {
    if (override) override.isWinSizeEnough = false;
    override = null;
  }
  function click(event) {
    const button = event.target.closest?.(".app_player--right > .btn-toggle-panel");
    if (!button || !button.closest(".app_player:not(.screen_mini):not(.play_local)")) return;
    const provides = window.app?.__vue_app__?._context?.provides;
    for (const key of Object.getOwnPropertySymbols(provides || {})) {
      const player = provides[key]?._s?.get?.("usePlayerStore");
      if (!player || player.isScreenMini || player.isResizeMini || player.isPlayLocal) continue;
      if (player.isWinSizeEnough !== false && player !== override) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      const show = !player.isShowRight;
      player.isShowPanel = show;
      if (show) {
        override = player;
        player.isWinSizeEnough = true;
      } else release();
      return;
    }
  }
  function resize() { override = null; }
  document.addEventListener("click", click, true);
  document.defaultView.addEventListener("resize", resize);
  ctx.onDispose(() => {
    document.removeEventListener("click", click, true);
    document.defaultView.removeEventListener("resize", resize);
    release();
    style.remove();
  });
}
