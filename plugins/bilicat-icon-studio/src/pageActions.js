// 插件中心切换启用状态时，页面脚本先收到通知，renderer 可能仍在运行。
(() => {
  if (!location.pathname.endsWith("/index.html")) return;
  function notifyLayout() {
    document.dispatchEvent(new document.defaultView.Event("bilicat:page-actions-active"));
  }
  function publish(active) {
    if (active) document.addEventListener("visibilitychange", resume);
    else document.removeEventListener("visibilitychange", resume);
    window.__bilicatPageActionsActive = active;
    notifyLayout();
  }
  // 窗口在后台改变大小后，恢复显示时立即重新检查头像留白。
  function resume() {
    if (!document.hidden) notifyLayout();
  }
  ctx.onActiveChange(publish);
  ctx.onDispose(() => {
    publish(false);
    delete window.__bilicatPageActionsActive;
  });
})();
