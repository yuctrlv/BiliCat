// dialog-wrap 复用同一操作条，条内的数字是点赞数。只有 show* 且未 hide 时可操作。
const selector = ".bpx-player-dm-tip:not(.bpx-player-dm-tip-patch):not(.bpx-player-hide)" +
  ":is(.bpx-player-showB,.bpx-player-showT,.bpx-player-showL,.bpx-player-showR,.bpx-player-showLT,.bpx-player-showRT)";
const paused = ".bili-danmaku-x-dm.bili-danmaku-x-paused";
const foldIcon = "M5 4l7 5 7-5M5 20l7-5 7 5M3 12h18";
const resumeIcon = "M5 9l7-5 7 5M5 15l7 5 7-5";

export function createHover(resolve, toggle, block) {
  let bar, child, target, fold, mute, suppressed;
  let engine, search, restore, candidate;

  // 官方按 visualArray 的逻辑坐标命中，CSS 隐藏不会改变它。只过滤返回值，
  // 保留原数组和轨道，取消折叠后同一对象可以立即重新命中。
  function bind(next) {
    if (engine === next && next?.searchAreaDanmaku === search) return;
    restore?.();
    clear();
    engine = next;
    restore = undefined;
    const native = search = next?.searchAreaDanmaku;
    if (typeof native !== "function") return;
    const own = Object.hasOwn(next, "searchAreaDanmaku");
    function hitTest(...args) {
      const hits = native.apply(this, args);
      if (search !== hitTest || !Array.isArray(hits)) return hits;
      const visible = hits.filter(dm => !dm?.element?.hasAttribute?.("data-bc-muted"));
      // 暂停播放时官方跳过 mouseEnter。按原生排序选取最上层，悬浮条
      // 出现后锁定该目标，避免鼠标移向按钮时误操作另一条弹幕。
      candidate = undefined;
      for (const dm of visible) {
        if (!dm?.mouseEnter || !dm.element || dm.textData?.modeInfo?.isUpSlogan ||
            (dm.textData?.likes && !dm.textData.isHighLike)) continue;
        if (!candidate || (dm.index2hover ? dm.index2hover >= candidate.index2hover :
            (dm.showTime ?? 0) >= (candidate.showTime ?? 0))) candidate = dm;
      }
      return visible;
    }
    if (!Reflect.set(next, "searchAreaDanmaku", hitTest)) return;
    search = hitTest;
    restore = () => {
      if (next.searchAreaDanmaku !== hitTest) return;
      if (own) Reflect.set(next, "searchAreaDanmaku", native);
      else Reflect.deleteProperty(next, "searchAreaDanmaku");
    };
  }
  function removeButtons() {
    if (!bar) return;
    bar.style.removeProperty("--bc-tip-x");
    for (const button of [fold, mute]) {
      button.onclick = button.onpointerdown = null;
      button.remove();
    }
    bar = fold = mute = null;
  }
  function clear() {
    removeButtons();
    suppressed?.removeAttribute("data-bc-suppressed");
    suppressed = target = child = candidate = null;
  }
  function hovered() {
    return engine?.manager?.visualArray?.find?.(dm => dm?.isHover)?.element ||
      document.querySelector(paused) || (target ? (target.firstChild === child ? target : null) : candidate?.element);
  }
  function button(action) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "bc-dm-action";
    el.onpointerdown = e => e.stopPropagation();
    el.onclick = e => {
      e.stopPropagation();
      const live = resolve(hovered());
      if (!bar?.matches(selector) || !live || live.child !== child ||
          live.node !== target || !target.isConnected || !bar.isConnected) return;
      action(live);
      update();
    };
    bar.append(el);
    return el;
  }
  function label(el, title, path) {
    if (el.title === title) return;
    el.title = title;
    el.setAttribute("aria-label", title);
    el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' + path + '"/></svg>';
  }
  function update() {
    const tip = document.querySelector(selector);
    if (!tip) {
      // 命中和显示之间有 150ms 延迟，尚未显示时保留候选。
      if (bar || suppressed) clear();
      return;
    }
    if ((bar && bar !== tip) || (suppressed && suppressed !== tip)) clear();
    const node = hovered();
    if (node?.hasAttribute("data-bc-muted")) {
      removeButtons();
      target = node;
      child = node.firstChild;
      suppressed = tip;
      tip.setAttribute("data-bc-suppressed", "");
      return;
    }
    if (suppressed) clear();
    const live = resolve(node);
    if (!live) return clear();
    if (bar !== tip || fold.parentElement !== tip || mute.parentElement !== tip) {
      removeButtons();
      bar = tip;
      fold = button(toggle);
      mute = button(block);
      mute.classList.add("bc-dm-block");
      label(mute, "屏蔽此句（本视频）", "M5 5l14 14M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0");
    }
    target = live.node;
    child = live.child;
    if (tip.style.left && tip.style.getPropertyValue("--bc-tip-x") !== tip.style.left) {
      tip.style.setProperty("--bc-tip-x", tip.style.left);
    }
    fold.setAttribute("aria-pressed", String(live.folded));
    if (live.folded) label(fold, "取消折叠，继续显示", resumeIcon);
    else label(fold, "折叠同类为 ×N", foldIcon);
  }
  return { update, clear, bind };
}
