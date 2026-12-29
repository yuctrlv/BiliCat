// 插件中心切换启用状态时，页面脚本先收到通知，renderer 可能仍在运行。
(() => {
  if (!location.pathname.endsWith("/index.html")) return;
  function publish(active) {
    window.__bilicatPageActionsActive = active;
    document.dispatchEvent(new document.defaultView.Event("bilicat:page-actions-active"));
  }
  ctx.onActiveChange(publish);
  ctx.onDispose(() => {
    publish(false);
    delete window.__bilicatPageActionsActive;
  });
})();
