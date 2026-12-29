export function store(name) {
  const provides = window.app?.__vue_app__?._context?.provides;
  for (const key of Object.getOwnPropertySymbols(provides || {})) {
    const value = provides[key]?._s?.get?.(name);
    if (value) return value;
  }
}

export function progress(info) {
  const { current_level: level, current_exp: exp, next_exp: goal, current_min: start = 0 } = info;
  if (level === 6) return { label: "LV6 · 已满级 ✦", percent: 100, detail: "累计 " + exp + " 经验" };
  if (![level, exp, goal, start].every(Number.isFinite) || goal <= start) throw new Error("等级信息不完整");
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
    .bc-exp b {color:var(--text1)}
    .bc-exp progress {accent-color:var(--brand_pink,#ff6699);display:block;width:100%;height:9px;margin:4px 0}
    .bc-exp span {display:inline-block;margin:4px 4px 0 0;padding:0 6px;border-radius:10px;background:var(--graph_weak,#8882)}
    .bc-exp .done {color:var(--brand_pink);background:var(--brand_pink_thin,#ff66991a)}
    @container (max-width: 680px) { .bc-exp {width:100%;margin-top:12px;position:relative;top:auto;right:auto;z-index:0} }
    .login-item:has(.bc-exp) {min-height:146px}
  `;
  document.head.append(style);
  const panel = document.createElement("aside");
  panel.className = "bc-exp";
  let card, mid, controller, expiry = 0;
  async function sync() {
    const user = store("UserInfoStore")?.userInfo;
    const target = ctx.config.get("experience") && user?.isLogin &&
      document.querySelector(".app_settings .settings_content--item.login-item .user-info")?.closest(".login-item");
    if (target === card && mid === user?.mid && Date.now() < expiry) return;
    controller?.abort();
    panel.remove();
    card = target;
    mid = user?.mid;
    expiry = Date.now() + 300000;
    if (!card) return;
    controller = new AbortController();
    const request = controller;
    const { signal } = request;
    const timer = setTimeout(() => request.abort(), 9500);
    try {
      const info = user.level_info || (await read("web-interface/nav", signal)).level_info;
      const stats = progress(info);
      if (signal.aborted) return;
      panel.innerHTML = "<b></b><progress max='100'></progress><div></div>";
      panel.querySelector("b").textContent = stats.label;
      panel.querySelector("progress").value = stats.percent;
      const detail = panel.querySelector("div");
      detail.textContent = stats.detail;
      if (stats.percent < 100) detail.title = "每日白嫖上限 +15（登录5+观看5+分享5）；投满5币上限 +65（再+50）";
      card.append(panel);
      const tasks = await read("member/web/exp/reward", signal);
      if (signal.aborted) return;
      const coins = Math.min(50, Math.max(0, Number(tasks.coins) || 0));
      for (const [name, done] of [["登录 +5", tasks.login], ["观看 +5", tasks.watch], ["分享 +5", tasks.share], ["投币 " + coins + "/50", coins >= 50]]) {
        const chip = document.createElement("span");
        chip.textContent = (done ? "✓ " : "") + name;
        if (done) chip.className = "done";
        panel.append(chip);
      }
    } catch {
      if (!signal.aborted && panel.isConnected) panel.append("今日任务暂不可用");
    } finally { clearTimeout(timer); }
  }
  const timer = setInterval(sync, 1200);
  ctx.onDispose(ctx.config.onChange(key => { if (key === "experience") sync(); }));
  ctx.onDispose(() => { clearInterval(timer); controller?.abort(); panel.remove(); style.remove(); });
  sync();
}
