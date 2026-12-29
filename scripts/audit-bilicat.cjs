const { createRequire } = require("node:module");
const mcp = createRequire(require.resolve("../packages/mcp/index.js"));
const { Client } = mcp("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = mcp("@modelcontextprotocol/sdk/client/stdio.js");
async function run(scan) {
  const client = new Client({ name: "bilicat-audit", version: "1.0.0" });
  async function call(name, args) {
    const response = await client.callTool({ name, arguments: args });
    const text = response.content[0].text;
    if (response.isError) throw Error(text);
    return text;
  }
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [require.resolve("../packages/mcp/index.js")] }));
    await call("connect_page", { target: "main" });
    return await scan(expression => call("execute_js", { expression }), expression => call("execute_main_js", { expression }));
  } finally {
    await client.close();
  }
}
module.exports = run;


// 在主窗口运行。仅记录本轮操作涉及的配置键，离开页面前回滚。
async function inspect() {
  const { ConfigManager } = await import("bililoader://root/src/renderer/utils/config.js");
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const find = (selector, label) => all(selector).find(e => e.innerText.trim() === label);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const tabs = ".app_settings .header_slot .vui_tabs--nav-item";
  const original = $(tabs + "-active")?.innerText.trim();
  const scroll = $(".settings_content--wrapper")?.parentElement.scrollTop;
  if (!original || $(".bc-dialog") || $(".bc-search")?.value) throw Error("请从空闲的设置页开始");
  const result = { passed: [], errors: [], overflow: [], pages: {}, restored: [] };
  let stage = "准备";
  const check = (ok, label) => { if (!ok) throw Error(label); };
  const click = async (el, delay = 160) => {
    check(el && !el.disabled, "控件缺失或禁用");
    el.scrollIntoView({ block: "center" });
    el.click();
    await wait(delay);
  };
  const tab = async name => {
    const item = find(tabs, name);
    if (!item?.classList.contains("vui_tabs--nav-item-active")) await click(item, 360);
    check(find(tabs + "-active", name), name);
  };
  const scan = () => {
    for (const el of all(".bc-card,.bc-row,.bc-dialog,.bc-key-row,.bc-exp,.bc-options,.bl-plugin-card")) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 3) result.overflow.push(el.className);
    }
    for (const el of all(".bc-options button,.bc-dialog .bc-actions button,.bc-key-editor > .bc-row button,.bc-exp progress")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!el.contains(top)) result.overflow.push(stage + " " + el.tagName + " 被遮挡 " + (top?.className || ""));
    }
    for (const el of all(".bc-dialog,.bc-options,.bc-exp")) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight))
        result.overflow.push(el.className + " 越界");
    }
  };
  async function test(name, fn) {
    stage = name;
    try {
      await fn();
      scan();
      result.passed.push(name);
    } catch (e) {
      result.errors.push(name + " " + e.message);
      ($(".bc-dialog") && (find(".bc-dialog button", "取消") || find(".bc-dialog button", "完成")))?.click();
    }
  }
  const save = ConfigManager.prototype.patch;
  const history = new Map();
  const allowed = new Set(["rules", "globalWords", "deduplicate", "experience", "bg-scope", "bg-preset",
    "hide-live-gift-bar", "hide-live-header-widgets", "hide-live-player-widgets", "hide-live-rank-and-gifts"]);
  const log = console.error;
  const report = (type, msg) => result.errors.push(stage + " " + type + " " + String(msg).slice(0, 130));
  const onError = e => report("pageerror", e.message);
  const onReject = e => report("unhandledrejection", e.reason);
  const watcher = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      const msg = node.textContent || "";
      if (msg.length < 220 && /保存失败|报错|could not be cloned|写入失败/.test(msg)) report("UI", msg);
    }
  });
  const router = app.__vue_app__.config.globalProperties.$router;
  const goto = async path => {
    await router.push("/page/" + path);
    await wait(1100);
    // 精选会自动播放。播放器仍在启动时切页，会让客户端的 play() 被 pause() 打断。
    if (path === "selected") {
      for (let i = 0; i < 25; i++) {
        const video = $(".app_selected--shown video");
        if (video?.readyState >= 3 && !video.paused) break;
        await wait(120);
      }
      await wait(450);
    }
    check(location.hash.startsWith("#/page/" + path), location.hash);
  };
  const toggle = async el => {
    const state = el.getAttribute("aria-checked");
    await click(el);
    check(el.getAttribute("aria-checked") !== state, "开关未切换");
    await click(el);
    check(el.getAttribute("aria-checked") === state, "开关未还原");
  };
  const choose = async (label, value) => {
    const button = find(".bc-row-label", label).parentElement.querySelector("button");
    if (button.innerText.trim() === value) return;
    await click(button);
    await click(find(".dropdown_select--option", value), 300);
    check(button.innerText.trim() === value, label);
  };
  const wallpaper = (name, selector) => {
    const layer = $(".bc-wallpaper"), el = $(selector);
    check(layer && el?.offsetWidth && layer.offsetWidth >= innerWidth && layer.offsetHeight >= innerHeight, name + " 图层缺失");
    const art = getComputedStyle(layer, "::before");
    check(art.backgroundImage !== "none" && +art.opacity > 0, "无底图");
    const colors = [];
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg !== "rgba(0, 0, 0, 0)") colors.push(node.classList[0] + "=" + bg);
      check(!bg.startsWith("rgb("), name + " 遮挡 " + node.className);
    }
    result.pages[name] = colors;
  };
  try {
    console.error = (...args) => { report("console.error", args[0]); log.apply(console, args); };
    addEventListener("error", onError);
    addEventListener("unhandledrejection", onReject);
    watcher.observe(document.body, { childList: true, subtree: true });
    ConfigManager.prototype.patch = async function(changes) {
      const keys = Object.keys(changes);
      if (!keys.every(key => allowed.has(key))) return save.call(this, changes);
      if (!history.has(this)) history.set(this, {});
      const before = history.get(this);
      for (const key of keys) if (!(key in before)) before[key] = structuredClone(this.get(key));
      await save.call(this, changes);
      const disk = await this.store.read();
      for (const key of keys) check(JSON.stringify(disk[key]) === JSON.stringify(changes[key]), "未落盘 " + key);
    };
    await tab("BiliCat");
    await test("设置目录", async () => {
      const buttons = all(".bc-catalog > button");
      check(buttons.length && buttons.length === all("[data-bl-section-index]").length, "分组数量");
      for (const [i, button] of buttons.entries()) {
        button.click();
        await wait(90);
        check(button.classList.contains("active") && all("[data-bl-section-index]")[i].offsetHeight, button.innerText);
      }
      result.sections = buttons.map(e => e.innerText);
      await wait(590);
    });
    await test("快捷键", async () => {
      await click(all(".bc-card button").find(b => b.innerText.startsWith("管理快捷键")), 360);
      const row = all(".bc-key-row").find(e => e.lastElementChild.disabled);
      const key = row.querySelector("kbd").innerText;
      const sw = row.querySelector(".bc-switch");
      await click(sw);
      check(sw.getAttribute("aria-checked") === "false", $(".bc-key-status").innerText);
      await click(row.querySelector("button"));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "j", code: "KeyJ", ctrlKey: true, shiftKey: true, bubbles: true }));
      await wait(220);
      check(row.querySelector("kbd").innerText === "Ctrl+Shift+J", row.querySelector("kbd").innerText);
      await click(row.lastElementChild);
      check(row.querySelector("kbd").innerText === key && row.lastElementChild.disabled, "还原失败");
      const list = $(".bc-key-editor .scrollbar_sm");
      list.scrollTop = 0;
      check($(".bc-key-status").getBoundingClientRect().bottom <= list.getBoundingClientRect().top, "提示遮挡");
      const other = all(".bc-key-row").find(e => e !== row && e.querySelector(".bc-switch").getAttribute("aria-checked") === "true" && /^[A-Z]$/.test(e.querySelector("kbd").innerText));
      if (other) {
        await click(row.querySelector("button"));
        const letter = other.querySelector("kbd").innerText;
        window.dispatchEvent(new KeyboardEvent("keydown", { key: letter.toLowerCase(), code: "Key" + letter, bubbles: true }));
        await wait(100);
        check($(".bc-key-status").innerText.includes("已分配") && $(".bc-key-status").getBoundingClientRect().bottom <= list.getBoundingClientRect().top, "冲突提示");
      }
      scan();
      await click(find(".bc-dialog button", "完成"));
    });
    await test("侧栏图标和主题包", async () => {
      await click(find(".bc-card button", "自定义侧边栏图标"), 350);
      check($(".bc-dialog .bc-icon-list"), "图标列表");
      scan();
      await click(find(".bc-dialog button", "取消"));
      const proto = HTMLAnchorElement.prototype, native = proto.click;
      let data;
      try {
        proto.click = function() {
          if (this.download !== "BiliCat-theme.json") return native.call(this);
          data = fetch(this.href).then(r => r.json());
        };
        await click(find(".bc-card button", "导出主题包 (.json)"));
        check((await data)?.["bg-preset"], "导出 JSON");
      } finally { proto.click = native; }
    });
    await test("弹幕过滤", async () => {
      const token = "BCAudit" + Date.now();
      const input = $(".bc-dm input");
      check(!input.value, "已有输入");
      input.value = token;
      await click(find(".bc-dm button", "添加"));
      await click(find(".bc-dm button", token + " ×"));
      check(!find(".bc-dm button", token + " ×"), "未删除");
      const dedup = () => all(".bc-dm button").find(b => b.innerText.includes("相似合并"));
      const initial = dedup().innerText;
      await click(dedup());
      check(dedup().innerText !== initial, "过滤开关");
      await click(dedup());
    });
    await test("陪伴与经验", async () => {
      check($(".bc-exp progress"), "无经验条");
      await toggle($('[aria-label="账号卡显示经验值与每日任务"]'));
      check($(".bc-exp progress"), "经验条未恢复");
    });
    await test("直播净化", async () => {
      const switches = all('.bc-switch[aria-label^="隐藏直播间"]');
      check(switches.length === 4, "开关数量");
      for (const el of switches) await toggle(el);
    });
    await test("壁纸切换", async () => {
      await choose("显示范围", "关闭壁纸");
      check(!$(".bc-wallpaper"), "关闭");
      await choose("显示范围", "仅首页背景");
      check(!$(".bc-wallpaper"), "仅首页");
      await choose("显示范围", "全局（所有页面）");
      await choose("壁纸预设", "极光猫影");
      check($('.bc-wallpaper[data-pattern="aurora-cat"]'), "预设");
      await choose("壁纸预设", "星空猫夜");
      wallpaper("BiliCat", ".bc-card");
    });
    await test("原版设置", async () => {
      await tab("设置");
      wallpaper("设置", ".login-item");
      check($(".bc-exp progress")?.offsetWidth, "经验面板隐藏");
    });
    await test("插件中心", async () => {
      await tab("插件中心");
      wallpaper("插件中心", ".bl-plugin-card");
      result.columns = getComputedStyle($(".bl-plugin-list")).gridTemplateColumns;
      const chips = all(".bl-filter-chip").filter(e => e.offsetWidth);
      check(chips.length, "筛选");
      const first = chips.find(e => e.classList.contains("is-active"));
      for (const chip of chips) {
        await click(chip, 80);
        check(chip.classList.contains("is-active"), "标签切换");
      }
      result.filters = chips.length;
      await click(first);
      await click($(".bl-plugin-card .bc-trigger"));
      scan();
      await click(find(".bc-options button", "自定义图标"), 320);
      check($(".bc-dialog input[type=color]"), "图标编辑器");
      scan();
      await click(find(".bc-dialog button", "取消"));
    });
    for (const [path, selector] of Object.entries({ home: ".home_recommends", selected: ".app_selected--content",
      dynamic: ".dyn_all_scroll", mine: ".app_mine--content" })) {
      await test(path, async () => {
        await goto(path);
        wallpaper(path, selector);
      });
    }
  } finally {
    ConfigManager.prototype.patch = save;
    for (const [manager, before] of history) {
      try {
        await save.call(manager, before);
        const disk = await manager.store.read();
        for (const key in before) {
          check(JSON.stringify(disk[key]) === JSON.stringify(before[key]), "回滚失败 " + key);
          result.restored.push(key);
        }
      } catch (e) { report("回滚", e.message); }
    }
    try {
      if (!$(".app_settings")) await goto("settings");
      await tab(original);
      $(".settings_content--wrapper").parentElement.scrollTop = scroll;
    } catch (e) { report("返回", e.message); }
    watcher.disconnect();
    console.error = log;
    removeEventListener("error", onError);
    removeEventListener("unhandledrejection", onReject);
  }
  return result;
}

// patch 会把原先省略的默认值显式写入文件。仅在内容与预期完全一致时恢复稀疏配置。
async function audit(js) {
  const fs = require("node:fs");
  const path = require("node:path");
  const { isDeepStrictEqual } = require("node:util");
  const { getProfilePath } = require("../packages/core/src/init/paths.js");
  const snapshots = ["bilicat-shortcuts", "bilicat-fun", "bilicat-danmaku-filter", "bilicat-icon-studio", "bililoader-extension"].map(id => {
    const file = path.join(getProfilePath(), "data", id, "config.json");
    const raw = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    return { file, raw, id, defaults: require("../plugins/" + id + "/defaults.json") };
  });
  // 单次 CDP 调用限时 30 秒，轮询同一个任务，让慢速机器也能跑完回滚。
  const key = JSON.stringify("__bcAudit" + Date.now());
  await js("void (window[" + key + "] = (" + inspect + ")())");
  let result;
  try {
    do {
      result = JSON.parse(await js("Promise.race([window[" + key + "], new Promise(r => setTimeout(() => r(null), 5000))])"));
    } while (!result);
  } finally {
    await js("delete window[" + key + "]");
  }
  for (const { file, raw, id, defaults } of snapshots) {
    if (!fs.existsSync(file)) continue;
    const now = fs.readFileSync(file, "utf8");
    if (raw === now) continue;
    const current = JSON.parse(now), before = JSON.parse(raw || "{}");
    const expected = { ...before };
    for (const key of result.restored) {
      if (!(key in before) && key in defaults && key in current) expected[key] = defaults[key];
    }
    if (!isDeepStrictEqual(expected, current)) {
      result.errors.push(id + " 有额外变更，未覆盖");
      continue;
    }
    if (raw === null) fs.unlinkSync(file);
    else {
      const temp = file + "." + process.pid + ".audit";
      fs.writeFileSync(temp, raw, { flag: "wx" });
      fs.renameSync(temp, file);
    }
  }
  const missing = ["rules", "globalWords", "deduplicate", "experience", "bg-scope", "bg-preset",
    "hide-live-gift-bar", "hide-live-header-widgets", "hide-live-player-widgets", "hide-live-rank-and-gifts"]
    .filter(key => !result.restored.includes(key));
  if (missing.length) result.errors.push("未验证回滚 " + missing.join(", "));
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length || result.overflow.length) process.exitCode = 1;
}
if (require.main === module) run(audit);
