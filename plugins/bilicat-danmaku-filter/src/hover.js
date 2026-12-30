// 原生操作条复用同一节点，文字在 mouseEnter 暂停的弹幕上，条内的数字是点赞数。
const selector = ".bpx-player-dm-tip:not(.bpx-player-dm-tip-patch):not(.bpx-player-hide)";
const paused = ".bili-danmaku-x-dm.bili-danmaku-x-paused";
const foldIcon = "M5 4l7 5 7-5M5 20l7-5 7 5M3 12h18";
const resumeIcon = "M5 9l7-5 7 5M5 15l7 5 7-5";

export function createHover(resolve, toggle, block) {
  let bar, target, fold, mute;
  function clear() {
    if (!bar) return;
    for (const button of [fold, mute]) {
      button.onclick = button.onpointerdown = null;
      button.remove();
    }
    bar = target = fold = mute = null;
  }
  function button(action) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "bc-dm-action";
    el.onpointerdown = e => e.stopPropagation();
    el.onclick = e => {
      e.stopPropagation();
      const live = resolve();
      if (!bar?.matches(selector) || !target?.matches(paused) || !live ||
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
    const live = tip && resolve();
    if (!live) return clear();
    if (bar !== tip || fold.parentElement !== tip || mute.parentElement !== tip) {
      clear();
      bar = tip;
      fold = button(toggle);
      mute = button(block);
      mute.classList.add("bc-dm-block");
      label(mute, "屏蔽此句（本视频）", "M5 5l14 14M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0");
    }
    target = live.node;
    fold.setAttribute("aria-pressed", String(live.folded));
    if (live.folded) label(fold, "取消折叠，继续显示", resumeIcon);
    else label(fold, "折叠同类为 ×N", foldIcon);
  }
  return { update, clear };
}

export function hoveredLine(engine) {
  const active = engine?.manager?.visualArray?.find?.(dm => dm?.isHover && dm.element?.matches?.(paused));
  return active?.element || document.querySelector(paused);
}
