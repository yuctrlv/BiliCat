const options = [
  ["hide-charge", "屏蔽首页「充电专属」视频卡", "保留普通视频和「抢先看」视频。"],
  ["hide-live", "屏蔽首页直播推荐卡", "仅影响首页推荐流，仍可进入直播分区。"],
  ["hide-pinned-goods", "屏蔽评论区置顶带货广告", "隐藏视频和动态评论区置顶的商品卡、小黄车和商品蓝链，保留普通置顶说明。"],
];

export function onSettingsPageLoaded(view, ctx) {
  view.createSettingsItem({
    id: "bilicat-clean-feed", name: "清爽内容净化",
    children: options.map(([key, label, description]) =>
      view.bind(ctx.config, key, window.BiliComponents.Checkbox, { label, description })),
  });
}
