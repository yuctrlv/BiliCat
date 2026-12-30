import { save, words, videoKey, videoRules, ruleList } from "./rules.js";
import { mountPlayer } from "./player.js";

const options = {
  deduplicate: ["相似合并 · 15 秒", "15 秒内相似的弹幕只显示一条，并标出次数。"],
  repeater: ["隐藏单条复读", "隐藏一条里反复刷同一句话的弹幕。"],
  bait: ["拦截「xx是小狗」类弹幕", "过滤诱导大家跟着刷屏的弹幕。"],
  quickBlock: ["弹幕快捷操作", "悬停可折叠、继续显示或屏蔽同句，也可右键屏蔽。"],
  danmakuList: ["显示弹幕列表", "在视频右栏搜索已加载的弹幕、跳转和屏蔽。"],
};
const css = `
  .bpx-player-dm-tip[data-bc-suppressed] { display: none !important; pointer-events: none !important; }
  .bpx-player-dm-tip:has(> .bc-dm-action) {
    width: 268px; left: clamp(134px, var(--bc-tip-x, 50%), 100% - 134px) !important;
  }
  .bpx-player-dm-tip:has(> .bc-dm-action) :is(.bpx-player-dm-tip-svgm,.bpx-player-dm-tip-svgl) svg {
    width: 162px; height: 48px; transform-origin: left center; transform: scaleX(1.65432);
  }
  .bpx-player-dm-tip > .bc-dm-action {
    position: absolute; z-index: 2; left: 173px; top: 10px; width: 32px; height: 32px; box-sizing: border-box;
    display: flex; align-items: center; justify-content: center; padding: 0; border: none; border-radius: 4px;
    background: transparent; color: white; cursor: pointer; appearance: none;
  }
  .bpx-player-dm-tip > .bc-dm-block { left: 226px; }
  .bpx-player-dm-tip:is(.bpx-player-showT,.bpx-player-showRT,.bpx-player-showLT) > .bc-dm-action { height: 20px; }
  .bpx-player-dm-tip > .bc-dm-action:hover { background: rgba(47,50,56,.898); }
  .bpx-player-dm-tip > .bc-dm-action[aria-pressed=true] { color: var(--brand_pink,#ff6699); }
  .bc-dm-action svg { width: 23px; height: 23px; pointer-events: none; }
  [data-bc-muted] { display: none !important; pointer-events: none !important; }
  [data-bc-count]::after { content: attr(data-bc-count); margin-left: .4em; padding: .08em .45em; border-radius: 1em; background: #10121ccc; color: #fff; font-size: .72em; }
  .bpx-player-dm-setting-left:has(.bc-dm) { overflow-y: auto; overscroll-behavior: contain; max-height: min(540px, 75vh); scrollbar-width: thin; }
  .bpx-player-dm-setting-wrap:has(.bc-dm):not(.bpx-player-right-wrap),
  .bpx-player-dm-setting-wrap:not(.bpx-player-right-wrap) :is(.bui-panel,.bui-panel-wrap,.bui-panel-item):has(.bc-dm) {
    height: min(540px,75vh) !important;
  }
  .bpx-player-dm-setting-left .bc-dm { clear: both; }
  .bpx-player-dm-setting-left:has(.bc-dm) .bpx-player-dm-setting-left-more { position: static; }
  .bc-dm { display: grid; gap: 8px; padding: 10px 0; font-size: 13px; color: inherit; line-height: 1.45; text-align: left; -webkit-app-region: no-drag; }
  .bc-dm-player { color: #fff; font-size: 12px; border-top: 1px solid #fff2; --bc-soft: #ffffff16; --bc-line: #ffffff20; }
  .bc-dm > div { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
  .bc-dm-player input::placeholder { color: #fff9; }
  .bc-dm > div:first-child { max-height: 110px; overflow: auto; }
  .bc-dm strong { margin-right: auto; }
  .bc-dm-player :is(button,input), .bc-dm-quick {
    appearance: none; cursor: pointer; background: var(--bc-soft,#ffffff18); border: 1px solid var(--bc-line,#ffffff20);
    color: inherit; padding: 4px 9px; border-radius: 12px; font: inherit; max-width: 100%; min-height: 26px; overflow-wrap: anywhere;
  }
  .bc-dm input { flex: 1; min-width: 80px; cursor: text; user-select: text; }
  .bc-dm-player button:is(:hover,[aria-pressed=true]), .bc-dm-player input:focus { border-color: var(--brand_pink,#ff6699); outline: none; }
  .bc-dm button[aria-pressed=true] { background: var(--bc-tint,rgba(255,102,153,.24)); }
  .bc-dm button:disabled { opacity: .5; cursor: default; }
  .bc-dm .bc-dm-tags { max-height: 90px; overflow: auto; }
  .bc-dm .bc-dm-switches button { flex: 1 1 44%; }
  .bc-dm-quick { background: #262731; color: white; display: block; margin: 5px; padding: 8px 12px; }
`;

function element(tag, text = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

export function editor(ctx, player) {
  const { config } = ctx;
  const node = element("section");
  node.className = "bc-dm" + (player ? " bc-dm-player" : "");
  const head = element("div"), field = element("div"), tags = element("div");
  const tools = element("div"), switches = element("div"), message = element("small");
  const input = element("input");
  input.className = "bc-input";
  input.placeholder = "关键词或 /正则/，回车添加";
  input.maxLength = 120;
  input.setAttribute("aria-label", "添加屏蔽词");
  tags.className = "bc-dm-tags";
  switches.className = "bc-dm-switches";
  message.setAttribute("role", "status");
  if (player) node.append(head, field, tags, tools, switches, message);
  else {
    node.classList.add("bc-dm-settings");
    const hint = element("small", "在播放器添加本视频规则后，可按视频管理。导入和导出只影响当前列表。正则支持一个量词，不支持分组和引用。");
    hint.className = "bc-muted";
    node.append(head, field, tags, message, hint);
  }
  let id = "", local = player, busy = false;
  const exports = new Map();
  const list = () => local && !id ? [] : ruleList(config, local ? id : "");
  const report = text => { message.textContent = text; };
  async function run(fn) {
    if (busy || ctx.signal.aborted) return;
    busy = true;
    report("");
    try { await fn(); } catch (error) { report(error.message); }
    finally { busy = false; }
  }
  function button(label, action, active) {
    const btn = element("button", label);
    btn.className = "bc-btn";
    btn.type = "button";
    if (active !== undefined) btn.setAttribute("aria-pressed", String(active));
    btn.onclick = () => run(action);
    return btn;
  }
  function select(key) {
    local = !!key;
    if (local) id = key;
    input.value = "";
    render();
  }
  function write(items) {
    if (local && (!id || (player && videoKey(window.biliPlayer) !== id))) throw Error("视频已切换，请重新操作");
    return save(config, local ? id : "", items);
  }
  async function add() {
    const value = input.value.trim();
    if (!value) return;
    await write([...list(), value]);
    if (input.value.trim() === value) input.value = "";
  }
  const submit = button("添加", add);
  if (!player) submit.classList.add("bc-save");
  field.append(input, submit);
  for (const type of ["click","keydown","keyup","keypress","pointerdown"]) node.addEventListener(type, e => e.stopPropagation());
  input.onkeydown = e => {
    if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); run(add); }
  };
  function render() {
    const videos = player ? [] : Object.keys(videoRules(config)).filter(id => /^(?:BV[a-zA-Z0-9]{1,20}|av[1-9]\d*)(?:-[1-9]\d*)?$/.test(id));
    if (!player && local && !videos.includes(id)) local = false;
    head.replaceChildren();
    if (player) {
      head.append(element("strong", "BiliCat 弹幕屏蔽"));
      const tab = button("本视频", () => select(id), local);
      tab.disabled = !id;
      head.append(tab, button("全局", () => select(""), !local));
    } else {
      const scope = element("select");
      scope.className = "bc-input";
      scope.setAttribute("aria-label", "规则范围");
      for (const key of ["", ...videos]) {
        const option = element("option", key ? "按视频 · " + key : "全局");
        option.value = key;
        option.selected = key === (local ? id : "");
        scope.append(option);
      }
      if (!videos.length) {
        const empty = element("option", "按视频 · 暂无规则");
        empty.disabled = true;
        scope.append(empty);
      }
      scope.onchange = event => select(event.target.value);
      head.append(scope, tools);
    }
    input.disabled = submit.disabled = local && !id;
    tags.replaceChildren(...list().map(word => {
      const tag = button(word + " ×", () => write(list().filter(w => w !== word)));
      tag.setAttribute("aria-label", "移除屏蔽词 " + word);
      return tag;
    }));
    tools.replaceChildren();
    if (local && id) tools.append(button("清空本视频", () => write([])));
    tools.append(button("导入", () => {
      const target = local ? id : "";
      window.BiliComponents.IconTools.chooseFile(".json", async file => {
        if (file.size > 256000) throw Error("规则文件不能超过 250 KB");
        const incoming = words(JSON.parse(await file.text()));
        if (ctx.signal.aborted || target !== (local ? id : "")) return;
        await write([...list(), ...incoming]);
      }, report);
    }), button("导出", () => {
      const link = element("a");
      const url = URL.createObjectURL(new Blob([JSON.stringify(list(), null, 2)], { type: "application/json" }));
      link.href = url;
      link.download = "BiliCat-" + (local ? id : "global") + ".json";
      exports.set(url, setTimeout(() => {
        exports.delete(url);
        URL.revokeObjectURL(url);
      }, 30000));
      link.click();
    }));
    if (player) switches.replaceChildren(...Object.entries(options).map(([key, [label]]) => {
      const enabled = config.get(key);
      return button((enabled ? "✓ " : "") + label, () => config.set(key, !enabled), enabled);
    }));
  }
  ctx.onDispose(config.onChange(render));
  ctx.onDispose(() => {
    for (const [url, timer] of exports) {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
    }
    exports.clear();
    node.remove();
  });
  render();
  return {
    node, get id() { return id; },
    switchVideo(key) {
      id = key;
      input.value = "";
      report(key ? "" : "正在识别视频");
      render();
    },
  };
}

function start(ctx) {
  const style = element("style", css);
  document.head.append(style);
  ctx.onDispose(() => style.remove());
  if (location.pathname.endsWith("/player.html") || location.pathname.endsWith("/index.html")) {
    mountPlayer(ctx, editor(ctx, true));
  }
}

export function onReady(ctx) {
  if (ctx.whileActive) ctx.whileActive(start);
  else start(ctx);
}

export function onSettingsPageLoaded(view, ctx) {
  const panel = editor(ctx, false);
  view.createSettingsItem({
    id: "bilicat-danmaku-filter", name: "弹幕屏蔽增强",
    description: "关键词 正则 合并 复读 小狗 弹幕列表 本视频 全局",
    children: [
      Vue.h("div", { onVnodeMounted: vnode => vnode.el.append(panel.node) }),
      ...Object.entries(options).map(([key, [label, description]]) =>
        view.bind(ctx.config, key, window.BiliComponents.Checkbox, { label, description })),
    ],
  });
}
