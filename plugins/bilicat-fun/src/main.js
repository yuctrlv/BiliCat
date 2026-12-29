const duration = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

function tick(clock, now, elapsed, active) {
  const day = new Date(now).toDateString();
  const delta = active && elapsed > 0 && elapsed <= 20000 ? elapsed : 0;
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  return {
    day, total: duration(clock.total) + delta,
    today: (clock.day === day ? duration(clock.today) : 0) + Math.min(now - midnight, delta),
    streak: delta ? duration(clock.streak) + delta : 0,
  };
}
exports.tick = tick;

exports.onActivate = ctx => {
  const { BrowserWindow, powerMonitor, app } = require("electron");
  const { config } = ctx;
  const empty = () => ({ total: 0, today: 0, streak: 0 });
  let clock = { ...empty(), ...config.get("clock"), streak: 0 };
  let last = Date.now(), saved = last, dirty = false, suspended = false;
  function flush() {
    if (!dirty) return;
    dirty = false;
    saved = Date.now();
    config.set("clock", clock).catch(error => { dirty = true; console.warn(error); });
  }
  function sample() {
    const now = Date.now();
    const win = app.isReady() && BrowserWindow.getFocusedWindow();
    const active = config.get("track") && !suspended && win && win.isVisible() &&
      /\/(index|player)\.html$/.test(new URL(win.webContents.getURL() || "about:blank").pathname);
    const next = tick(clock, now, now - last, active);
    last = now;
    dirty ||= next.total !== clock.total || next.day !== clock.day || next.streak !== clock.streak;
    clock = next;
    if (!active || now - saved >= 60000) flush();
  }
  const pause = () => { suspended = true; sample(); };
  const resume = () => { last = Date.now(); suspended = false; };
  let enabled = false, timer;
  function detach() {
    clearInterval(timer);
    timer = null;
    app.off("before-quit", flush);
    powerMonitor.off("suspend", pause);
    powerMonitor.off("resume", resume);
  }
  function refresh() {
    if (!enabled || !config.get("track")) {
      if (!timer) return;
      detach();
      clock = { ...clock, streak: 0 };
      dirty = true;
      return flush();
    }
    if (timer || !app.isReady()) return;
    resume();
    saved = last;
    powerMonitor.on("suspend", pause);
    powerMonitor.on("resume", resume);
    app.on("before-quit", flush);
    timer = setInterval(sample, 10000);
  }
  ctx.onPageScriptsActiveChange(value => { enabled = value; refresh(); });
  config.onChange(key => { if (key === "track") refresh(); });
  if (!app.isReady()) app.whenReady().then(refresh);
  // 卸载时配置接口已失效，只解除监听。
  ctx.onDispose(() => { enabled = false; if (timer) detach(); });
  ctx.ipc.handle("reset", async () => {
    last = Date.now();
    await config.set("clock", empty());
    clock = empty();
    dirty = false;
  });
  ctx.ipc.handle("settings", async () => {
    const win = BrowserWindow.getAllWindows().find(w =>
      /\/index\.html(?:[?#]|$)/.test(w.webContents.getURL()));
    if (!win) throw new Error("未找到主窗口");
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    await config.set("openSettings", Date.now());
  });
};
