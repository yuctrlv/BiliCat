(() => {
  const item = ".app_home--video-item";
  const feed = ".home_recommends .app_home--video.row:not(.p_absolute)";
  const thread = "bili-comment-thread-renderer";
  const hosts = ["bili-comments", thread, "bili-comment-renderer", "bili-rich-text"];
  const marker = "data-bc-clean-feed";
  const marked = new Set();
  const roots = new Map();
  const pending = new Set();
  let active, frame, charge, live, goods, selector, removed;

  function filterCard(node) {
    if (!node.parentElement?.matches(feed)) return false;
    if (live && node.querySelector(".bili-live-card")) return true;
    const video = node.querySelector(".bili-video-card");
    if (!video) return false;
    const info = video.__vueParentComponent?.props?.info;
    if (live && (info?.goto === "live" || info?.cardType === "live")) return true;
    // 抢先看和充电专属共用图标容器，不能仅凭类名、标题或作者文字判断。
    if (!charge) return false;
    if (info?.elec_arc_type != null) return info.elec_arc_type === 1;
    return video.querySelector(".bili-video-card__icon-charge")?.textContent.trim() === "充电专属";
  }

  function pinned(node) {
    const control = node.data?.reply_control;
    return !node.root && (control?.is_up_top || control?.is_admin_top);
  }

  function filterThread(node) {
    const comment = node.shadowRoot?.querySelector("bili-comment-renderer#comment");
    const content = node.data.content;
    if (Object.values(content?.jump_url ?? {}).some(link =>
      link?.extra?.goods_item_id || link?.extra?.goods_prefetched_cache)) return true;
    // 只读主评论的内容，回复区、输入框里的购物组件不属于这条置顶。
    const body = comment?.shadowRoot?.querySelector("#content");
    const rich = body?.querySelector("bili-rich-text")?.shadowRoot;
    const product = 'a[data-type="goods"],a[type="goods"],bili-comment-goods-card,bili-comment-goods-renderer';
    return !!(body?.querySelector(product) || rich?.querySelector(product));
  }

  function mark(node, hide) {
    if (hide) {
      // 节点可能在同一帧被另一棵影子树接收，原来的标记还在，但样式不会跨树。
      const state = roots.get(node.getRootNode());
      if (!state) return;
      if (!state.style) {
        const style = document.createElement("style");
        style.textContent = `${feed} > ${item}[${marker}], ${thread}[${marker}] { display: none !important; }`;
        (state.root.head ?? state.root).append(style);
        state.style = style;
      }
      if (!node.hasAttribute(marker)) node.setAttribute(marker, "");
      marked.add(node);
    } else if (!hide && marked.delete(node)) node.removeAttribute(marker);
  }

  function scan(node) {
    if (!node.isConnected) return;
    if (node.matches(item)) return mark(node, filterCard(node));
    if (!goods) return;
    const owner = node.matches(thread) ? node : roots.get(node.getRootNode())?.owner;
    // 非置顶楼层无需为每条评论和每个富文本创建观察器。
    if (owner && !pinned(owner)) return mark(owner, false);
    if (owner) mark(owner, filterThread(owner));
    if (node.shadowRoot && (owner || node.matches("bili-comments"))) attach(node.shadowRoot, owner);
  }

  function collect(node) {
    if (node.matches?.(selector)) scan(node);
    for (const child of node.querySelectorAll?.(selector) ?? []) scan(child);
  }

  function prune() {
    removed = false;
    for (const [root, state] of roots) {
      if (root.host && !root.host.isConnected) {
        state.observer.disconnect();
        state.style?.remove();
        roots.delete(root);
      }
    }
    for (const node of marked) if (!node.isConnected) mark(node, false);
  }

  function flush() {
    frame = undefined;
    if (removed) prune();
    for (const node of pending) if (node.isConnected) collect(node);
    pending.clear();
  }

  function attach(root, owner) {
    if (roots.has(root)) return;
    const observer = new MutationObserver(records => {
      for (const record of records) {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        const card = owner ?? (charge || live ? target?.closest(item) : null);
        if (!removed && record.removedNodes.length) removed = Array.from(record.removedNodes).some(n => n.nodeType === 1);
        if (card) pending.add(card);
        if (!card || owner) {
          for (const node of record.addedNodes) if (node.nodeType === 1) pending.add(node);
        }
      }
      if ((pending.size || removed) && frame == null) frame = requestAnimationFrame(flush);
    });
    roots.set(root, { root, owner, observer });
    observer.observe(root, { childList: true, subtree: true, characterData: !!owner || charge,
      ...(owner ? { attributeFilter: ["type", "data-type"] } : {}),
    });
    collect(root);
  }

  function stop() {
    if (frame != null) cancelAnimationFrame(frame);
    frame = undefined;
    removed = false;
    pending.clear();
    for (const state of roots.values()) {
      state.observer.disconnect();
      state.style?.remove();
    }
    roots.clear();
    for (const node of marked) mark(node, false);
  }

  function update() {
    stop();
    if (!active) return;
    charge = ctx.config.get("hide-charge");
    live = ctx.config.get("hide-live");
    goods = ctx.config.get("hide-pinned-goods");
    selector = [charge || live ? item : "", goods ? hosts.join(",") : ""].filter(Boolean).join(",");
    if (selector) attach(document);
  }
  // 首屏可能先插入空标签，等自定义元素注册并创建开放影子树再接管。
  for (const tag of hosts) {
    const registry = window.customElements;
    if (registry && !registry.get(tag)) registry.whenDefined(tag).then(() => {
      if (goods) for (const root of roots.keys()) for (const node of root.querySelectorAll(tag)) scan(node);
    });
  }
  ctx.onDispose(ctx.config.onChange(update));
  ctx.onDispose(stop);
  ctx.onActiveChange(value => { active = value; update(); });
})();
