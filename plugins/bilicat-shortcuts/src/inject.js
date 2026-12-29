(() => {
  // preload 迟于房间补注入到达时，由正常入口接管。
  window.__bilicatRoomKeys?.dispose();
  if (window.__bilicatShortcuts) return;
  const groups = {
    "播放控制": [
      ["play", "播放 / 暂停", "Space", 32], ["backward", "快退", "ArrowLeft", 37],
      ["forward", "快进", "ArrowRight", 39], ["volumeUp", "音量增大", "ArrowUp", 38],
      ["volumeDown", "音量减小", "ArrowDown", 40], ["mute", "静音切换", "M", 77],
    ],
    "画面与弹幕": [
      ["fullscreen", "全屏切换", "F", 70], ["wide", "宽屏切换", "W", 87],
      ["danmaku", "弹幕开关", "D", 68], ["next", "下一 P", "]", 221],
      ["previous", "上一 P", "[", 219],
    ],
    "互动与全局": [
      ["messages", "打开消息面板", "X", 88], ["like", "点赞", "Q", 81],
      ["coin", "投币（组合键）", "Shift+W", 87], ["favorite", "收藏", "E", 69],
    ],
    "窗口与直播": [
      ["openMain", "打开 / 切回主窗口", "A", 65],
      ["switchWindow", "切换主窗口 / 播放窗口", "B", 66],
      ["focusLive", "聚焦直播间窗口", "Z", 90],
      ["toggleMaximize", "切换窗口最大化", "G", 71],
      ["showBiliPet", "唤出桌面小助手", "P", 80],
      ["focusUniversal", "聚焦通用窗口", "L", 76],
      ["toggleComment", "开关评论区", "C", 67],
    ],
  };
  for (const entries of Object.values(groups)) {
    entries.forEach(Object.freeze);
    Object.freeze(entries);
  }
  const items = Object.freeze(Object.values(groups).flat());
  const modifiers = ["Ctrl", "Alt", "Shift", "Meta"];
  const symbols = { BracketLeft: "[", BracketRight: "]", " ": "Space" };
  function normalize(value) {
    if (typeof value !== "string") return "";
    const parts = value.split("+");
    const code = parts.pop();
    const key = Object.hasOwn(symbols, code) ? symbols[code] : code.replace(/^Key(?=[A-Z]$)|^Digit(?=\d$)/, "");
    // 保留 Electron 提供的物理键名，包括 Tab、国际键和多媒体键。
    if (!/^(?:[A-Z0-9][A-Za-z0-9]*|\[|\])$/.test(key) || key === "Unidentified"
      || parts.some(part => !modifiers.includes(part))) return "";
    return [...modifiers.filter(mod => parts.includes(mod)), key].join("+");
  }
  function normalizeBlocked(values) {
    return Array.isArray(values) ? [...new Set(values.map(normalize).filter(Boolean))] : [];
  }
  function fromEvent(event) {
    const code = event.code || (/^[a-z]$/.test(event.key) ? event.key.toUpperCase() : event.key);
    if (typeof code !== "string") return "";
    return normalize([event.ctrlKey && !code.startsWith("Control") && "Ctrl",
      event.altKey && !code.startsWith("Alt") && "Alt",
      event.shiftKey && !code.startsWith("Shift") && "Shift",
      event.metaKey && !code.startsWith("Meta") && "Meta", code].filter(Boolean).join("+"));
  }
  const binding = ([id, , original], rules) => normalize(rules[id]?.customKey) || original;
  function conflict(id, key, rules) {
    return items.find(item => item[0] !== id && !rules[item[0]]?.disabled && binding(item, rules) === normalize(key))?.[1];
  }

  const blocked = new Set();
  const mapped = new Map();
  const synthetic = new WeakSet();
  const held = new Map();
  const types = ["keydown", "keypress", "keyup"];
  function editing(target) {
    return target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/i.test(target?.tagName)
      || target?.closest?.("input, textarea, select, [data-bc-recording]");
  }
  let composing = false;
  const isIME = event => event.isComposing || event.keyCode === 229 || event.key === "Process" || event.key === "Dead";
  function startComposition() { composing = true; }
  function endComposition() { composing = false; }
  function reset() {
    composing = false;
    held.clear();
  }
  function handle(event) {
    if (synthetic.has(event)) return;
    const previous = held.get(event.code);
    if (event.type === "keyup" || event.type === "keydown" && !event.repeat) held.delete(event.code);
    const target = event.composedPath?.()[0] || event.target;
    // 选字后 compositionend 或输入框失焦可能先于 keyup，整组按键都要放行。
    if (composing || isIME(event) || editing(target) || editing(document?.activeElement)) {
      if (event.type === "keydown" && event.code) held.set(event.code, null);
      return;
    }
    if (previous === null && (event.type !== "keydown" || event.repeat)) return;
    // 先松开 Shift 等修饰键时，仍给原功能送出配对的 keyup。
    const key = previous && (event.type !== "keydown" || event.repeat) ? previous : fromEvent(event);
    const item = mapped.get(key);
    if (!item && !blocked.has(key)) return;
    if (event.type === "keydown" && event.code) held.set(event.code, key);
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!item) return;
    const [, , original, keyCode] = item;
    const shiftKey = original.startsWith("Shift+");
    const base = original.split("+").pop();
    const code = base === "[" ? "BracketLeft" : base === "]" ? "BracketRight" : /^[A-Z]$/.test(base) ? "Key" + base : base;
    const forwarded = new KeyboardEvent(event.type, {
      bubbles: true, cancelable: true, composed: true, repeat: event.repeat, shiftKey, code,
      key: base === "Space" ? " " : code.startsWith("Key") && !shiftKey ? base.toLowerCase() : base,
      keyCode, which: keyCode,
    });
    synthetic.add(forwarded);
    (target || document.activeElement || window).dispatchEvent(forwarded);
  }
  let active = true;
  function listen(enabled) {
    const method = enabled ? "addEventListener" : "removeEventListener";
    for (const type of types) window[method](type, handle, { capture: true });
    window[method]("compositionstart", startComposition, { capture: true });
    window[method]("compositionend", endComposition, { capture: true });
    window[method]("blur", reset);
    if (!enabled) reset();
    else held.clear();
  }
  function refresh() {
    blocked.clear();
    mapped.clear();
    for (const key of normalizeBlocked(ctx.config.get("blockedKeys"))) blocked.add(key);
    const rules = ctx.config.get("rules") || {};
    for (const item of items) {
      const [id, , original] = item;
      const key = binding(item, rules);
      if (rules[id]?.disabled || key !== original) blocked.add(original);
      if (!rules[id]?.disabled && key !== original) mapped.set(key, item);
    }
    listen(active && ctx.config.get("enabled") && (blocked.size || mapped.size));
  }
  // renderer 与页面脚本共享同一份键位表，不向页面暴露配置读写能力。
  window.__bilicatShortcuts = Object.freeze({ groups: Object.freeze(groups), items, binding, fromEvent, conflict, normalizeBlocked, isIME });
  const unsubscribe = ctx.config.onChange(refresh);
  ctx.onDispose(() => {
    unsubscribe();
    listen(false);
    delete window.__bilicatShortcuts;
  });
  ctx.onActiveChange(value => { active = value; refresh(); });
})();
