import { store } from "./account.js";

export function episode(ugc, player) {
  const series = window.BiliComponents.readSeries(ugc, player);
  if (!series || !(ugc.ugcReload || ugc.ugcChange)) return;
  const { list, index } = series;
  return { prev: index > 0, next: index < list.length - 1, go: offset => series.go(index + offset) };
}

let settingsView, pendingUntil = 0;
function reveal() {
  if (!settingsView || Date.now() > pendingUntil) return;
  pendingUntil = 0;
  settingsView.openSection();
  requestAnimationFrame(() => {
    document.querySelector(".bc-episode-anchor")?.animate(
      [{ background: "#ff669955" }, { background: "transparent" }], 2200);
  });
}

export function settingsReady(view, onDispose) {
  settingsView = view;
  onDispose(() => { if (settingsView === view) settingsView = null; });
  reveal();
}

export function mountNavigation(ctx) {
  const { config } = ctx;
  const style = document.createElement("style");
  document.head.append(style);
  const help = document.createElement("div");
  help.className = "bc-episode-help";
  help.innerHTML = '<button type="button" class="bc-btn" aria-label="切集帮助">?</button><div>开启接管后，&lt; 和 &gt; 分别切换上一集和下一集，首尾不循环。<br><button type="button" class="bc-btn">前往设置 →</button><button type="button" class="bc-btn">不再提示</button></div>';
  const [toggle, open, close] = help.querySelectorAll("button");
  const report = error => window.BiliComponents.Toast.show({ content: error.message });
  function show(value) {
    help.classList.toggle("open", value);
    toggle.setAttribute("aria-expanded", String(value));
    if (value) {
      const box = toggle.getBoundingClientRect();
      help.lastElementChild.style.left = Math.max(8, Math.min(box.left, window.innerWidth - 290)) + "px";
      help.lastElementChild.style.top = box.bottom + 6 + "px";
    }
  }
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick"]) {
    help.addEventListener(type, e => e.stopPropagation());
  }
  const outside = e => { if (!help.contains(e.target)) show(false); };
  const escape = e => {
    if (e.key === "Escape" && help.classList.contains("open")) {
      e.stopPropagation();
      show(false);
      toggle.focus();
    }
  };
  document.addEventListener("click", outside, true);
  document.addEventListener("keydown", escape, true);
  toggle.onclick = () => show(!help.classList.contains("open"));
  open.onclick = () => { show(false); ctx.ipc.invoke("settings").catch(report); };
  close.onclick = () => config.set("hint", false).catch(report);
  let group;
  const current = () => episode(store("useUgcStore"), store("usePlayerStore"));
  function click(event) {
    const arrow = event.target.closest?.(".app_player--header-left .app-changep .app-changep--icon:is(.change-left,.change-right)");
    if (!arrow || !config.get("episodes")) return;
    const state = current();
    if (!state) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    state.go(arrow.classList.contains("change-left") ? -1 : 1);
  }
  const titles = new Map();
  function clear() {
    group?.removeAttribute("data-bc-step");
    group?.removeAttribute("data-bc-help");
    for (const [arrow, original] of titles) arrow.title = original;
    titles.clear();
    show(false);
    help.remove();
  }
  function sync() {
    const next = document.querySelector(".app_player--header-left .app-changep");
    if (group !== next) { clear(); group = next; }
    if (!group) return;
    const state = current();
    if (state && config.get("episodes")) {

      const step = !state.prev ? "first" : !state.next ? "last" : "both";
      if (group.dataset.bcStep !== step) group.dataset.bcStep = step;
      for (const arrow of group.querySelectorAll(".app-changep--icon")) {
        if (!titles.has(arrow)) titles.set(arrow, arrow.title);
        const label = arrow.classList.contains("change-left") ? "上一集" : "下一集";
        if (arrow.title !== label) arrow.title = label;
      }
    } else if (titles.size || group.hasAttribute("data-bc-step")) clear();
    if (state && config.get("hint")) {
      if (group.dataset.bcHelp !== "") group.dataset.bcHelp = "";
      if (group.nextElementSibling !== help) group.after(help);
    } else if (help.isConnected) {
      show(false);
      group.removeAttribute("data-bc-help");
      help.remove();
    }
  }
  function refresh() {
    style.textContent = (config.get("hideArrows") ? `
      .app_sidebar--pages-back.deactive {visibility:hidden!important;pointer-events:none!important}
      .app_player--header-left .app-changep:not([data-bc-step]) .app-changep--icon.app-changep-disabled {display:none!important}
    ` : "") + `
      .app_player--header-left .app-changep[data-bc-step] {display:flex!important;pointer-events:auto!important;visibility:visible!important;opacity:1!important;min-width:22px;z-index:30}
      .app_player--header-left .app-changep[data-bc-step] .app-changep--icon {display:inline-flex!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important;cursor:pointer}
      .app_player--header-left .app-changep[data-bc-step=first] .change-left,.app_player--header-left .app-changep[data-bc-step=last] .change-right {opacity:.32!important;cursor:default}
      .bc-episode-help {display:inline-flex;align-self:center;flex:none;margin-left:7px;align-items:center;z-index:31;-webkit-app-region:no-drag;line-height:20px}
      .bc-episode-help button {border:0;cursor:pointer;border-radius:10px;background:#ff669920;color:var(--brand_pink,#ff6699);margin:5px 4px 0 0;padding:3px 9px}
      .bc-episode-help>button {font:600 12px/22px sans-serif;padding:0;width:22px;min-height:22px;border-radius:7px;margin:0;color:var(--text2);background:var(--graph_bg_regular,#8882);-webkit-app-region:no-drag}
      .bc-episode-help>div {display:none;position:fixed;z-index:9999;-webkit-app-region:no-drag;box-shadow:0 5px 20px #0004;border-radius:12px;background:var(--bg1,#242529);color:var(--text1,#fff);padding:12px;width:250px;white-space:normal;font-size:13px}
      .bc-episode-help.open>div {display:block}
    `;
    sync();
  }
  document.addEventListener("click", click, true);
  const timer = location.pathname.endsWith("/player.html") && setInterval(sync, 450);
  ctx.onDispose(config.onChange(key => {
    if (["hint","episodes","hideArrows"].includes(key)) refresh();
    if (key === "openSettings" && location.pathname.endsWith("/index.html")) {
      const router = window.app?.__vue_app__?.config?.globalProperties?.$router;
      pendingUntil = Date.now() + 10000;
      if (location.hash.startsWith("#/page/settings")) reveal();
      else Promise.resolve(router?.push("/page/settings")).catch(report);
    }
  }));
  ctx.onDispose(() => {
    document.removeEventListener("click", outside, true);
    document.removeEventListener("keydown", escape, true);
    clearInterval(timer);
    document.removeEventListener("click", click, true);
    clear();
    style.remove();
  });
  refresh();
}
