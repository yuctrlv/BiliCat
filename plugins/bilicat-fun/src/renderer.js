import { mountAccount } from "./account.js";
import { mountCompanion, summary, stages, growth, milestoneNotice } from "./companion.js";
import { showBubble } from "./bubble.js";
import { mountNavigation, settingsReady } from "./navigation.js";
import { mountBadges, mountRegistration, snapshotURL } from "./badges.js";

const SHOW_RECOGNITION_SERVER_UI = false;

function mountPaws(ctx) {
  const active = new Set();
  function clear() {
    for (const remove of active) remove();
  }
  function burst(event) {
    if (!ctx.config.get("paws") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = event.composedPath().find(node => node.matches?.(
      '.app_toolbar .like, .app_toolbar .triple, .video-like, .video-toolbar-left-item.like, .bpx-player-ctrl-triple, .reply-like, .sub-reply-like, #like > button, [title="一键三连"]'
    ));
    if (!target || target.matches('[disabled],[aria-disabled="true"]')) return;
    const rect = target.getBoundingClientRect();
    const cloud = document.createElement("div");
    cloud.style.cssText = `position:fixed;pointer-events:none;z-index:2147483647;color:var(--brand_pink,#ff6699);left:${rect.left + rect.width / 2}px;top:${rect.top + rect.height / 2}px`;
    document.body.append(cloud);
    for (let i = 0; i < 7; i++) {
      const paw = document.createElement("span");
      paw.style.cssText = "position:absolute;left:-8px;top:-8px";
      paw.innerHTML = '<svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor"><ellipse cx="3" cy="8" rx="2" ry="2.8"/><ellipse cx="7.5" cy="4" rx="2" ry="3"/><ellipse cx="12.5" cy="4" rx="2" ry="3"/><ellipse cx="17" cy="8" rx="2" ry="2.8"/><path d="M4 15Q10 2 16 15Q18 20 10 17Q2 20 4 15"/></svg>';
      cloud.append(paw);
      const angle = (i - 3) * .52;
      const radius = 38 + (i % 2) * 18;
      paw.animate([
        { transform: "scale(.45)", opacity: 1 },
        { transform: `translate(${Math.sin(angle)*radius}px,${-12-Math.cos(angle)*radius}px) rotate(${angle}rad)`, opacity: 0 },
      ], { duration: 600, easing: "ease-out", fill: "forwards" });
    }
    function remove() {
      clearTimeout(timer);
      cloud.remove();
      active.delete(remove);
    }
    const timer = setTimeout(remove, 600);
    active.add(remove);
  }
  document.addEventListener("click", burst, { capture: true, signal: ctx.signal });
  ctx.onDispose(ctx.config.onChange((key, value) => { if (key === "paws" && !value) clear(); }));
  ctx.onDispose(clear);
}

export function onReady(ctx) {
  if (ctx.whileActive) ctx.whileActive(mount);
  else mount(ctx);
}

function mount(ctx) {
  mountBadges(ctx, { recognition: SHOW_RECOGNITION_SERVER_UI });
  mountPaws(ctx);
  if (SHOW_RECOGNITION_SERVER_UI) mountRegistration(ctx);
  mountCompanion(ctx);
  mountNavigation(ctx);
}

export function onPageLoaded(url, ctx) {
  if (!url.includes("#/page/settings")) return;
  if (ctx.whileActive) ctx.whileActive(mountAccount);
  else mountAccount(ctx);
}

export function onSettingsPageLoaded(view, { config, ipc, assets, onDispose }) {
  const { Checkbox, Toast } = window.BiliComponents;
  function field(key, label, placeholder) {
    return Vue.h("label", { class: "bc-row" }, [label, Vue.h("input", {
      class: "bc-input", placeholder, value: config.get(key), style: { width: "55%" },
      async onChange({ target }) {
        try {
          const value = target.value.trim();
          if (["snapshot", "service"].includes(key) && value) {
            const url = new URL(snapshotURL(value));
            if (key === "service" && (url.search || url.hash)) throw new Error("服务地址不能带参数");
          }
          if (key === "friends" && value.split(/[,，\s]+/).some(id => id && !/^[1-9]\d{0,19}$/.test(id))) {
            throw new Error("UID 应为正整数，用逗号或空格分隔");
          }
          await config.set(key, value);
        } catch (error) {
          target.value = config.get(key);
          Toast.show({ content: error.message });
        }
      },
    })]);
  }
  const option = (key, label, description) => view.bind(config, key, Checkbox, { label, description });
  const clock = Vue.ref(config.get("clock"));
  let removePreview;
  onDispose(() => removePreview?.());
  onDispose(config.onChange((key, value) => { if (key === "clock") clock.value = value; }));
  view.createSettingsItem({
    id: "bilicat-fun", name: "趣味与陪伴",
    children: [
      Vue.h("strong", { class: "bc-episode-anchor" }, "播放与账号"),
      option("episodes", "合集 < > 切集接管", "用播放页箭头切换合集或分 P 的上一集、下一集"),
      { disclosure: "播放页导航细节", children: [
        option("hideArrows", "隐藏播放页失效的 < > 按钮"),
        option("hint", "保留 < > 旁的 ? 说明角标"),
      ] },
      option("experience", "账号卡显示经验值与每日任务", "仅查询，不执行任务"),
      Vue.h(() => {
        const { current, progress, message } = growth(clock.value?.total);
        const reset = Vue.h("button", {
          type: "button", class: "bc-btn",
          async onClick() {
            try { await ipc.invoke("reset"); }
            catch (error) { Toast.show({ content: error.message }); }
          },
        }, "清零时长");
        return Vue.h("div", { class: "bc-growth" }, [
          Vue.h("div", { class: "bc-row" }, [Vue.h("strong", null, summary(clock.value)), reset]),
          Vue.h("progress", { max: 1, value: progress, "aria-label": message }),
          Vue.h("p", { class: "bc-muted" }, message),
          Vue.h("ol", null, stages.map(([hours, name], index) => Vue.h("li", {
            class: index < current ? "unlocked" : index === current ? "current" : "locked",
            "aria-current": index === current ? "step" : undefined,
          }, [
            Vue.h("span", null, (index < current ? "✓ " : "") + name),
            Vue.h("small", null, hours + " 小时"),
          ]))),
        ]);
      }),
      option("track", "本地陪伴时长统计与成长称号", "主窗口或播放窗口在前台时计时，休息和里程碑提醒需要开启统计"),
      option("self", "评论区在我的名字旁显示成长称号", "仅本机在你自己的评论旁显示当前成长称号，评论时可见，不依赖服务器"),
      option("night", "深夜护肝提示", "23:30 至次日 05:00 在前台播放视频时提醒，同一窗口每晚一次"),
      option("stretch", "喝水和伸懒腰提醒", "每段连续前台使用满 1 小时提醒一次，切到后台后重新计时"),
      option("milestones", "陪伴里程碑气泡", "累计陪伴达到 " + stages.slice(1).map(([h]) => h).join(" / ") + " 小时，升级称号时弹出"),
      Vue.h("button", {
        type: "button", class: "bc-btn",
        onClick() { removePreview = showBubble(assets, milestoneNotice(stages[1])); },
      }, "预览气泡"),
      view.bind(config, "paws", Checkbox, { label: "点赞 / 三连猫爪特效", description: "遵循系统减少动态效果偏好" }),
      ...(SHOW_RECOGNITION_SERVER_UI ? [
        view.bind(config, "badges", Checkbox, { label: "评论区猫猫认亲", description: "称号来自本机或公开名单，不代表身份认证。" }),
        field("friends", "好友 / 测试 UID", "多个 UID 用逗号分隔"),
        field("service", "认亲服务地址", "https://….workers.dev"),
        option("register", "参与自动认亲", "向所填服务公开当前 UID 与称号，不传 Cookie。关闭后停止上报，不会撤回已有记录。"),
        field("snapshot", "认亲快照 JSON URL", "https://…/uids.json.gz"),
        Vue.h("p", { class: "bc-muted" }, '两个地址留空时认亲完全离线。开启评论认亲后优先读取自定义快照，否则读取服务快照。支持 UID 数组、称号映射和 gzip。服务器可见网络 IP。'),
      ] : []),
    ],
  });
  settingsReady(view, onDispose);
}
