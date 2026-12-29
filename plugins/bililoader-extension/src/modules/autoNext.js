function playerStores() {
  const provides = window.app?.__vue_app__?._context?.provides;
  for (const key of Object.getOwnPropertySymbols(provides || {})) {
    const stores = provides[key]?._s;
    if (stores?.has?.("useMediaListStore")) return stores;
  }
}

function shouldStop(stores, detail) {
  if (detail?.offset !== 1 || detail.absolute || stores.get("usePlayerStore")?.isOgv) return false;
  const ugc = stores.get("useUgcStore");
  if (!(ugc?.pages?.length > 1 || ugc?.sectionList?.length || ugc?.videoData?.ugc_season)) return false;

  // core.js 的手动 next 也会带 auto=true。自动接续的 action 是 Handoff_Auto ("0")，
  // PC 端没有下一条内核记录时则在播完后发 next(null, null, true)。
  const from = detail.config?.stats?.spmIdFrom;
  if (from) return typeof from === "string" && from.endsWith(".0");
  return !detail.alt && detail.auto && window.biliPlayer?.isEnded?.() &&
    (detail.config === null || detail.config?.stats?.spmIdFrom === null);
}

export function mountAutoNext(ctx) {
  let timer, detach;
  function attach() {
    const stores = playerStores();
    const media = stores?.get("useMediaListStore");
    if (!media?.changeP) return;
    clearInterval(timer);
    const change = media.changeP;
    // 在客户端消费 Player_Handoff_Signal 时判断，不改会持久化的 setHandoff。
    function guarded(detail, ...rest) {
      if (ctx.config.get("stop-auto-next") && shouldStop(stores, detail)) return false;
      return change.call(this, detail, ...rest);
    }
    media.changeP = guarded;
    detach = () => { if (media.changeP === guarded) media.changeP = change; };
  }
  function stop() {
    clearInterval(timer);
    detach?.();
    detach = null;
  }
  function update() {
    stop();
    if (ctx.config.get("stop-auto-next")) {
      timer = setInterval(attach, 350);
      attach();
    }
  }
  ctx.onDispose(stop);
  ctx.onDispose(ctx.config.onChange(key => { if (key === "stop-auto-next") update(); }));
  update();
}
