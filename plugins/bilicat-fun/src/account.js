export function store(name) {
  const app = window.app?.__vue_app__;
  const direct = app?.config?.globalProperties?.$pinia?._s?.get?.(name);
  if (direct) return direct;
  const provides = app?._context?.provides;
  for (const key of Object.getOwnPropertySymbols(provides || {})) {
    const value = provides[key]?._s?.get?.(name);
    if (value) return value;
  }
}

export function progress(info) {
  const { current_level: level, current_exp: exp, next_exp: goal, current_min: start = 0 } = info;
  if (!Number.isInteger(level) || level < 0 || level > 6 || !Number.isSafeInteger(exp) || exp < 0) throw new Error("等级信息不完整");
  if (level === 6) return { label: "LV6 · 已满级 ✦", percent: 100, detail: "累计 " + exp + " 经验" };
  if (![goal, start].every(Number.isSafeInteger) || start < 0 || goal <= start) throw new Error("等级信息不完整");
  const left = Math.max(0, goal - exp);
  return {
    label: "LV" + level + " → LV" + (level + 1) + "　" + exp + " / " + goal,
    percent: Math.max(0, Math.min(100, (exp - start) * 100 / (goal - start))),
    detail: "还差 " + left + " 经验 · 不投币(+15/天)约 " + Math.ceil(left / 15) + " 天 · 投满币(+65/天)约 " + Math.ceil(left / 65) + " 天",
  };
}

async function read(path, signal) {
  const res = await fetch("https://api.bilibili.com/x/" + path, { credentials: "include", redirect: "error", signal });
  if (!res.ok) throw new Error();
  const json = await res.json();
  if (json.code !== 0 || !json.data) throw new Error();
  return json.data;
}

function localDay(now) {
  const date = new Date(now);
  const pad = n => String(n).padStart(2, "0");
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
}

// 仅在当前渲染进程中复用最近一次完整响应。
let cache;

export function mountAccount(ctx) {
  const style = document.createElement("style");
  style.textContent = `
    .app_settings .settings_content--item.login-item {position:relative;overflow:visible!important;z-index:3;container-type:inline-size}
    .app_settings .login-item > .flex_start {position:relative;z-index:2;overflow:visible!important}
    .app_settings .login-item .user-info {overflow:visible!important}
    .app_settings .login-item .bl-account-switcher {position:relative;z-index:1}
    body .base_popover:has(.settings-acc-dropdown), body .dropdown_select--content.settings-acc-dropdown {
      z-index:10010!important;opacity:1!important;background:var(--bg1_float,var(--bg1,#fff))!important;box-shadow:0 6px 22px #0003}
    body .settings-acc-dropdown .dropdown_select--option {opacity:1!important}
    body .base_popover:has(.settings-acc-dropdown) {transition:none!important;animation:none!important}
    .bc-exp {font-size:12px;line-height:1.65;width: min(46%,360px);position:absolute;right:20px;top:15px;z-index:3;color:var(--text2)}
    .bc-exp button {float:right;display:grid;place-items:center;width:22px;height:22px;border:0;border-radius:50%;color:inherit;background:transparent;cursor:pointer}
    .bc-exp button:hover {background:var(--brand_pink_thin,#ff66991a);color:var(--brand_pink)}
    .bc-exp button:disabled svg {animation:bc-exp-spin .85s linear infinite}
    @keyframes bc-exp-spin {to {transform:rotate(360deg)}}
    .bc-exp b {color:var(--text1)}
    .bc-exp progress {accent-color:var(--brand_pink,#ff6699);display:block;width:100%;height:9px;margin:4px 0}
    .bc-exp span {display:inline-block;margin:4px 4px 0 0;padding:0 6px;border-radius:10px;background:var(--graph_weak,#8882)}
    .bc-exp .done {color:var(--brand_pink);background:var(--brand_pink_thin,#ff66991a)}
    @container (max-width: 680px) { .bc-exp {width:100%;margin-top:12px;position:relative;top:auto;right:auto;z-index:0} }
    .login-item:has(.bc-exp) {min-height:146px}
  `;
  const panel = document.createElement("aside");
  panel.className = "bc-exp";
  const button = document.createElement("button");
  button.type = "button";
  button.title = "刷新经验和今日任务";
  button.setAttribute("aria-label", button.title);
  button.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/></svg>';
  let card, mid, day, controller, checkedAt, expiry = 0, lastClick = -Infinity;
  function render(stats, tasks, message = "") {
    panel.replaceChildren(button);
    if (stats) {
      const label = document.createElement("b");
      label.textContent = stats.label;
      const bar = document.createElement("progress");
      bar.max = 100;
      bar.value = stats.percent;
      const detail = document.createElement("div");
      detail.textContent = stats.detail;
      if (stats.percent < 100) detail.title = "每日白嫖上限 +15（登录5+观看5+分享5）；投满5币上限 +65（再+50）";
      panel.append(label, bar, detail);
    }
    if (tasks) {
      // reward.coins 是经验值，不能再乘以每枚硬币的经验。
      const coins = tasks.coins;
      for (const [name, done] of [["登录 +5", tasks.login], ["观看 +5", tasks.watch], ["分享 +5", tasks.share], ["投币 " + coins + "/50", coins >= 50]]) {
        const chip = document.createElement("span");
        chip.textContent = (done ? "✓ " : "") + name;
        if (done) chip.className = "done";
        panel.append(chip);
      }
    }
    if (message) panel.append(message);
    if (panel.parentNode !== card) card.append(panel);
  }
  async function sync(force = false) {
    const user = store("UserInfoStore")?.userInfo;
    const target = ctx.config.get("experience") && user?.isLogin && user.mid &&
      document.querySelector(".app_settings .settings_content--item.login-item .user-info")?.closest(".login-item");
    const now = Date.now(), today = localDay(now);
    const changed = target !== card || mid !== user?.mid || day !== today || now < checkedAt;
    checkedAt = now;
    if (!changed && !force && (controller || now < expiry)) return;
    controller?.abort();
    controller = null;
    if (changed) {
      panel.remove();
      lastClick = -Infinity;
    }
    card = target;
    mid = user?.mid;
    day = today;
    if (!card || cache?.mid !== mid || cache.day !== day || cache.time > now) cache = null;
    if (!card) return;
    button.disabled = false;
    if (cache && !force && now - cache.time < 90000) {
      expiry = cache.time + 300000;
      return render(cache.stats, cache.tasks);
    }
    if (cache) render(cache.stats, cache.tasks);
    else render(null, null, "正在刷新…");
    button.disabled = true;
    const request = controller = new AbortController();
    const { signal } = request;
    const timer = setTimeout(() => request.abort(), 9500);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    expiry = now + 300000;
    try {
      const [nav, tasks] = await Promise.all([
        read("web-interface/nav", signal).catch(() => null),
        read("member/web/exp/reward", signal).catch(() => null),
      ]);
      if (request !== controller || ctx.signal?.aborted) return;
      const current = store("UserInfoStore")?.userInfo;
      if (!current?.isLogin || current.mid !== mid || localDay(Date.now()) !== day) return;
      if (nav && (!nav.isLogin || String(nav.mid) !== String(mid))) {
        cache = null;
        return render(null, null, "账号状态已变化，请刷新");
      }
      const stats = progress(nav?.level_info || current.level_info);
      const valid = Number.isInteger(tasks?.coins) && tasks.coins >= 0 && tasks.coins <= 50 &&
        ["login", "watch", "share"].every(key => typeof tasks[key] === "boolean");
      if (nav && valid) cache = { mid, day, time: now, stats, tasks };
      else cache = null;
      render(stats, nav && valid ? tasks : null, !valid ? "今日任务暂不可用" : !nav ? "等级刷新失败，请重试" : "");
    } catch {
      if (request === controller) render(null, null, "经验暂不可用，请重试");
    } finally {
      clearTimeout(timer);
      if (request === controller) {
        controller = null;
        button.disabled = false;
      }
    }
  }
  button.onclick = () => {
    const now = Date.now();
    if (controller || (now >= lastClick && now - lastClick < 2000)) return;
    lastClick = now;
    sync(true);
  };
  // 前台定点刷新，后台休眠或系统时钟变化由轮询和回到前台时的检查补足。
  let midnight, timer;
  function scheduleMidnight() {
    clearTimeout(midnight);
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    midnight = setTimeout(resume, Math.max(1, next.getTime() - Date.now()));
  }
  function resume() {
    scheduleMidnight();
    sync();
  }
  function stop() {
    clearInterval(timer);
    timer = undefined;
    clearTimeout(midnight);
    document.removeEventListener("visibilitychange", resume);
    controller?.abort();
    controller = null;
    card = null;
    panel.remove();
    style.remove();
  }
  function update() {
    if (ctx.config.get("experience") !== true) {
      cache = null;
      return stop();
    }
    if (timer == null) {
      document.head.append(style);
      scheduleMidnight();
      document.addEventListener("visibilitychange", resume);
      timer = setInterval(sync, 1200);
    }
    sync();
  }
  ctx.onDispose(ctx.config.onChange(key => { if (key === "experience") update(); }));
  ctx.onDispose(() => { stop(); button.onclick = null; });
  update();
}
