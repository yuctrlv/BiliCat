import { videoKey, matcher, ruleList, save } from "./rules.js";
import { createList } from "./list.js";

const selector = ".bili-danmaku-x-dm,.bpx-player-row-dm-wrap [role=comment],.b-danmaku,.bpx-player-adv-dm-wrap > div > *,.bpx-player-bas-dm-wrap .bas-danmaku-item-text";
const marker = "[data-bc-muted],[data-bc-count]";
const RECENT_LIMIT = 4096;
function reset(node) {
  node.removeAttribute("data-bc-muted");
  node.removeAttribute("data-bc-count");
}

export function mountPlayer(ctx, panel) {
  const { config } = ctx;
  const recent = new Map();
  let seen = new WeakMap(), current, matches, engine, restore, hooked, menuItem, menuFrame, anchor;
  const player = () => window.biliPlayer;
  let list;
  async function block(id, text) {
    if (ctx.signal.aborted || !id || videoKey(player()) !== id) return;
    try {
      const word = text.startsWith("/") ? "\\" + text : text;
      await save(config, id, [...ruleList(config, id), word]);
    } catch (error) {
      if (!ctx.signal.aborted) window.BiliComponents.Toast.show({ content: error.message });
    }
  }
  function closeMenu() {
    if (menuFrame != null) cancelAnimationFrame(menuFrame);
    menuFrame = null;
    menuItem?.remove();
    menuItem = null;
  }
  function updateRules(id) {
    current = id;
    matches = matcher(config, id);
    recent.clear();
    seen = new WeakMap();
    closeMenu();
    document.querySelectorAll(marker).forEach(reset);
  }
  // 同一批变更中即使有上千次命中，也只更新一次首条弹幕的计数。
  function commitCounts(counts) {
    for (const [node, hit] of counts) node.setAttribute("data-bc-count", "×" + hit.count);
  }
  function inspect(node, counts) {
    if (!node.isConnected) return;
    const text = node.textContent.trim();
    // 播放器会回收同一 div，再写入完全相同的文字。
    const previous = seen.get(node);
    if (previous?.text === text && previous.child === node.firstChild) return;
    const entry = { text, child: node.firstChild };
    seen.set(node, entry);
    counts.delete(node);
    reset(node);
    if (!text) return;
    const { muted, key } = matches.inspect(text);
    if (muted) return node.setAttribute("data-bc-muted", "");
    if (!key || text.length > 512 || !config.get("deduplicate")) return;
    entry.key = key;
    const now = Date.now();
    const hit = recent.get(key);
    if (!hit || now < hit.time || now - hit.time >= 15000) {
      if (hit) recent.delete(key);
      if (recent.size >= RECENT_LIMIT) recent.delete(recent.keys().next().value);
      recent.set(key, { node: new WeakRef(node), count: 1, time: now });
      return;
    }
    let first = hit.node.deref();
    if (first !== node) {
      const prior = seen.get(first);
      if (!first?.isConnected || prior?.key !== key || prior.text !== first.textContent.trim() || !first.matches(selector)) {
        first = node;
        hit.node = new WeakRef(node);
      } else node.setAttribute("data-bc-muted", "");
    }
    hit.count++;
    counts.set(first, hit);
  }
  function refreshEngine() {
    try { engine?.fresh?.(); } catch { /* 换源期间旧内核可能已经销毁 */ }
  }
  function sync(force = false) {
    if (ctx.signal.aborted) return;
    const id = videoKey(player());
    let next;
    try { next = player()?.danmaku?.getDanmakuX?.(); } catch { /* 内核正在重建 */ }
    const fn = next?.config?.fn;
    const rebind = next !== engine || (typeof fn?.filter === "function" ? fn.filter : undefined) !== hooked;
    const changed = force || current !== id || rebind;
    if (changed) updateRules(id);
    if (rebind) {
      restore?.();
      restore = null;
      hooked = undefined;
      engine = next;
      const native = fn?.filter;
      if (typeof native === "function") {
        // 保留原生屏蔽原因。每次读取当前视频，换源时不等待轮询。
        function filter(dm, ...args) {
          const result = native.call(this, dm, ...args);
          if (result || ctx.signal.aborted || hooked !== filter) return result;
          const key = videoKey(player());
          if (key !== current) sync();
          const text = dm?.text || dm?.content;
          return typeof text === "string" && matches(text) ? 12 : result;
        }
        if (Reflect.set(fn, "filter", filter)) {
          hooked = filter;
          restore = () => { if (fn.filter === filter) Reflect.set(fn, "filter", native); };
        } else hooked = native;
      }
    }
    if (changed) {
      refreshEngine();
      const counts = new Map();
      document.querySelectorAll(selector).forEach(node => inspect(node, counts));
      commitCounts(counts);
    }
    let manifest;
    try { manifest = player()?.getManifest?.(); } catch { /* 换源中 */ }
    const host = id && config.get("danmakuList") && document.querySelector(
      manifest?.episodeId ? ".ogv_right--body" : ".ugc_right--area");
    if (host && manifest?.cid) {
      list ??= createList(block);
      list.update(host, id, manifest.cid, engine?.manager?.dataBase?.dmArray);
    } else {
      list?.remove();
      list = null;
    }
    const more = document.querySelector(".bpx-player-dm-setting-left-more");
    if (more && more.previousElementSibling !== panel.node) more.before(panel.node);
    if (!more && anchor) panel.node.remove();
    if (anchor !== more || panel.id !== id) panel.switchVideo(id);
    anchor = more;
    const now = Date.now();
    for (const [key, hit] of recent) {
      if (now >= hit.time && now - hit.time < 15000) break;
      recent.delete(key);
    }
  }

  // 弹幕层默认不接收鼠标事件，按实际屏幕坐标命中，再加入原生右键菜单。
  function context(event) {
    closeMenu();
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
      if (ctx.signal.aborted || item !== menuItem) return;
      closeMenu();
      if (videoKey(player()) !== id || !config.get("quickBlock")) return;
      await block(id, text);
    };
    menuFrame = requestAnimationFrame(() => {
      menuFrame = null;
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
      closeMenu();
    }
  }
  const observer = new MutationObserver(records => {
    if (ctx.signal.aborted || (!anchor && !engine && !player() && location.pathname.endsWith("/index.html"))) return;
    if (videoKey(player()) !== current) sync();
    const counts = new Map();
    for (const record of records) {
      const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const line = parent?.closest(selector);
      if (line) inspect(line, counts);
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) {
          const owner = node.parentElement?.closest(selector);
          if (owner && owner !== line) inspect(owner, counts);
          continue;
        }
        if (node.matches(selector)) inspect(node, counts);
        else node.querySelectorAll(selector).forEach(child => inspect(child, counts));
      }
    }
    commitCounts(counts);
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  document.addEventListener("contextmenu", context, true);
  document.addEventListener("pointerdown", dismiss, true);
  document.addEventListener("keydown", dismiss, true);
  const timer = setInterval(sync, 400);
  ctx.onDispose(config.onChange(() => sync(true)));
  ctx.onDispose(() => {
    clearInterval(timer);
    list?.remove();
    list = null;
    observer.disconnect();
    document.removeEventListener("contextmenu", context, true);
    document.removeEventListener("pointerdown", dismiss, true);
    document.removeEventListener("keydown", dismiss, true);
    closeMenu();
    recent.clear();
    restore?.();
    document.querySelectorAll(marker).forEach(reset);
    refreshEngine();
  });
  sync();
}
