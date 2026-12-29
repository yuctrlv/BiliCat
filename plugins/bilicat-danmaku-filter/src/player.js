import { videoKey, matcher, normalize, save } from "./rules.js";

const selector = ".bili-danmaku-x-dm,.bpx-player-row-dm-wrap [role=comment],.b-danmaku,.bpx-player-adv-dm-wrap > div > *,.bpx-player-bas-dm-wrap .bas-danmaku-item-text";
const marker = "[data-bc-muted],[data-bc-count]";
function reset(node) {
  node.removeAttribute("data-bc-muted");
  node.removeAttribute("data-bc-count");
}

export function mountPlayer(ctx, panel) {
  const { config } = ctx;
  const recent = new Map();
  let seen = new WeakMap(), current, matches, engine, restore, menuItem, anchor;
  const player = () => window.biliPlayer;
  function updateRules(id) {
    current = id;
    matches = matcher(config, id);
    recent.clear();
    seen = new WeakMap();
    menuItem?.remove();
    document.querySelectorAll(marker).forEach(reset);
  }
  function inspect(node) {
    const text = node.textContent.trim();
    // 播放器会回收同一 div，再写入完全相同的文字。
    const previous = seen.get(node);
    if (previous?.text === text && previous.child === node.firstChild) return;
    seen.set(node, { text, child: node.firstChild });
    reset(node);
    if (!text) return;
    if (matches(text)) return node.setAttribute("data-bc-muted", "");
    if (!config.get("deduplicate")) return;
    const key = normalize(text);
    if (!key) return;
    const now = Date.now();
    const hit = recent.get(key);
    if (!hit || now - hit.time >= 15000) {
      recent.set(key, { node, count: 1, time: now });
      return;
    }
    if (hit.node === node) {
      node.setAttribute("data-bc-count", "×" + ++hit.count);
      return;
    }
    if (!hit.node.isConnected || !hit.node.matches(selector) || normalize(hit.node.textContent) !== key) {
      hit.node = node;
    } else node.setAttribute("data-bc-muted", "");
    hit.node.setAttribute("data-bc-count", "×" + ++hit.count);
  }
  function sync(force = false) {
    const id = videoKey(player());
    let next;
    try { next = player()?.danmaku?.getDanmakuX?.(); } catch { /* 内核正在重建 */ }
    const changed = force || current !== id || next !== engine;
    if (changed) updateRules(id);
    if (next !== engine) {
      restore?.();
      restore = null;
      engine = next;
      const fn = engine?.config?.fn;
      const native = fn?.filter;
      if (typeof native === "function") {
        // 保留原生屏蔽原因。每次读取当前视频，换源时不等待轮询。
        function filter(dm, ...args) {
          const result = native.call(this, dm, ...args);
          if (result) return result;
          const key = videoKey(player());
          if (key !== current) sync();
          return matches(String(dm?.text || dm?.content || "")) ? 12 : result;
        }
        if (Reflect.set(fn, "filter", filter)) {
          restore = () => { if (fn.filter === filter) Reflect.set(fn, "filter", native); };
        }
      }
    }
    if (changed) {
      engine?.fresh?.();
      document.querySelectorAll(selector).forEach(inspect);
    }
    const more = document.querySelector(".bpx-player-dm-setting-left-more");
    if (more && more.previousElementSibling !== panel.node) more.before(panel.node);
    if (anchor !== more || panel.id !== id) panel.switchVideo(id);
    anchor = more;
    for (const [key, hit] of recent) if (Date.now() - hit.time >= 15000) recent.delete(key);
  }

  // 弹幕层默认不接收鼠标事件，按实际屏幕坐标命中，再加入原生右键菜单。
  function context(event) {
    menuItem?.remove();
    const id = videoKey(player());
    if (!config.get("quickBlock") || !id) return;
    const { clientX: x, clientY: y } = event;
    let node = event.target.closest(selector);
    if (!node && !event.target.closest(".bpx-player-container,.bpx-player-video-area")) return;
    node ||= [...document.querySelectorAll(selector)].find(el => {
      const box = el.getBoundingClientRect();
      return !el.hasAttribute("data-bc-muted") && x >= box.left && x < box.right && y >= box.top && y < box.bottom
        && getComputedStyle(el).visibility !== "hidden";
    });
    const text = node?.textContent.trim();
    if (!text) return;
    const item = document.createElement("button");
    menuItem = item;
    item.type = "button";
    item.className = "bc-btn bc-dm-quick";
    item.textContent = "仅本视频屏蔽此句";
    item.title = text;
    item.onclick = async e => {
      e.stopPropagation();
      item.remove();
      if (videoKey(player()) !== id || !config.get("quickBlock")) return;
      try {
        const word = text.startsWith("/") ? "\\" + text : text;
        await save(config, id, [...(config.get("videoWords")[id] || []), word]);
      } catch (error) { window.BiliComponents.Toast.show({ content: error.message }); }
    };
    requestAnimationFrame(() => {
      if (ctx.signal.aborted || menuItem !== item || videoKey(player()) !== id) return;
      const menu = [...document.querySelectorAll(".bpx-player-contextmenu")].find(el =>
        !el.closest(".bpx-player-auxiliary") && (!el.checkVisibility || el.checkVisibility({ checkVisibilityCSS: true })));
      if (menu) menu.prepend(item);
      else {
        item.style.cssText = "position:fixed;z-index:99999;left:" + Math.max(0, Math.min(x, innerWidth - 175)) + "px;top:" + Math.max(0,y-40) + "px";
        (document.fullscreenElement || document.body).append(item);
      }
    });
  }
  function dismiss(e) {
    if (menuItem && e.target !== menuItem && (e.type !== "keydown" || e.key === "Escape")) {
      menuItem.remove();
      menuItem = null;
    }
  }
  const observer = new MutationObserver(records => {
    if (ctx.signal.aborted || (!anchor && !engine && !player() && location.pathname.endsWith("/index.html"))) return;
    if (videoKey(player()) !== current) sync();
    for (const record of records) {
      const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const line = parent?.closest(selector);
      if (line) inspect(line);
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) {
          const owner = node.parentElement?.closest(selector);
          if (owner && owner !== line) inspect(owner);
          continue;
        }
        if (node.matches(selector)) inspect(node);
        else node.querySelectorAll(selector).forEach(inspect);
      }
    }
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  document.addEventListener("contextmenu", context, true);
  document.addEventListener("pointerdown", dismiss, true);
  document.addEventListener("keydown", dismiss, true);
  const timer = setInterval(sync, 400);
  ctx.onDispose(config.onChange(() => sync(true)));
  ctx.onDispose(() => {
    clearInterval(timer);
    observer.disconnect();
    document.removeEventListener("contextmenu", context, true);
    document.removeEventListener("pointerdown", dismiss, true);
    document.removeEventListener("keydown", dismiss, true);
    menuItem?.remove();
    restore?.();
    document.querySelectorAll(marker).forEach(reset);
    engine?.fresh?.();
  });
  sync();
}
