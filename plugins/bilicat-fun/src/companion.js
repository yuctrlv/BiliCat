import { showBubble } from "./bubble.js";

export const stages = [
  [0, "小奶猫"], [2, "沙发干饭猫"], [10, "熬夜刷番大橘"], [30, "资深吸猫师"], [100, "哔哩猫守护神"],
];

const duration = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

export function growth(total = 0) {
  const elapsed = duration(total);
  const hours = elapsed / 3600000;
  const current = stages.findLastIndex(([start]) => hours >= start);
  const start = stages[current][0];
  const next = stages[current + 1];
  return {
    current,
    progress: next ? (hours - start) / (next[0] - start) : 1,
    message: next ? "再陪伴 " + (Math.ceil((next[0] * 3600000 - elapsed) / 36000) / 100).toFixed(2)
      + " 小时升级为「" + next[1] + "」" : "已达最高称号「" + stages[current][1] + "」",
  };
}

export function title(total) {
  return stages[growth(total).current][1];
}

export function summary(clock = {}, now = new Date()) {
  const total = duration(clock?.total);
  const minutes = clock?.day === now.toDateString() ? Math.floor(duration(clock.today) / 60000) : 0;
  return title(total) + " · 今日 " + minutes + " 分钟 · 累计 " + (total / 3600000).toFixed(2) + " 小时";
}

export function milestoneNotice([hours, name]) {
  return { heading: "解锁称号「" + name + "」", message: "一起度过了 " + hours + " 小时，谢谢你陪我看世界喵～" };
}

export function reward(prev, next, config) {
  if (!prev || !next || !config.get("track")) return;
  const stage = stages.findLast(([h]) => duration(prev.total) < h * 3600000 && duration(next.total) >= h * 3600000);
  const notice = stage && config.get("milestones") ? milestoneNotice(stage) : null;
  if (config.get("stretch") && duration(prev.streak) < 3600000 && duration(next.streak) >= 3600000) {
    const message = "喝口水，和我一起伸个懒腰吧～";
    if (!notice) return { heading: "陪你一小时啦，歇一歇吧", message };
    notice.message += " " + message;
  }
  return notice;
}

export function late(date) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return minutes >= 1410 || minutes < 300;
}

export function mountCompanion(ctx) {
  const { config } = ctx;
  let clock = config.get("clock") || { total: 0, streak: 0 };
  let logo, original, reminded, removeBubble;
  const sleep = document.createElement("small");
  sleep.textContent = "Zzz";
  sleep.style.cssText = "margin-left:5px;color:var(--brand_pink);pointer-events:none";
  function refresh() {
    const node = document.querySelector(".bc-header-brand, .app_player--header-home");
    if (node !== logo) {
      if (logo) logo.title = original;
      logo = node;
      original = logo?.title;
    }
    if (logo) {
      const tooltip = config.get("track") ? summary(clock) : original;
      if (logo.title !== tooltip) logo.title = tooltip;
    }
    const now = new Date();
    const night = config.get("night") && late(now) && !document.hidden &&
      (window.biliPlayer?.isPlaying?.() || [...document.querySelectorAll("video")].some(v => !v.paused && !v.ended));
    if (!night) return sleep.remove();
    if (logo && sleep.parentNode !== logo) logo.append(sleep);
    const key = new Date(now.getTime() - 5 * 3600000).toDateString();
    if (reminded !== key && document.hasFocus?.()) {
      reminded = key;
      removeBubble = showBubble(ctx.assets, { heading: "夜深啦，早点休息喵", message: "看完这集就收工吧，明天我还在这里等你～" });
    }
  }
  ctx.onDispose(config.onChange((key, value) => {
    if (key === "clock") {
      const notice = reward(clock, value, config);
      if (notice && document.hasFocus?.()) removeBubble = showBubble(ctx.assets, notice);
      clock = value;
    }
    if (!value || key === "clock" && !value.total) removeBubble?.();
    refresh();
  }));
  const timer = setInterval(refresh, 5000);
  refresh();
  ctx.onDispose(() => {
    clearInterval(timer);
    removeBubble?.();
    if (logo) logo.title = original;
    sleep.remove();
  });
}
