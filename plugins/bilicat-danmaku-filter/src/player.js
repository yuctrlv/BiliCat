import { createHover } from "./hover.js";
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
  const recent = new Map(), forced = new Map(), allowed = new Set();
  let seen = new WeakMap(), current, matches, engine, restore, hooked, menuItem, menuFrame, anchor;
  const player = () => window.biliPlayer;
  let list;
  async function block(id, text, exact = false) {
    if (ctx.signal.aborted || !id || videoKey(player()) !== id) return;
    try {
      const word = exact ? "整句：" + text : text.startsWith("/") ? "\\" + text : text;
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
    if (current !== id) hover.clear();
    if (current !== id || !config.get("quickBlock")) {
      forced.clear();
      allowed.clear();
    }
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
  function content(node) {
    return (node.querySelector(".bili-danmaku-x-high-text") || node).textContent.trim();
  }
  // 播放器的回收池会保留已经退场的 div，直到下一条弹幕复用它。
  function active(node) {
    return node?.isConnected && (!node.matches(".bili-danmaku-x-dm") ||
      node.classList.contains("bili-danmaku-x-show") || !node.closest(".bpx-player-row-dm-wrap"));
  }
  function inspect(node, counts) {
    if (!active(node)) {
      counts.delete(node);
      seen.delete(node);
      reset(node);
      return;
    }
    const text = content(node);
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
    if (!key || text.length > 512) return;
    entry.key = key;
    const manual = forced.get(key);
    if (!manual && (!config.get("deduplicate") || allowed.has(key))) return;
    const now = Date.now();
    const hit = manual || recent.get(key);
    if (!manual && (!hit || now < hit.time || now - hit.time >= 15000)) {
      if (hit) recent.delete(key);
      if (recent.size >= RECENT_LIMIT) recent.delete(recent.keys().next().value);
      recent.set(key, { node: new WeakRef(node), count: 1, time: now });
      return;
    }
    let first = hit.node?.deref();
    if (first !== node) {
      const prior = seen.get(first);
      if (!active(first) || prior?.key !== key || prior.text !== content(first) || prior.child !== first.firstChild || !first.matches(selector)) {
        first = node;
        hit.node = new WeakRef(node);
      } else node.setAttribute("data-bc-muted", "");
    }
    if (!manual || manual.children.get(node) !== entry.child) hit.count++;
    manual?.children.set(node, entry.child);
    counts.set(first, hit);
  }
  function resolveHover(node) {
    if (!current || ctx.signal.aborted || !config.get("quickBlock") || videoKey(player()) !== current) return;
    if (!active(node)) return;
    const entry = seen.get(node);
    if (!entry?.key || entry.text !== content(node) || node.hasAttribute("data-bc-muted")) return;
    return { node, ...entry, folded: forced.has(entry.key) || node.hasAttribute("data-bc-count") };
  }
  function toggleFold({ node, key, folded }) {
    recent.delete(key);
    forced.delete(key);
    if (folded) allowed.add(key);
    else allowed.delete(key);
    // 以鼠标指向的弹幕为首条，避免折叠后悬停目标消失。
    const children = new WeakMap();
    let count = 0;
    for (const line of document.querySelectorAll(selector)) {
      const entry = seen.get(line);
      if (!active(line) || entry?.key !== key || entry.text !== content(line)) continue;
      reset(line);
      if (!folded) {
        children.set(line, entry.child);
        count++;
        if (line !== node) line.setAttribute("data-bc-muted", "");
      }
    }
    if (!folded) {
      forced.set(key, { node: new WeakRef(node), count, children });
      node.setAttribute("data-bc-count", "×" + count);
    }
  }
  const hover = createHover(resolveHover, toggleFold, ({ text }) => block(current, text, true));

  function refreshEngine() {
    try { engine?.fresh?.(); } catch { /* 换源期间旧内核可能已经销毁 */ }
  }
  function sync(force = false) {
    if (ctx.signal.aborted) return;
    const id = videoKey(player());
    let next;
    try { next = player()?.danmaku?.getDanmakuX?.(); } catch { /* 内核正在重建 */ }
    hover.bind(next);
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
      // 重扫时保留已离屏的累计数，避免再次计算仍在画面中的弹幕。
      for (const hit of forced.values()) hit.node = null;
      document.querySelectorAll(selector).forEach(node => inspect(node, counts));
      commitCounts(counts);
    }
    let manifest;
    try { manifest = player()?.getManifest?.(); } catch { /* 换源中 */ }
    const host = id && config.get("danmakuList") && document.querySelector(
      manifest?.episodeId ? ".ogv_right--body" : ".ugc_right--area");
    if (host && manifest?.cid) {
      list ??= createList(block);
      list.update(host, id, manifest.cid, engine?.manager?.dataBase?.dmArray, matches.explicit);
    } else {
      list?.remove();
      list = null;
    }
    hover.update();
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
    if (node?.hasAttribute("data-bc-muted")) return;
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
    let checkHover = false;
    for (const record of records) {
      if (record.type === "attributes" && !record.target.matches(".bpx-player-dm-tip,.bili-danmaku-x-dm")) continue;
      checkHover = true;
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
    if (checkHover) hover.update();
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"] });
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
    hover.bind(undefined);
    hover.clear();
    forced.clear();
    allowed.clear();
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
