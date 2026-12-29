// 由主进程序列化到直播间所在帧，不引用模块作用域。
module.exports = function playerInput(enabled) {
  const win = document.defaultView;
  const key = "__bilicatLivePlayerInput";
  const room = location.pathname;
  if (!enabled || win[key]?.room !== room) win[key]?.dispose();
  if (!enabled) return;
  if (win[key]) return win[key].sync();
  let disposed = false;

  const slot = document.createElement("div");
  slot.id = "bilicat-live-danmaku";
  slot.innerHTML = '<div><input type="text" aria-label="发弹幕" autocomplete="off"><button type="button">发送</button></div>';
  const input = slot.querySelector("input");
  const button = slot.querySelector("button");
  const style = document.createElement("style");
  // 原生 right-area 是 row-reverse，最后一项只分得左右按钮之间的剩余空间。
  style.textContent = `
    body:has(#bilicat-live-danmaku:not([data-collapsed])) .fullscreen-danmaku-container {
      display: none !important;
    }
    #live-player .control-area .right-area > #bilicat-live-danmaku {
      flex: 1 1 0; min-width: 0; margin: 0; background: none; container-type: inline-size;
      display: flex; justify-content: center; pointer-events: none;
    }
    #bilicat-live-danmaku > div {
      display: flex; align-items: center; width: min(380px, 100% - 16px); height: 28px;
      box-sizing: border-box; border: 1px solid rgba(255,255,255,.32); border-radius: 16px;
      background: rgba(15,17,22,.65); overflow: hidden; pointer-events: auto;
    }
    @container (max-width: 123px) { #bilicat-live-danmaku > div { display: none; } }
    #bilicat-live-danmaku > div:focus-within { border-color: #ff80ab; }
    #bilicat-live-danmaku input, #bilicat-live-danmaku button {
      height: 100%; background: transparent; color: white; border: none; font: 13px/1.4 sans-serif;
    }
    #bilicat-live-danmaku input { flex: 1; min-width: 0; padding: 0 10px; user-select: text; outline: none; }
    #bilicat-live-danmaku input::placeholder { color: rgba(255,255,255,.7); }
    #bilicat-live-danmaku button { flex: none; padding: 0 12px; background: #e95283; cursor: pointer; }
    #bilicat-live-danmaku button:hover { background: #ff6699; }
    #bilicat-live-danmaku button:disabled { background: #813652; cursor: default; }
    #live-player:has(#bilicat-live-danmaku:is(:hover,:focus-within)) .web-player-controller-wrap {
      visibility: visible !important; opacity: 1 !important;
    }
  `;

  // 侧栏移入全屏层时胶囊已卸载，但原生全屏输入框仍和聊天栏重复。
  const duplicate = document.createElement("style");
  duplicate.textContent = ".fullscreen-danmaku-container { display: none !important; }";
  const listeners = [];
  function listen(target, type, handler, capture = false) {
    target.addEventListener(type, handler, capture);
    listeners.push(() => target.removeEventListener(type, handler, capture));
  }
  let composing = false;
  let pending;
  function controls() {
    const panel = document.getElementById("chat-control-panel-vm");
    const field = panel?.querySelector(".chat-input-area textarea, textarea.chat-input")
      || panel?.querySelector("textarea, input[type=text]");
    const send = panel?.querySelector(".send-btn-wrapper, .send-btn, button[type=submit]");
    return { panel, field, send };
  }
  function submit() {
    const value = input.value;
    if (disposed || button.disabled || !slot.isConnected || location.pathname !== room || pending || composing || !value.trim()) return;
    const { field, send } = controls();
    if (!field || field.disabled || field.readOnly || !send || send.disabled) return;
    const proto = field.localName === "textarea" ? win.HTMLTextAreaElement : win.HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(proto.prototype, "value")?.set;
    if (setter) setter.call(field, value);
    else field.value = value;
    field.dispatchEvent(new win.Event("input", { bubbles: true }));
    send.click();
    // Vue 在下一轮更新清空原生框。未受理时保留文字，也不清掉后续输入。
    let attempts = 0;
    function check() {
      pending = null;
      if (!field.isConnected || input.value !== value) return;
      if (!field.value) input.value = "";
      else if (++attempts < 20) pending = win.setTimeout(check, 50);
    }
    check();
  }
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "keydown", "keypress", "keyup"]) {
    listen(slot, type, event => event.stopPropagation());
  }
  listen(input, "compositionstart", () => { composing = true; });
  listen(input, "compositionend", () => { composing = false; });
  listen(input, "blur", () => { composing = false; });
  listen(input, "keydown", event => {
    if (composing || event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      input.value = "";
      input.blur();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) submit();
    }
  });
  listen(button, "mousedown", event => event.preventDefault());
  listen(button, "click", submit);

  // 播放器空闲两秒后会卸载整条 Svelte 控件，单靠 CSS 无法保留焦点。
  // 只派发页内事件来续期原生计时器，不移动系统指针，也不主动聚焦。
  let keepAlive;
  let hovering = false;
  function hold() {
    if (keepAlive) return;
    const wake = () => {
      const rect = input.getBoundingClientRect();
      input.dispatchEvent(new win.MouseEvent("mousemove", {
        bubbles: true, clientX: rect.left + 1, clientY: rect.top + 1,
      }));
    };
    keepAlive = win.setInterval(wake, 800);
    wake();
  }
  function release() {
    win.clearInterval(keepAlive);
    keepAlive = null;
  }
  listen(slot, "mouseenter", () => { hovering = true; hold(); });
  listen(slot, "mouseleave", () => {
    hovering = false;
    if (!slot.contains(document.activeElement)) release();
  });
  listen(slot, "focusin", hold);
  listen(slot, "focusout", event => {
    if (!hovering && !slot.contains(event.relatedTarget)) release();
  });
  listen(document, "mouseleave", event => {
    if (keepAlive && event.target.closest?.("#live-player") && event.target.contains(slot)) {
      event.stopPropagation();
    }
  }, true);

  function visible(panel, field) {
    if (document.fullscreenElement && !document.fullscreenElement.contains(panel)) return false;
    for (let el = field; el; el = el.parentElement) {
      const css = win.getComputedStyle(el);
      if (el.hidden || css.display === "none" || css.visibility === "hidden" || css.opacity === "0") return false;
    }
    const rect = panel.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.left < win.innerWidth
      && rect.bottom > 0 && rect.top < win.innerHeight;
  }
  // 容器过窄时胶囊会收起，此时仍保留原生全屏输入框。
  const capsule = input.parentElement;
  const capsuleSize = win.ResizeObserver && new win.ResizeObserver(() => {
    const bar = slot.closest(".control-area");
    if (disposed || !bar) return;
    const { width } = capsule.getBoundingClientRect();
    slot.toggleAttribute("data-collapsed", !width);
    if (!width) return;
    // 左右播控宽度不同，向画面中心移动，但在相邻按钮前保留 8px。
    const center = rect => rect.left + rect.width / 2;
    const space = slot.getBoundingClientRect();
    const delta = center(bar.getBoundingClientRect()) - center(space);
    const room = Math.max(0, (space.width - width) / 2 - 8);
    capsule.style.transform = "translateX(" + Math.max(-room, Math.min(room, delta)) + "px)";
  });
  function unmount() {
    capsuleSize?.disconnect();
    release();
    hovering = false;
    win.clearTimeout(pending);
    pending = null;
    composing = false;
    slot.remove();
    style.remove();
  }
  let watched;
  let frame;
  function schedule() {
    if (disposed) return;
    if (!win.requestAnimationFrame) return sync();
    if (frame == null) frame = win.requestAnimationFrame(() => {
      frame = null;
      sync();
    });
  }
  const resize = win.ResizeObserver && new win.ResizeObserver(schedule);
  function sync() {
    if (disposed) return;
    const right = document.querySelector("#live-player .live-web-player-controller .control-area .right-area");
    const { panel, field, send } = controls();
    if (watched !== panel) {
      resize?.disconnect();
      watched = panel;
      if (panel) resize?.observe(panel);
    }
    // 游客没有原生输入框。只允许本地草稿，登录状态变化时丢弃草稿。
    const guest = !field && panel?.querySelector(".visitor-hint");
    const target = guest || (send && field);
    if (button.disabled !== !!guest) {
      input.value = "";
      button.disabled = !!guest;
      button.textContent = guest ? "仅草稿" : "发送";
    }
    const chatVisible = target && visible(panel, target);
    if (chatVisible && (document.fullscreenElement || document.body.classList.contains("fullscreen-fix"))) {
      if (!duplicate.isConnected) document.head.append(duplicate);
    } else duplicate.remove();
    if (!right || !target || chatVisible) return unmount();
    input.placeholder = guest ? "登录后才能发送弹幕" : field.getAttribute("placeholder") || "发个弹幕呗~";
    const limit = field?.getAttribute("maxlength") ?? null;
    if (limit === null) input.removeAttribute("maxlength");
    else input.setAttribute("maxlength", limit);
    if (!style.isConnected) document.head.append(style);
    if (slot.parentElement !== right) {
      right.append(slot);
      slot.toggleAttribute("data-collapsed", capsule.offsetWidth === 0);
      capsuleSize?.disconnect();
      capsuleSize?.observe(capsule);
      capsuleSize?.observe(slot);
      capsuleSize?.observe(right.closest(".control-area"));
    }
  }
  // 忽略弹幕流、进度和时间等高频变化。
  const observer = new win.MutationObserver(records => {
    if (slot.parentElement && !slot.isConnected) return schedule();
    if (records.some(({ target, type, addedNodes }) => {
      if (slot.contains(target) || target.closest?.("#chat-items, .danmaku-screen")) return false;
      if (target === document.body || target.contains(watched) || watched?.contains(target)) return true;
      if (type !== "childList") return false;
      if (!watched?.isConnected) return true;
      return !slot.isConnected && Array.from(addedNodes).some(node =>
        node.matches?.(".right-area") || node.querySelector?.(".right-area"));
    })) schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["class", "style", "hidden", "maxlength", "placeholder", "data-bc-chat"] });
  listen(document, "fullscreenchange", sync);
  listen(win, "resize", schedule);
  win[key] = { room, sync, dispose() {
    disposed = true;
    observer.disconnect();
    if (frame != null) win.cancelAnimationFrame(frame);
    duplicate.remove();
    resize?.disconnect();
    for (const remove of listeners) remove();
    unmount();
    delete win[key];
  } };
  sync();
};
