if (window === window.top && location.pathname === "/index.html") {
  // 已加载的首页无需重新请求。保留单独的广告和推广视频开关。
  const selectors = {
    "filter-ad": ".picture-ad-card",
    "filter-rocket-ad": ".bili-video-card__stats__ad-icon",
  };
  const removers = new Map();
  let active;
  function update(key, enabled) {
    if (!Object.hasOwn(selectors, key)) return;
    removers.get(key)?.();
    removers.delete(key);
    if (active && enabled) removers.set(key, ctx.insertCSS(
      `html .home_recommends .app_home--video.row > .app_home--video-item:has(${selectors[key]}) { display: none !important; }`
    ));
  }
  ctx.onActiveChange(value => {
    active = value;
    for (const key of Object.keys(selectors)) update(key, ctx.config.get(key));
  });
  ctx.config.onChange(update);
}

if (window === window.top && location.pathname === "/player.html") {
  const { mountPlayerAdFilter } = await import("./modules/player-ad/preload.js");
  if (!ctx.signal.aborted) mountPlayerAdFilter(ctx);
}
