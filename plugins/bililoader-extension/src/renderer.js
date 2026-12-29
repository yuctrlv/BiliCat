import { mountCards, durations } from "./modules/feed-filter/cards.js";
import { clearWatched } from "./modules/watched.js";
import { mountPlayerTools } from "./modules/playerTools.js";
import { mountVideoSidebar } from "./modules/videoSidebar.js";
import { mountVideoCover } from "./modules/videoCover.js";
import { mountAutoNext } from "./modules/autoNext.js";
import { sleepSetting } from "./modules/sleep/settings.js";
import { visibilitySettings } from "./modules/visibility/settings.js";
import { mountContextMenu } from "./modules/feed-filter/menu.js";
import { feedFilterSettings } from "./modules/feed-filter/settings.js";
import { mountAvNumbers, avNumberSetting } from "./modules/bv2av/renderer.js";
import { mountShareCleanup, shareSetting } from "./modules/share.js";
import { playerAdSetting } from "./modules/player-ad/settings.js";
import { stealthSetting } from "./modules/stealth/settings.js";
import { cdnSettings } from "./modules/custom-cdn/settings.js";

// 插件中心的临时停用也应释放当前窗口和路由上的资源，重新启用时只挂一次。
function whileActive(ctx, mount) {
  if (ctx.whileActive) ctx.whileActive(mount);
  else mount(ctx);
}

export function onReady(ctx) {
  if (location.pathname === "/player.html") whileActive(ctx, ctx => {
    mountAutoNext(ctx);
    mountVideoSidebar(ctx);
  });
}

export function onPageLoaded(url, ctx) {
  whileActive(ctx, ctx => {
    if (url.includes("#/page/home/recommends")) {
      mountContextMenu(ctx);
      mountCards(ctx);
    }
    const player = url.includes("/player.html");
    if (player) {
      mountPlayerTools(ctx);
      mountShareCleanup(ctx);
      mountAvNumbers(ctx);
    }
    mountVideoCover(ctx, player);
  });
}

export function onSettingsPageLoaded(view, ctx) {
  const { Checkbox, Select, Button, FlexRow } = window.BiliComponents;
  const toggle = (key, label, description) => view.bind(ctx.config, key, Checkbox, { label, description });
  const visibility = visibilitySettings(view, ctx);
  const cdn = cdnSettings(view, ctx);

  view.createSettingsItem({
    id: "bl-general-item",
    name: "通用",
    children: [sleepSetting(view, ctx)],
  });
  view.createSettingsItem({
    id: "bl-home-item",
    name: "首页",
    children: [
      visibility.home,
      toggle("hide-charge", "屏蔽首页「充电专属」视频卡", "保留普通视频和「抢先看」视频。"),
      toggle("hide-live", "屏蔽首页直播推荐卡", "仅影响首页推荐流，仍可进入直播分区。"),
      new FlexRow({ children: [
        toggle("mark-watched", "淡化已看视频", "仅在本机记录最近播放的 2000 个 BV 号，悬停恢复清晰。"),
        new Button({ text: "清空已看记录", size: "small", onClick: clearWatched }),
      ] }),
      toggle("filter-short", "按时长过滤短视频", "只隐藏首页推荐中短于最小时长的视频。"),
      view.bind(ctx.config, "minimum-duration", Select, {
        label: "最小时长",
        options: durations.map(value => ({ value, label: value + " 秒" + (value === 60 ? "（默认）" : "") })),
      }),
      ...feedFilterSettings(view, ctx),
    ],
  });
  view.createSettingsItem({
    id: "bl-sidebar-item",
    name: "侧边栏",
    children: visibility.sidebar,
  });
  view.createSettingsItem({
    id: "bl-video-item",
    name: "视频",
    children: [
      toggle("copy-timestamp", "一键复制精准空降链接", "在视频标题下方复制当前播放时间的链接。"),
      toggle("episode-search", "筛选合集 / 分 P", "当前列表有 5 集及以上时显示搜索框。"),
      toggle("hide-pinned-goods", "屏蔽评论区置顶带货广告", "隐藏视频和动态评论区置顶的商品卡、小黄车和商品蓝链，保留普通置顶说明。"),
      view.bind(ctx.config, "video-cover", window.BiliComponents.Checkbox, {
        label: "视频封面右键菜单",
        description: "右键视频卡片或播放页详情标题，查看封面大图或复制封面链接。",
      }),
      avNumberSetting(view, ctx),
      shareSetting(view, ctx),
      playerAdSetting(view, ctx),
      view.bind(ctx.config, "stop-auto-next", window.BiliComponents.Checkbox, {
        label: "禁止合集 / 分 P 自动跳转下一集",
        description: "播放结束后停在当前集，仍可手动切集。",
      }),
      ...cdn.video,
    ],
  });
  view.createSettingsItem({
    id: "bl-live-item",
    name: "直播",
    children: [
      stealthSetting(view, ctx),
      toggle("hide-live-announcements", "屏蔽全区礼物大红横幅广播", "隐藏跨房抽奖和高能广播飘条，保留普通弹幕。"),
      view.bind(ctx.config, "live-player-danmaku-input", window.BiliComponents.Checkbox, {
        label: "直播间播控条内嵌发弹幕框",
        description: "收起右侧聊天栏或全屏时，在底部播控条中间直接发弹幕。",
      }),
      view.bind(ctx.config, "hide-live-gift-bar", window.BiliComponents.Checkbox, {
        label: "隐藏直播间底部送礼栏",
        description: "播放器自动撑满腾出的高度。",
      }),
      view.bind(ctx.config, "hide-live-header-widgets", window.BiliComponents.Checkbox, {
        label: "隐藏直播间顶部活动与榜单挂件",
        description: "保留主播头像、名称、点赞和关注。",
      }),
      view.bind(ctx.config, "hide-live-player-widgets", window.BiliComponents.Checkbox, {
        label: "隐藏直播间画面浮窗挂件与小橙车弹窗",
      }),
      view.bind(ctx.config, "hide-live-rank-and-gifts", window.BiliComponents.Checkbox, {
        label: "隐藏直播间右侧高能榜与投喂礼物飘条",
        description: "保留聊天弹幕和发弹幕输入框。",
      }),
      ...cdn.live,
    ],
  });
}
