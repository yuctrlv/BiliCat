export function mountPlayerAdFilter(ctx) {
  let removeStyle, active;

  // 广告位和普通推荐是同级节点。按容器隐藏，切换视频时新挂载的广告也会被过滤。
  function applyPlayerAdFilter(enabled) {
    if (active && enabled) {
      removeStyle ??= ctx.insertCSS(`
        .ugc_right--area .ad-area, .ugc_right--area .ad-area-placeholder,
        .ugc_right--area .ugc-rec-list .picture-ad-card,
        .ugc_right--area .ugc-rec-list .bili-video-card:has(.bili-video-card__stats__ad-icon)
        { display: none !important; }
      `);
    } else if (removeStyle) {
      removeStyle();
      removeStyle = undefined;
    }
  }

  ctx.onActiveChange(value => {
    active = value;
    applyPlayerAdFilter(ctx.config.get("filter-player-ad"));
  });
  ctx.config.onChange((key, enabled) => {
    if (key === "filter-player-ad") applyPlayerAdFilter(enabled);
  });
}
