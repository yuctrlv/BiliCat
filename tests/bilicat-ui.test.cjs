const { test, before } = require("node:test");
const assert = require("node:assert/strict");
require("./helpers.cjs");

let components, PluginConfigView, renderSetting;
before(async () => {
  const h = (type, props, children) => ({ type, props, children });
  global.document = Object.assign(new EventTarget(), { createElement: () => ({}) });
  global.Vue = { ref: value => ({ value }), reactive: value => value, h, createVNode: h };
  components = await import("../packages/core/src/renderer/components/index.js");
  ({ PluginConfigView } = await import("../packages/core/src/renderer/views/PluginConfigView.js"));
  ({ renderSetting } = await import("../packages/core/src/renderer/components/SettingRow.js"));
});

test("独立复选框保存失败时恢复原值，禁用时不触发插件回调", async t => {
  const { Checkbox, Toast } = components;
  t.mock.method(Toast, "show", () => {});
  const save = t.mock.fn(async () => { throw new Error("保存失败"); });
  for (const disabled of [false, true]) {
    const box = new Checkbox({ label: "开关", disabled, onChange: save });
    const button = renderSetting(box).children[1];
    assert.equal(button.props.role, "switch");
    const pending = button.props.onClick();
    assert.equal(box.value.value, !disabled);
    await pending;
    assert.equal(renderSetting(box).children[1].props["aria-checked"], false);
  }
  assert.equal(save.mock.callCount(), 1);
});

test("开关保存期间收到新配置，旧请求失败不会覆盖新值", async t => {
  const { Switch, Toast } = components;
  t.mock.method(Toast, "show", () => {});
  const save = Promise.withResolvers();
  const toggle = new Switch({ onChange: () => save.promise });
  const render = toggle._initVNode().type.setup();
  const pending = render().props.onClick();
  toggle.setValue(true);
  save.reject(new Error("过期"));
  await pending;
  assert.equal(render().props["aria-checked"], true);
});

test("搜索能定位组合行内的配置键、说明和自定义文字，插件退出后移除分组和监听", t => {
  const { Checkbox, FlexRow } = components;
  const page = new AbortController();
  const plugin = new AbortController();
  const unsubscribe = t.mock.fn();
  const config = { get: () => true, onChange: () => unsubscribe };
  const view = new PluginConfigView(config, page.signal);
  const scoped = view.forPlugin(plugin.signal, "demo");
  const box = scoped.bind(config, "hideVideo", Checkbox, { label: "隐藏视频", description: "推荐页" });
  scoped.createSettingsItem({
    name: "首页", children: [new FlexRow({ children: [box] }), Vue.h("p", null, "自定义提示")],
  });
  view.createSettingsItem({ name: "其他", children: [] });
  for (const query of ["首页", "隐藏视频", "推荐页", "HIDEvideo", "提示"]) {
    view._catalogState.query = query;
    assert.deepEqual(view.filteredItems().map(item => item.name), ["首页"]);
  }
  global.requestAnimationFrame = fn => fn();
  plugin.abort();
  assert.equal(unsubscribe.mock.callCount(), 1);
  assert.equal(view.filteredItems().length, 0);
  view._catalogState.query = "";
  assert.equal(view.filteredItems().length, 1);
});

test("安装地址提示能区分仓库、指定版本、Release 和 HTTPS 压缩包", async () => {
  const { sourceHint } = await import("../packages/core/src/renderer/views/PluginInstallDialog.js");
  for (const [input, expected] of [
    [" cat/plugin ", "GitHub 仓库"], ["cat/plugin@v1", "固定版本"],
    ["https://github.com/cat/plugin/releases/tag/v1", "Release"],
    ["https://example.org/plugin.zip?download=1", "远程 ZIP"],
    ["http://example.org/plugin.zip", "请使用 HTTPS"],
  ]) assert.equal(sourceHint(input), expected);
});

test("更多菜单在外部点击、Esc 和组件卸载后释放文档监听", t => {
  const { Menu } = components;
  const events = new Map();
  t.mock.method(document, "addEventListener", (type, fn) => events.set(type, fn));
  t.mock.method(document, "removeEventListener", (type, fn) => {
    if (events.get(type) === fn) events.delete(type);
  });
  const trigger = { focus: t.mock.fn(), parentElement: { contains: el => el === trigger } };
  const render = Menu.setup({ label: "更多", items: [] });
  const open = () => render().children[0].props.onClick({ currentTarget: trigger });
  open();
  events.get("pointerdown")({ target: trigger });
  assert.ok(render().children[1]);
  events.get("pointerdown")({ target: {} });
  assert.equal(render().children[1], false);
  assert.equal(events.size, 0);
  open();
  events.get("keydown")({ key: "Escape" });
  assert.equal(trigger.focus.mock.callCount(), 1);
  assert.equal(events.size, 0);
  open();
  render().props.onVnodeBeforeUnmount();
  assert.equal(events.size, 0);
});

test("插件统计点击后只展示对应插件，停用插件仍保留可读错误和恢复内置入口", async t => {
  const { mountPluginsView } = await import("../packages/core/src/renderer/views/PluginsView.js");
  const scope = new AbortController();
  global.app = { __vue_app__: { component: name => name } };
  let draw;
  Vue.render = vnode => { draw = vnode.type.setup(); };
  const management = {
    listPlugins: async () => ({
      globalEnabled: true,
      plugins: [
        { id: "one", name: "可用", enabled: true, source: "builtin" },
        { id: "two", name: "故障", enabled: false, source: "user", error: "缺少文件", overridesBuiltin: true },
      ],
    }),
  };
  const view = mountPluginsView({}, {
    config: { get: () => [] }, management, signal: scope.signal, settingsFor: () => null,
  });
  await view.refreshPlugins();
  function nodes(vnode) {
    return [vnode, ...(Array.isArray(vnode?.children) ? vnode.children.flatMap(nodes) : [])];
  }
  const cards = () => nodes(draw()).filter(node => node?.type === "article");
  assert.equal(cards().length, 2);
  const issues = nodes(draw()).find(node => node?.type === "button" && node.children?.includes("异常"));
  issues.props.onClick();
  const result = cards();
  assert.deepEqual(result.map(item => item.props.key), ["two"]);
  assert.ok(nodes(result[0]).some(node => node?.children === "加载错误：缺少文件"));
  const menu = nodes(result[0]).find(node => node?.type === components.Menu);
  const render = components.Menu.setup(menu.props);
  render().children[0].props.onClick({ currentTarget: {} });
  const options = render().children[1].children;
  assert.ok(options.some(item => item.children === "恢复内置" && item.props.class.includes("is-error")));
  render().props.onVnodeBeforeUnmount();
  scope.abort();
});


const svg = "data:image/svg+xml;base64," + btoa('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>');

test("插件图标和配色跨配置重载保留，非法来源不落盘，重置仅影响指定插件", async () => {
  const { patchConfig, readConfig } = require("./helpers.cjs");
  const { savePluginIcon } = await import("../packages/core/src/renderer/views/PluginIconDialog.js");
  const { pluginAvatar, catTV, setBrand } = await import("../packages/core/src/renderer/assets/icons.js");
  const config = { get: key => readConfig()[key], set: (key, value) => patchConfig("", { [key]: value }) };
  const preset = { preset: "theme-fix", color: "#abcdef" };
  await savePluginIcon(config, "one", preset);
  await savePluginIcon(config, "two", svg);
  for (const value of ["javascript:alert(1)", "data:text/html;base64,PHN2Zy8+", "data:image/png;base64,AAAA",
    "data:image/svg+xml;base64," + btoa("<svg>" + " ".repeat(131072)), { ...preset, color: "url(x)" },
    { ...preset, preset: ["theme-fix"] }, { ...preset, color: ["#abcdef"] },
    "https://other.example/icon.png", "data:image/svg+xml;base64," + btoa("<!-- a--b <!-- --> <svg/>")]) {
    await assert.rejects(savePluginIcon(config, "two", value));
  }
  const icons = readConfig().pluginCustomIcons;
  assert.deepEqual(icons, { one: preset, two: svg });
  assert.equal(pluginAvatar({ id: "one" }, icons.one).props.style.color, preset.color);
  assert.equal(pluginAvatar({ id: "two" }, icons.two).children[0].props.src, svg);
  await savePluginIcon(config, "two", null);
  assert.deepEqual(readConfig().pluginCustomIcons, { one: preset });
  setBrand("custom", svg);
  assert.equal(catTV().type, "img");
  assert.equal(catTV(18).props.src, svg);
  setBrand();
  assert.equal(catTV().type, "svg");
});

function sharedTheme(data) {
  // 主题包只分享外观，不覆盖接收方的本地资源与页面操作偏好。
  const { "splash-image-path": splash, "splash-mode": mode, "bg-image-path": local, "font-file": font,
    "font-name": name, "font-video": video, "sidebar-page-actions": pageActions, ...shared } = data;
  return shared;
}

test("主题包往返保留搭配，拒绝未知字段、未知入口和伪装图片", async t => {
  const { importTheme, exportTheme } = await import("../plugins/bilicat-icon-studio/src/theme.js");
  global.window = { BiliComponents: components.default };
  global.Image = class { async decode() {} };
  t.after(() => { delete global.window; delete global.Image; });
  const data = { ...require("../plugins/bilicat-icon-studio/defaults.json"),
    "sidebar-icon-pack": "minimal", "custom-sidebar-icons": { message: svg }, "brand-logo-custom": svg };
  data["sidebar-quick-links"] = ["history", "favorite"];
  data["home-layout"] = "list-2";
  data["bg-scope"] = "settings";
  const json = exportTheme({ get: key => data[key] });
  const shared = sharedTheme(data);
  assert.deepEqual(await importTheme(json), shared);
  assert.equal(JSON.parse(json).version, 4);
  const v3 = Object.fromEntries(Object.entries(shared).filter(([key]) => !key.startsWith("bg-") && key !== "cat-decorations"));
  assert.deepEqual(await importTheme(JSON.stringify({ version: 3, ...v3 })), v3);
  const { "ui-accent-global": globalAccent, "replace-header-logo": replaceLogo, "header-search-style": search,
    "home-layout": layout, "sidebar-quick-links": links, ...v2 } = v3;
  assert.deepEqual(await importTheme(JSON.stringify({ version: 2, ...v2 })), v2);
  const legacy = Object.fromEntries(Object.entries(v2).filter(([key]) => !key.startsWith("ui-") && key !== "beautify-native-settings"));
  assert.deepEqual(await importTheme(JSON.stringify({ version: 1, ...legacy })), legacy);
  for (const invalid of [{ "font-video": false }, { "font-file": "../font.ttf" }, { "splash-image-path": "../x" }, { version: 5 }, { version: 2 }, { "bg-image-path": "../file" },
    { "bg-preset": "url(x)" }, { "bg-scope": "all" }, { "bg-opacity": "45" }, { "bg-opacity": 0 },
    { "bg-blur": ["soft"] }, { "cat-decorations": 1 },
    { "sidebar-page-actions": false }, { "sidebar-quick-links": ["unknown"] }, { "sidebar-quick-links": ["history", "history"] },
    { "ui-accent-global": 1 }, { "replace-header-logo": "true" }, { "header-search-style": "other" }, { "home-layout": "cols-9" }, { version: 1 }, { extra: true }, { "sidebar-shortcut": 1 }, { "sidebar-icon-pack": ["minimal"] },
    { "ui-accent-custom": "#fff; color:red" }, { "ui-radius": "wide" }, { "ui-density": [] }, { "ui-accent": "red" },
    { "custom-sidebar-icons": { game: svg } }, { "custom-sidebar-icons": { home: "https://example.org/x" } },
    { "brand-logo-custom": "data:image/svg+xml;base64," + btoa("<html/>") }]) {
    await assert.rejects(importTheme(JSON.stringify({ ...JSON.parse(json), ...invalid })));
  }
});


test("设置页实时更新卡片和强调色，关闭美化及退出页面时清理", async t => {
  const { mountAppearance } = await import("../plugins/bilicat-icon-studio/src/appearance.js");
  const old = global.document;
  t.after(() => { global.document = old; });
  const vars = new Map();
  const classes = new Set();
  const root = {
    classList: { toggle: (key, on) => on ? classes.add(key) : classes.delete(key), remove: key => classes.delete(key) },
    style: { setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k) },
  };
  let style, change;
  global.document = {
    querySelector: selector => selector === ".app_settings" && root,
    head: { append(node) { style = node; } },
    createElement: () => ({ remove() { style = null; } }),
  };
  const data = { ...require("../plugins/bilicat-icon-studio/defaults.json") };
  const cleanups = [];
  mountAppearance({
    config: { get: key => data[key], onChange(fn) { change = fn; return () => { change = null; }; } },
    onDispose: fn => cleanups.push(fn),
  });
  assert.ok(classes.has("bc-native-beautified"));
  const rules = style.textContent;
  assert.match(rules, /\.settings_catalog:not[^{}]+\{[^}]*left: 24px[^}]*right: auto[^}]*width: 176px/);
  assert.match(rules, /\.settings_content--padding \{[^}]*padding-left: 224px/);
  assert.match(rules, /\.settings_catalog--item \{[^}]*display: flex[^}]*align-items: center[^}]*height: 36px[^}]*line-height: 1\.3[^}]*padding: 0 12px 0 16px[^}]*border-left: none/);
  assert.match(rules, /\.settings_catalog--item::before \{[^}]*display: none !important/);
  assert.equal(rules.match(/inset 3px/g)?.length, 1);
  assert.match(rules, /width < 860px[\s\S]*display: none[\s\S]*padding-inline: 16px/);
  assert.equal(vars.get("--bc-card-radius"), "12px");
  Object.assign(data, { "ui-radius": "rounded", "ui-density": "compact", "ui-accent": "custom", "ui-accent-custom": "#112233" });
  change("ui-accent");
  assert.equal(vars.get("--bc-card-radius"), "16px");
  assert.equal(vars.get("--bc-row-pad"), "8px");
  assert.equal(vars.get("--bc-accent"), "#112233");
  data["ui-accent-custom"] = "url(https://example.org)";
  change("ui-accent-custom");
  assert.equal(vars.get("--bc-accent"), "#FF6699");
  data["beautify-native-settings"] = false;
  change("beautify-native-settings");
  assert.equal(classes.size, 0);
  assert.equal(vars.get("--bc-card-radius"), "16px");
  data["beautify-native-settings"] = true;
  change("beautify-native-settings");
  cleanups.forEach(fn => fn());
  assert.equal(classes.size + vars.size, 0);
  assert.equal(style, null);
  assert.equal(change, null);
});

function mockLayout(t) {
  const previous = { ResizeObserver: global.ResizeObserver, render: Vue.render };
  global.ResizeObserver = class { observe() {} disconnect() {} };
  Vue.render = (vnode, el) => { el.vnode = vnode; };
  t.after(() => { global.ResizeObserver = previous.ResizeObserver; Vue.render = previous.render; });
}

test("替换消息图标保留原节点，切回默认或停用后释放插槽和样式", async t => {
  mockLayout(t);
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const original = global.document;
  global.window = { BiliComponents: components.default };
  global.location = { pathname: "/index.html" };
  global.MutationObserver = class { observe() {} disconnect() {} };
  t.after(() => {
    global.document = original;
    delete global.window;
    delete global.location;
    delete global.MutationObserver;
  });
  const children = [];
  const classes = new Set();
  const badge = { textContent: "9" };
  const native = {
    get previousElementSibling() { return children[children.indexOf(this) - 1]; },
    before(node) { children.splice(children.indexOf(this), 0, node); },
  };
  children.push(native, badge);
  const message = {
    querySelector: s => s.startsWith("svg") ? native : null,
    matches: s => s === ".message",
    classList: { contains: k => classes.has(k), add: k => classes.add(k), remove: k => classes.delete(k) },
  };
  let style;
  global.document = {
    documentElement: { dataset: {} }, addEventListener() {}, removeEventListener() {},
    head: { append(node) { style = node; node.isConnected = true; } },
    querySelector: () => null, querySelectorAll: () => [message],
    createElement: tag => ({
      tag, style: {}, setAttribute() {}, append(child) { this.firstChild = child; },
      remove() {
        this.isConnected = false;
        if (children.includes(this)) children.splice(children.indexOf(this), 1);
      },
    }),
  };
  const listeners = new Set();
  const dispose = [];
  const data = { "custom-sidebar-icons": { message: svg } };
  studio.onReady({
    config: { get: key => data[key], onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); } },
    onDispose: fn => dispose.push(fn),
  });
  assert.equal(children[0].firstChild.src, svg);
  assert.equal(children[0].firstChild.tag, "img");
  assert.equal(children[1], native);
  assert.equal(children[2], badge);
  assert.ok(classes.has("bc-icon-replaced"));
  data["custom-sidebar-icons"] = {};
  for (const listener of listeners) listener("custom-sidebar-icons");
  assert.deepEqual(children, [native, badge]);
  assert.equal(style.isConnected, false);
  data["sidebar-icon-pack"] = "bilicat";
  for (const listener of listeners) listener("sidebar-icon-pack");
  assert.equal(children.length, 3);
  data["sidebar-icon-pack"] = "duotone";
  for (const listener of listeners) listener("sidebar-icon-pack");
  assert.match(children[0].innerHTML, /fill-opacity="0.16"/);
  assert.match(children[0].innerHTML, /stroke="currentColor"/);
  dispose.forEach(fn => fn());
  assert.deepEqual(children, [native, badge]);
  assert.equal(classes.size, 0);
  assert.equal(listeners.size, 0);
  assert.equal(style.isConnected, false);
});


test("猫耳入口等待设置标签挂载再切换，关闭快捷入口后移除", async t => {
  mockLayout(t);
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const previous = { document, app: global.app };
  const scope = new AbortController();
  t.after(() => {
    scope.abort();
    Object.assign(global, previous);
    delete global.window;
    delete global.location;
    delete global.MutationObserver;
  });
  global.window = { BiliComponents: components.default };
  global.location = { pathname: "/index.html" };
  global.MutationObserver = class { observe() {} disconnect() {} };
  let tab, shortcut, route;
  const settings = { before(node) { shortcut = node; } };
  global.app = { __vue_app__: { config: { globalProperties: {
    $router: { push: async path => { route = path; } },
  } } } };
  global.document = Object.assign(new EventTarget(), {
    head: { append(node) { node.isConnected = true; } },
    documentElement: { dataset: {} },
    querySelector: s => s.startsWith(".app_settings") ? tab : s.startsWith(".app_sidebar") ? settings : null,
    querySelectorAll: () => [],
    createElement: () => ({
      style: {}, append() {}, setAttribute() {},
      remove() { if (shortcut === this) shortcut = null; },
    }),
  });
  const listeners = new Set();
  let enabled = true;
  studio.onReady({
    signal: scope.signal,
    config: {
      get: k => k === "sidebar-shortcut" && enabled,
      onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    },
    onDispose: fn => scope.signal.addEventListener("abort", fn),
  });
  await shortcut.onclick();
  assert.equal(route, "/page/settings");
  tab = { click: t.mock.fn() };
  document.dispatchEvent(new Event("bilicat:settings-ready"));
  document.dispatchEvent(new Event("bilicat:settings-ready"));
  assert.equal(tab.click.mock.callCount(), 1);
  enabled = false;
  for (const listener of listeners) listener("sidebar-shortcut");
  assert.equal(shortcut, null);
  scope.abort();
});

test("三套十三枚侧栏图标和品牌预设支持新旧主题往返", async t => {
  const { labels, iconSource } = await import("../plugins/bilicat-icon-studio/src/sidebar.js");
  const { importTheme, exportTheme, packs, brands } = await import("../plugins/bilicat-icon-studio/src/theme.js");
  const { catTV, setBrand } = await import("../packages/core/src/renderer/assets/icons.js");
  global.window = { BiliComponents: components.default };
  t.after(() => { delete global.window; setBrand(); });
  assert.deepEqual(Object.keys(packs), ["default", "bilicat", "duotone", "minimal"]);
  for (const pack of ["bilicat", "duotone", "minimal"]) {
    const icons = Object.keys(labels).map(key => iconSource(key, pack));
    assert.equal(new Set(icons).size, 13);
    for (const icon of icons) assert.match(icon, /^<svg .*currentColor.*<\/svg>$/);
  }
  assert.match(iconSource("settings", "minimal"), /var\(--bg1, #ffffff\)/);
  for (const preset of ["default", "ragdoll", "blackcat", "custom", "duotone", "fluent"]) {
    assert.ok(brands[preset]);
    const old = { "sidebar-shortcut": true, "sidebar-icon-pack": preset === "duotone" ? "duotone" : "bilicat",
      "custom-sidebar-icons": {}, "brand-logo-preset": preset, "brand-logo-custom": "" };
    assert.deepEqual(await importTheme(JSON.stringify({ version: 1, ...old })), old);
    const data = { ...require("../plugins/bilicat-icon-studio/defaults.json"), ...old };
    assert.deepEqual(await importTheme(exportTheme({ get: key => data[key] })), sharedTheme(data));
    setBrand(preset);
    if (["duotone", "fluent"].includes(preset)) assert.equal(catTV().props.viewBox, "0 0 28 28");
  }
});

function clientFixture(t) {
  const saved = { document, window: global.window, app: global.app, location: global.location,
    MutationObserver: global.MutationObserver };
  mockLayout(t);
  const cleanups = [], listeners = new Set(), routes = [];
  const data = { ...require("../plugins/bilicat-icon-studio/defaults.json") };
  const ctx = {
    config: {
      get: key => data[key],
      onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    },
    onDispose: fn => cleanups.push(fn),
  };
  function change(key, value) {
    data[key] = value;
    for (const fn of listeners) fn(key, value);
  }
  function dispose() {
    cleanups.splice(0).forEach(fn => fn());
    assert.equal(listeners.size, 0);
  }
  t.after(() => { dispose(); Object.assign(global, saved); });
  function element(tag) {
    const props = new Map();
    const events = new EventTarget();
    return {
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
      dispatchEvent: events.dispatchEvent.bind(events),
      tag, children: [], dataset: {}, classList: Object.assign(new Set(), { contains: Set.prototype.has }), attrs: {},
      style: {
        props, setProperty: (k, v) => props.set(k, v), removeProperty: k => props.delete(k),
        getPropertyValue: k => props.get(k) ?? "", getPropertyPriority: () => "",
      },
      setAttribute(k, v) { this.attrs[k] = v; },
      get previousElementSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) - 1]; },
      append(node) { node.remove(); this.children.push(node); node.parentNode = this; node.isConnected = true; },
      before(node) {
        node.remove();
        const siblings = this.parentNode.children;
        siblings.splice(siblings.indexOf(this), 0, node);
        node.parentNode = this.parentNode;
        node.isConnected = true;
      },
      remove() {
        if (!this.parentNode) return;
        const siblings = this.parentNode.children;
        siblings.splice(siblings.indexOf(this), 1);
        this.parentNode = null;
        this.isConnected = false;
      },
    };
  }
  const [root, bar, left, right, native, divider, sidebar, settings] =
    ["html", "header", "div", "div", "svg", "div", "ul", "li"].map(element);
  left.classList.remove = key => left.classList.delete(key);
  left.append(native);
  right.append(divider);
  sidebar.append(settings);
  bar.clientWidth = 860;
  bar.getBoundingClientRect = () => ({ left: 64 });
  left.getBoundingClientRect = () => ({ right: 210 });
  right.offsetWidth = 240;
  const center = element("div");
  center.closest = s => s.includes(".app_header--wrapper") ? bar : null;
  center.querySelectorAll = () => center.children;
  bar.matches = s => s.includes(".app_header--wrapper");
  bar.querySelector = s => s === ".app_header--left" ? left : s === ".app_header--center" ? center : right;
  left.querySelector = s => s === ".app_header--left-logo" ? native : null;
  const search = element("div");
  right.querySelector = s => s === ".app_header--right-search" ? search : divider;
  global.document = Object.assign(new EventTarget(), {
    documentElement: root, head: element("head"), body: element("body"), createElement: element,
    querySelector: s => s === ".app_header--wrapper" ? bar : s.includes('[title="设置"]') ? settings : null,
    querySelectorAll: s => s.startsWith(".app_header--wrapper,") ? [bar] : [],
  });
  global.window = { BiliComponents: { ...components.default, applyClientStyles: () => () => {} } };
  global.location = { pathname: "/index.html", hash: "#/page/home", reload: t.mock.fn() };
  global.app = { __vue_app__: { config: { globalProperties: { $router: {
    push(path) { routes.push(path); location.hash = "#" + path; },
  } } } } };
  const observers = new Set();
  global.MutationObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(target, options) { if (target === document.body || target === bar) observers.add(this); this.options = options; }
    disconnect() { observers.delete(this); }
  };
  function mutate(target, attribute) {
    for (const observer of [...observers]) {
      if (attribute && !observer.options.attributeFilter?.includes(attribute)) continue;
      observer.callback([{ target, type: attribute ? "attributes" : "childList", addedNodes: [], removedNodes: [] }]);
    }
  }
  return { ctx, change, dispose, routes, search, root, bar, left, right, native, divider, sidebar, settings, center, mutate };
}

test("快捷入口随扩展加载合并到隐藏按钮下方，退出后回退且仍使用工坊配置", async t => {
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { visibilitySettings } = await import("../plugins/bililoader-extension/src/modules/visibility/settings.js");
  const { ctx, change, dispose } = clientFixture(t);
  global.requestAnimationFrame = fn => fn();
  const icons = new AbortController();
  const view = new PluginConfigView({}, new AbortController().signal);
  change("sidebar-quick-links", ["history"]);
  change("sidebar-shortcut", true);
  ctx.config.set = t.mock.fn(change);
  studio.onSettingsPageLoaded(view.forPlugin(icons.signal, "bilicat-icon-studio"), ctx);
  const sections = view.filteredItems();
  assert.deepEqual(sections.map(item => item.name), ["界面美化", "壁纸与开屏", "主页与顶栏", "图标与品牌", "侧边栏"]);
  for (const [query, name] of [["home-layout", "主页与顶栏"], ["font-video", "主页与顶栏"], ["sidebar-icon-pack", "图标与品牌"],
    ["bg-scope", "壁纸与开屏"], ["splash-mode", "壁纸与开屏"]]) {
    view._catalogState.query = query;
    assert.deepEqual(view.filteredItems().map(item => item.name), [name]);
  }
  view._catalogState.query = "";
  const videoFont = sections.find(item => item.name === "主页与顶栏").children.at(-1);
  const videoToggle = () => renderSetting(videoFont).children[1].props;
  assert.equal(videoToggle()["aria-checked"], true);
  await videoToggle().onClick();
  assert.equal(ctx.config.get("font-video"), false);
  assert.equal(videoToggle()["aria-checked"], false);
  ctx.config.set.mock.resetCalls();
  function sidebar() {
    const groups = view.filteredItems().filter(item => item.name === "侧边栏");
    assert.equal(groups.length, 1);
    return groups[0].children;
  }
  const [links, pageActions, shortcut] = sidebar();
  assert.deepEqual(links._options.map(o => o.label), ["稍后再看", "我的收藏", "历史记录", "离线缓存"]);
  assert.deepEqual(links._checkboxes.map(box => box.value.value), [false, false, true, false]);
  window.__bililoader_visibility = { HOME_TABS: [], getSidebarPages: () => [], getSidebarButtons: () => [] };
  const config = { get: key => require("../plugins/bililoader-extension/defaults.json")[key], onChange: () => () => {} };
  function loadSidebar(signal) {
    const scoped = view.forPlugin(signal, "bililoader-extension");
    const children = visibilitySettings(scoped, { config }).sidebar;
    scoped.createSettingsItem({ id: "bl-sidebar-item", name: "侧边栏", children });
    return children;
  }
  const extension = new AbortController();
  const native = loadSidebar(extension.signal);
  assert.deepEqual(sidebar(), [...native, links, pageActions, shortcut]);
  for (const query of ["sidebar-quick-links", "sidebar-page-actions", "刷新", "sidebar-shortcut", "我的收藏"]) {
    view._catalogState.query = query;
    assert.deepEqual(view.filteredItems().map(item => item.id), ["bl-sidebar-item"]);
  }
  view._catalogState.query = "";
  extension.abort();
  assert.deepEqual(sidebar(), [links, pageActions, shortcut]);
  const toggle = () => renderSetting(pageActions).children[1].props;
  assert.equal(toggle()["aria-checked"], true);
  await toggle().onClick();
  assert.equal(ctx.config.get("sidebar-page-actions"), false);
  assert.equal(toggle()["aria-checked"], false);
  change("sidebar-page-actions", true);
  assert.equal(toggle()["aria-checked"], true);
  await renderSetting(shortcut.children[0]).children[1].props.onClick();
  assert.deepEqual(ctx.config.set.mock.calls.at(-1).arguments, ["sidebar-shortcut", false]);
  const reloaded = new AbortController();
  const restored = loadSidebar(reloaded.signal);
  assert.deepEqual(sidebar(), [...restored, links, pageActions, shortcut]);
  icons.abort();
  assert.deepEqual(sidebar(), restored);
  reloaded.abort();
  assert.equal(view.filteredItems().length, 0);
  dispose();
});

test("播放器窗口同步全局强调色，关闭、恢复樱花粉和停用时清除五个变量", async t => {
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { ctx, change, root, dispose } = clientFixture(t);
  location.pathname = "/player.html";
  studio.onReady(ctx);
  const vars = root.style.props;
  assert.equal(vars.size, 0);
  change("ui-accent", "blue");
  assert.deepEqual(Object.fromEntries(vars), {
    "--brand_pink": "#2799E6", "--brand_pink_rgb": "39, 153, 230",
    "--brand_pink_hover": "rgb(78, 171, 235)", "--brand_pink_thin": "rgba(39, 153, 230, 0.12)",
    "--bpx-primary-color": "#2799E6",
  });
  change("ui-accent-global", false);
  assert.equal(vars.size, 0);
  change("ui-accent-global", true);
  assert.equal(vars.size, 5);
  change("ui-accent", "pink");
  assert.equal(vars.size, 0);
  change("ui-accent-custom", "#0102ff");
  change("ui-accent", "custom");
  assert.equal(vars.get("--brand_pink_rgb"), "1, 2, 255");
  dispose();
  assert.equal(vars.size, 0);
});

test("猫猫品牌兼容旧自定义配置并固定默认猫耳电视，首页跳转与关闭均保留原节点", async t => {
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { ctx, left, native, routes, change, dispose } = clientFixture(t);
  studio.onReady(ctx);
  const brand = left.children[1];
  assert.equal(brand.className, "bc-header-brand");
  assert.ok(left.classList.has("bc-brand-enabled"));
  assert.equal(brand.vnode.type()[0].props.width, 34);
  assert.equal(brand.vnode.type()[1], "BiliCat");
  change("brand-logo-custom", svg);
  change("brand-logo-preset", "custom");
  assert.equal(brand.vnode.type()[0].props.src, undefined);
  brand.onclick();
  assert.deepEqual(routes, ["/page/home"]);
  change("replace-header-logo", false);
  assert.deepEqual(left.children, [native]);
  assert.equal(left.classList.size, 0);
  change("replace-header-logo", true);
  dispose();
  assert.deepEqual(left.children, [native]);
  assert.equal(left.classList.size, 0);
  assert.equal(brand.vnode, null);
});

test("没有关联窗口时搜索监听回退到文档，停用后释放", async t => {
  const { getEventListeners } = require("node:events");
  const { ctx, dispose } = clientFixture(t);
  const { mountLayout } = await import("../plugins/bilicat-icon-studio/src/layout.js");
  mountLayout(ctx);
  assert.equal(getEventListeners(document, "mousedown").length, 1);
  dispose();
  assert.equal(getEventListeners(document, "mousedown").length, 0);
});

test("居中搜索预留窗口按钮，窄屏隐藏快捷组，宽幅和原版移除快捷组", async t => {
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { ctx, root, bar, right, routes, divider, change, dispose } = clientFixture(t);
  studio.onReady(ctx);
  const css = document.head.children[0].textContent;
  assert.equal(root.dataset.bcSearch, "centered");
  assert.match(css, /width < 920px\) \{ \.bc-header-quick-actions \{ display: none/);
  assert.match(css, /clamp\(280px, 38vw, 440px\)/);
  assert.match(css, /clamp\(340px, 46vw, 540px\)/);
  assert.match(css, /\.search-panel,\.search-panel-popover\)[^}]+width: calc\(100% \+ 2px\)/);
  assert.equal(root.style.props.has("--bc-search-space"), false);
  const group = divider.previousElementSibling;
  assert.deepEqual(group.children.map(node => node.title), ["刷新当前页", "稍后再看", "我的收藏"]);
  for (const button of group.children) button.onclick();
  assert.equal(location.reload.mock.callCount(), 1);
  assert.deepEqual(routes, ["/page/mine/watch-later", "/page/mine/favorite"]);
  location.hash = "#/page/home";
  studio.onPageLoaded(location.hash);
  change("header-search-style", "wide");
  assert.equal(root.dataset.bcSearch, "wide");
  assert.deepEqual(right.children, [divider]);
  change("header-search-style", "default");
  assert.equal(root.dataset.bcSearch, "default");
  assert.equal(root.dataset.bcPill, undefined);
  assert.equal(root.style.props.has("--bc-search-space"), false);
  change("header-search-style", "centered");
  dispose();
  assert.deepEqual(right.children, [divider]);
  assert.equal(root.dataset.bcSearch, undefined);
});

for (const mode of ["centered", "wide"]) {
  test(`${mode} 搜索在各页延续，设置页释放标签空间`, async t => {
    const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
    const { ctx, change, root, right, divider, left, dispose } = clientFixture(t);
    change("header-search-style", mode);
    studio.onReady(ctx);
    assert.equal(root.dataset.bcSearch, mode);
    for (const path of ["settings"]) {
      location.hash = "#/page/" + path;
      studio.onPageLoaded(location.hash);
      assert.equal(root.dataset.bcSearch, undefined);
      assert.equal(root.dataset.bcPill, "");
      assert.equal(root.style.props.get("--bc-tabs-left"), "224px");
      assert.equal(root.style.props.has("--bc-search-space"), false);
      assert.deepEqual(right.children, [divider]);
      assert.equal(left.children[1].className, "bc-header-brand");
    }
    location.hash = "#/page/mine/favorite";
    studio.onPageLoaded(location.hash);
    assert.equal(root.dataset.bcSearch, mode);
    location.hash = "#/page/home/recommends?from=sidebar";
    studio.onPageLoaded(location.hash);
    assert.equal(root.dataset.bcSearch, mode);
    assert.equal(right.children.length, mode === "centered" ? 2 : 1);
    dispose();
    assert.equal(root.style.props.size, 0);
  });
}

test("首页中央动态增删导航时保持搜索布局和快捷栏", async t => {
  const previous = global.requestAnimationFrame;
  global.requestAnimationFrame = fn => fn();
  t.after(() => { global.requestAnimationFrame = previous; });
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { ctx, root, center, mutate, right, divider, dispose } = clientFixture(t);
  studio.onReady(ctx);
  right.getBoundingClientRect = () => ({ left: 200, width: 800, height: 48 });
  divider.getBoundingClientRect = () => ({ left: 900, width: 100, height: 32 });
  for (const className of ["vui_tabs", "navigation"]) {
    const nav = document.createElement("div");
    nav.className = className;
    nav.getBoundingClientRect = () => ({ right: 390, width: 190, height: 32 });
    nav.checkVisibility = () => !nav.hidden;
    center.append(nav);
    mutate(center);
    assert.equal(root.style.props.get("--bc-search-room"), "482px");
    assert.equal(root.dataset.bcSearch, "centered");
    assert.equal(right.children.at(-1), divider);
    nav.hidden = true;
    mutate(center, "hidden");
    assert.equal(root.style.props.get("--bc-search-room"), "688px");
    assert.equal(root.dataset.bcSearch, "centered");
    nav.hidden = false;
    mutate(center, "class");
    assert.equal(root.dataset.bcSearch, "centered");
    nav.remove();
    mutate(center);
    assert.equal(root.dataset.bcSearch, "centered");
  }
  dispose();
});

test("推荐流六种布局可切换，补齐尾卡，原版和停用均释放覆盖", async t => {
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { ctx, root, change, dispose } = clientFixture(t);
  studio.onReady(ctx);
  const css = document.head.children[0].textContent;
  assert.equal(root.dataset.bcHomeLayout, undefined);
  for (const [mode, width] of Object.entries({
    "cols-3": "33.3333%", "cols-4": "25%", "cols-5": "20%", "cols-6": "16.6667%",
    "list-2": "50%", "list-1": "100%",
  })) {
    change("home-layout", mode);
    assert.equal(root.dataset.bcHomeLayout, mode);
    assert.ok(css.includes(`[data-bc-home-layout="${mode}"] { --bc-item: ${width};`));
  }
  assert.match(css, /\.home_recommends \.app_home--video-item\.hide \{ display: block !important/);
  assert.match(css, /\.bili-video-card__skeleton\.hide \{ display: none !important/);
  assert.ok(css.includes("grid-template-columns: repeat(var(--bc-columns), minmax(0, 1fr))"));
  assert.match(css, /--bc-cover: 180px[\s\S]+--bc-cover: 240px[\s\S]+max-width: 820px/);
  change("home-layout", "default");
  assert.equal(root.dataset.bcHomeLayout, undefined);
  change("home-layout", "cols-6");
  dispose();
  assert.equal(root.dataset.bcHomeLayout, undefined);
  assert.equal(document.head.children.length, 0);
});

test("侧栏四入口按固定顺序跳转、高亮，支持单独换图、取消勾选及无路由时回退", async t => {
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { ctx, sidebar, settings, change, routes, dispose } = clientFixture(t);
  studio.onReady(ctx);
  const keys = ["watch-later", "favorite", "history", "download"];
  assert.deepEqual(sidebar.children.slice(0, -1).map(item => item.title), ["稍后再看", "我的收藏", "历史记录", "BiliCat"]);
  change("sidebar-quick-links", []);
  assert.deepEqual(sidebar.children.slice(0, -1).map(item => item.title), ["BiliCat"]);
  change("sidebar-quick-links", [...keys].reverse());
  assert.deepEqual(sidebar.children.slice(0, 5).map(item => item.title), ["稍后再看", "我的收藏", "历史记录", "离线缓存", "BiliCat"]);
  const icon = sidebar.children[0].children[0].innerHTML;
  assert.match(icon, /<path fill="currentColor" stroke="none"/);
  for (const [i, key] of keys.entries()) {
    const item = sidebar.children[i];
    item.onclick();
    assert.equal(routes[i], "/page/mine/" + key);
    studio.onPageLoaded(location.hash);
    assert.deepEqual(sidebar.children.filter(node => node.attrs["aria-current"] === "page"), [item]);
    change("custom-sidebar-icons", { [key]: svg });
    assert.equal(item.children[0].children[0].src, svg);
  }
  change("sidebar-shortcut", false);
  change("sidebar-quick-links", ["history"]);
  assert.equal(sidebar.children.length, 2);
  global.app = null;
  sidebar.children[0].onclick();
  assert.equal(location.hash, "#/page/mine/history");
  dispose();
  assert.deepEqual(sidebar.children, [settings]);
});

test("老板键卡片延迟挂载和重建时只有一个入口，点击清空筛选、切换分组并打开管理，停用移除", async t => {
  const shortcuts = await import("../plugins/bilicat-shortcuts/src/renderer.js");
  const { ctx, dispose } = clientFixture(t);
  const scope = new AbortController();
  const view = new PluginConfigView(ctx.config, scope.signal);
  view.createSettingsItem({ name: "其他", children: [] });
  view._catalogState.query = "不存在";
  const scroll = view._scrollToSection = t.mock.fn();
  const tab = { click: t.mock.fn() };
  const show = t.mock.fn();
  window.BiliComponents = { ...components.default, ContentDialog: class { show = show; hide() {} } };
  window.removeEventListener = () => {};
  window.__bilicatShortcuts = { items: [], normalizeBlocked: () => [] };
  let card, attach;
  const page = { querySelector: s => s === ".settings_content--item.hotkey-item" ? card : null };
  document.querySelector = s => s === ".app_settings" ? page : s === ".app_settings [data-bc-settings-tab]" ? tab : null;
  const disconnect = t.mock.fn();
  global.MutationObserver = class { constructor(fn) { attach = fn; } observe() {} disconnect = disconnect; };
  const previous = global.requestAnimationFrame;
  global.requestAnimationFrame = fn => fn();
  t.after(() => { global.requestAnimationFrame = previous; });
  shortcuts.onSettingsPageLoaded(view.forPlugin(scope.signal, "bilicat-shortcuts"), ctx);
  card = document.createElement("div");
  attach();
  const old = card;
  card = document.createElement("div");
  attach();
  attach();
  assert.equal(old.children.length, 0);
  assert.equal(card.children.length, 1);
  card.children[0].onclick({ stopPropagation() {} });
  assert.equal(view._catalogState.query, "");
  assert.equal(tab.click.mock.callCount(), 1);
  assert.equal(view.sections()[scroll.mock.calls[0].arguments[0]].owner, "bilicat-shortcuts");
  assert.equal(show.mock.callCount(), 1);
  scope.abort();
  dispose();
  attach();
  assert.equal(card.children.length, 0);
});

test("搜索猫跟随首页和布局，气泡超时、关闭装饰和停用均回收", async t => {
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { ctx, left, search, change, dispose } = clientFixture(t);
  change("bg-scope", "off");
  t.mock.method(Math, "random", () => .01);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  studio.onReady(ctx);
  const logo = left.children[1];
  logo.getBoundingClientRect = () => ({ right: 80, bottom: 40 });
  const click = () => logo.dispatchEvent(new Event("click"));
  assert.equal(search.children[0].className, "bc-search-kitten");
  change("header-search-style", "default");
  assert.equal(search.children.length, 1);
  change("header-search-style", "wide");
  assert.equal(search.children.length, 1);
  location.hash = "#/page/settings";
  studio.onPageLoaded(location.hash);
  assert.equal(search.children.length, 0);
  location.hash = "#/page/home";
  studio.onPageLoaded(location.hash);
  click();
  assert.equal(document.body.children[0].textContent, "喵~");
  t.mock.timers.tick(900);
  assert.equal(document.body.children.length, 0);
  click();
  change("cat-decorations", false);
  click();
  assert.equal(document.body.children.length, 0);
  assert.equal(search.children.length, 0);
  change("cat-decorations", true);
  window.matchMedia = () => ({ matches: true });
  click();
  assert.equal(document.body.children.length, 0);
  dispose();
  assert.equal(search.children.length, 0);
  assert.equal(document.head.children.length, 0);
});

test("壁纸按首页路由和全局范围挂载，切换预设与遮罩模糊后关闭恢复", async t => {
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { ctx, change, dispose } = clientFixture(t);
  studio.onReady(ctx);
  const initial = document.body.children[0];
  assert.equal(initial.attrs["data-pattern"], "starry-cat");
  assert.equal(initial.style.props.get("--bc-strength"), "0.24");
  assert.equal(initial.style.props.get("--bc-blur"), "4px");
  change("bg-scope", "off");
  const count = document.head.children.length;
  assert.equal(document.body.children.length, 0);
  change("bg-scope", "home");
  const art = new Set();
  for (const preset of ["starry-cat", "sakura-cat", "aurora-cat"]) {
    change("bg-preset", preset);
    assert.equal(document.body.children.length, 1);
    const layer = document.body.children[0];
    assert.equal(layer.attrs["data-pattern"], preset);
    art.add(layer.style.props.get("--bc-art"));
  }
  assert.equal(art.size, 3);
  for (const [blur, px, mask] of [["none", 0, 45], ["soft", 4, 60], ["glass", 12, 72], ["dream", 20, 85]]) {
    change("bg-blur", blur);
    change("bg-opacity", mask);
    const props = document.body.children[0].style.props;
    assert.equal(props.get("--bc-blur"), px + "px");
    assert.equal(Number(props.get("--bc-strength")), (100 - mask) / 100);
  }
  location.hash = "#/page/settings";
  studio.onPageLoaded(location.hash);
  assert.equal(document.body.children.length, 0);
  assert.equal(document.head.children.length, count);
  change("bg-scope", "settings");
  assert.equal(document.body.children.length, 1);
  location.hash = "#/page/mine";
  studio.onPageLoaded(location.hash);
  assert.equal(document.body.children.length, 0);
  change("bg-scope", "global");
  for (const route of ["home/recommends", "selected", "dynamic", "mine/history", "settings"]) {
    location.hash = "#/page/" + route;
    studio.onPageLoaded(location.hash);
    assert.equal(document.body.children.length, 1);
    assert.equal(document.body.children[0].attrs["data-pattern"], "aurora-cat");
  }
  change("bg-scope", "off");
  assert.equal(document.head.children.length, count);
  assert.equal(document.body.children.length, 0);
  change("bg-scope", "global");
  dispose();
  assert.equal(document.body.children.length, 0);
  assert.equal(document.head.children.length, 0);
});

test("关闭后迟到的自定义壁纸不会重新挂载，重新启用后加载本机图片", async t => {
  const studio = await import("../plugins/bilicat-icon-studio/src/renderer.js");
  const { ctx, change, dispose } = clientFixture(t);
  const pending = Promise.withResolvers();
  ctx.ipc = { invoke: () => pending.promise };
  studio.onReady(ctx);
  change("bg-preset", "custom");
  change("bg-image-path", "wallpaper.jpg");
  change("bg-scope", "home");
  change("bg-scope", "off");
  pending.resolve("YWJj");
  await pending.promise;
  assert.equal(document.body.children.length, 0);
  change("bg-scope", "home");
  await pending.promise;
  assert.match(document.body.children[0].style.props.get("--bc-art"), /base64,YWJj/);
  dispose();
});

test("高频分组优先，工具、第三方、框架和诊断依次排在后面", () => {
  const view = new PluginConfigView({}, new AbortController().signal);
  const ids = ["bl-home-item", "bl-live-item", "bilicat-danmaku-filter", "bl-video-item", "bilicat-series-progress", "bilicat-shortcuts",
    "bilicat-icon-studio", "bc-wallpaper", "bc-home-header", "bc-branding", "bl-sidebar-item",
    "bilicat-fun", "bl-general-item", "download-enhance", "third", "bililoader", "bililoader-about"];
  for (const id of ids.toReversed()) {
    const owner = id.startsWith("bl-") ? "bililoader-extension" : id.startsWith("bc-") ? "bilicat-icon-studio"
      : id.startsWith("bililoader") ? undefined : id;
    view.createSettingsItem({ id, children: [], order: id === "third" ? -100 : 0 }, view.signal, owner);
  }
  assert.deepEqual(view.sections().map(item => item.id), ids);
});

test("合并净化后按首页、视频、直播检索并独立保存，清空按钮仅删除本机已看记录", async t => {
  const { onSettingsPageLoaded } = await import("../plugins/bililoader-extension/src/renderer.js");
  const { ctx, change, dispose } = clientFixture(t);
  const id = "bililoader-extension";
  const view = new PluginConfigView({}, new AbortController().signal);
  for (const [key, value] of Object.entries(require("../plugins/bililoader-extension/defaults.json"))) change(key, value);
  ctx.config.set = t.mock.fn(change);
  const plugin = new AbortController();
  ctx.signal = plugin.signal;
  ctx.assets = { text: async () => "" };
  Vue.mergeProps = (...props) => Object.assign({}, ...props);
  app.__vue_app__.component = () => ({});
  window.__bililoader_visibility = { HOME_TABS: [], getSidebarPages: () => [], getSidebarButtons: () => [] };
  const store = new Map([["bilicat.watched.v1", "[]"], ["other", "keep"]]);
  window.localStorage = { removeItem: key => store.delete(key) };
  window.dispatchEvent = () => {};
  const old = Object.getOwnPropertyDescriptor(global, "localStorage");
  Object.defineProperty(global, "localStorage", { configurable: true, value: {
    getItem: () => JSON.stringify({ time: Date.now(), data: {} }),
  } });
  t.after(() => { if (old) Object.defineProperty(global, "localStorage", old); else delete global.localStorage; });
  t.mock.method(components.Toast, "show", () => {});
  onSettingsPageLoaded(view.forPlugin(plugin.signal, id), ctx);
  for (const [query, name] of [["商品蓝链", "视频"], ["充电专属", "首页"], ["直播推荐", "首页"],
    ["空降", "视频"], ["筛选合集", "视频"], ["全区礼物", "直播"], ["最小时长", "首页"]]) {
    view._catalogState.query = query;
    assert.deepEqual(view.filteredItems().map(item => item.name), [name]);
  }
  view._catalogState.query = "";
  const controls = name => view.filteredItems().find(item => item.name === name).children;
  const [, charge, live, row, short, duration] = controls("首页");
  const [copy, search, goods] = controls("视频");
  const [, broadcast] = controls("直播");
  const [checkbox, clear] = row._slots.default();
  const watched = checkbox.children[0].type.setup()().props;
  assert.equal(watched.modelValue, true);
  assert.equal(duration.value.value, 60);
  assert.deepEqual(duration._options.value.map(option => option.value), [30, 60, 120, 180, 300]);
  const toggles = [charge, live, goods, short, copy, search, broadcast].map(item => renderSetting(item).children[1].props);
  assert.deepEqual(toggles.map(item => item["aria-checked"]), [true, false, true, false, true, true, true]);
  for (const toggle of toggles) await toggle.onClick();
  assert.deepEqual(ctx.config.set.mock.calls.map(call => call.arguments),
    [["hide-charge", false], ["hide-live", true], ["hide-pinned-goods", false], ["filter-short", true],
      ["copy-timestamp", false], ["episode-search", false], ["hide-live-announcements", false]]);
  await watched["onUpdate:modelValue"](false);
  assert.equal(ctx.config.get("mark-watched"), false);
  clear.props.onClick();
  assert.deepEqual([...store], [["other", "keep"]]);
  plugin.abort();
  dispose();
});

test("图标弹窗在离页后不会迟到挂载，正常关闭后解除页面监听，插件名始终为纯文本", async t => {
  const { editPluginIcon } = await import("../packages/core/src/renderer/views/PluginIconDialog.js");
  const { getEventListeners } = require("node:events");
  const old = { window: global.window, app: global.app, render: Vue.render };
  t.after(() => { global.window = old.window; global.app = old.app; Vue.render = old.render; });
  global.app = { __vue_app__: { component: name => name, _context: {} } };
  global.window = { app };
  let dialog;
  Vue.render = node => { dialog = node; };
  const config = { get: () => ({}) };
  const plugin = { id: "demo", name: "<svg onload=alert(1)>" };
  const closing = new AbortController();
  const opening = editPluginIcon(plugin, config, closing.signal);
  closing.abort();
  await opening;
  assert.ok(!dialog);
  const scope = new AbortController();
  for (let i = 0; i < 3; i++) {
    await editPluginIcon(plugin, config, scope.signal);
    assert.equal(dialog.children.default().children[0].children, "自定义图标 · " + plugin.name);
    dialog.props["onUpdate:visible"](false);
    assert.equal(getEventListeners(scope.signal, "abort").length, 0);
  }
});
