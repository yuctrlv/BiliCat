const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  BiliLoader, electron, PluginMainLoader, readConfig, patchConfig, loadPluginsIfEnabled,
  fixture, clientFrame, mockMain, startPreloads,
} = require("./helpers.cjs");

test("配置写入跨 IPC 时剥离嵌套响应式代理，循环引用不触发写入", async () => {
  const { ConfigManager } = await import("../packages/core/src/renderer/utils/config.js");
  let saved = {};
  const manager = new ConfigManager({
    read: () => saved, onChange: () => () => {},
    patch: data => (saved = { ...saved, ...structuredClone(data) }),
  });
  await manager.load();
  const rule = new Proxy({ disabled: true, callback() {} }, {});
  await manager.set("rules", { first: rule });
  await manager.patch(new Proxy({ list: [rule] }, {}));
  rule.disabled = false;
  const cycle = {};
  cycle.self = cycle;
  await assert.rejects(manager.set("bad", cycle));
  assert.deepEqual(saved, { rules: { first: { disabled: true } }, list: [{ disabled: true }] });
});

test("全局配置缺失按默认值启动，损坏时暂停插件和调试并保留原文件", async () => {
  const file = BiliLoader.path.config;
  const { management } = clientFrame("index.html").runtime;
  assert.equal(readConfig().enabled, true);
  await assert.rejects(management.config.patch({ enableMcpServer: "false" }), /布尔值/);
  await assert.rejects(management.config.patch({ mcpDebugPort: 65535 }), /mcpDebugPort/);
  assert.equal(fs.existsSync(file), false);
  fixture(path.join(BiliLoader.path.plugins, "demo"), "demo", "1.0.0");
  for (const raw of ["{", '{"enableMcpServer":"false"}', '{"disabledPlugins":false}']) {
    fs.writeFileSync(file, raw);
    const startup = readConfig();
    loadPluginsIfEnabled(startup);
    assert.deepEqual(BiliLoader.pluginOrder, []);
    assert.equal(startup.enableMcpServer, false);
    await assert.rejects(management.config.read());
    await assert.rejects(management.config.patch({ enabled: true }));
    assert.equal(fs.readFileSync(file, "utf8"), raw);
  }
  fs.writeFileSync(file, '{"enableMcpServer":true,"disabledPlugins":["demo"]}');
  assert.equal(readConfig().enableMcpServer, true);
  loadPluginsIfEnabled();
  assert.deepEqual(BiliLoader.pluginOrder, []);
});

test("两个窗口的配置按字段合并，默认值不写回，读取失败保留原文件", async t => {
  const { ConfigManager } = await import("../packages/core/src/renderer/utils/config.js");
  const id = "config-test";
  const dir = path.join(BiliLoader.path.plugins, id);
  fixture(dir, id, "1.0.0", { defaults: "defaults.json" });
  fs.writeFileSync(path.join(dir, "defaults.json"), '{"timeout":900000}');
  loadPluginsIfEnabled();

  function open(page) {
    const { runtime } = clientFrame(page);
    const controller = new AbortController();
    const { config } = runtime.pluginBindings(id, controller.signal);
    const store = new ConfigManager(config);
    t.after(() => {
      store.dispose();
      controller.abort();
    });
    return store;
  }
  const first = open("index.html");
  const second = open("player.html");
  await Promise.all([first.load(), second.load()]);
  assert.equal(first.get("timeout"), 900000);
  const changes = [];
  second.onChange((key, value) => changes.push([key, value]));
  await Promise.all([first.set("a", true), second.set("b", true)]);
  await first.set("a", true);
  assert.deepEqual(changes.sort(), [["a", true], ["b", true]]);
  assert.equal(second.get("a"), true);
  assert.equal(first.get("b"), true);
  const file = path.join(BiliLoader.path.data, id, "config.json");
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), { a: true, b: true });
  fs.writeFileSync(file, "{");
  await assert.rejects(second.set("a", false), SyntaxError);
  assert.equal(second.get("a"), true);
  assert.equal(fs.readFileSync(file, "utf8"), "{");
});

test("网页主帧和子帧只接收允许在网页执行的脚本配置", t => {
  const received = [];
  function frame(name, url) {
    return { url, send: (_channel, id) => received.push([name, id]) };
  }
  const client = frame("client", "https://bilipc.bilibili.com/index.html");
  const web = frame("web", "https://live.bilibili.com/");
  client.framesInSubtree = [client, frame("child", web.url), frame("other", "https://example.com/")];
  t.mock.method(electron.webContents, "getAllWebContents", () =>
    [client, web].map(mainFrame => ({ mainFrame, send: mainFrame.send, isDestroyed: () => false })));
  for (const id of ["renderer", "main", "web", "failed"]) {
    const dir = path.join(BiliLoader.path.plugins, id);
    fixture(dir, id, "1.0.0", {
      frames: id === "main" ? "main" : "all",
      injects: id === "renderer" ? { renderer: "renderer.js" } : { pageScripts: ["renderer.js"] },
    });
  }
  loadPluginsIfEnabled();
  BiliLoader.pluginErrors.failed = "激活失败";
  for (const id of ["", "renderer", "main", "failed", "web"]) patchConfig(id, { changed: true });
  assert.deepEqual(received.sort(), [
    ["client", ""], ["client", "renderer"], ["client", "main"],
    ["client", "web"], ["child", "web"], ["web", "web"],
  ].sort());
});

test("Main 和 Preload 只通知变更字段，写入失败均拒绝且保留原文件", async t => {
  mockMain(t);
  const id = "config-bridge";
  const dir = path.join(BiliLoader.path.plugins, id);
  fixture(dir, id, "1.0.0", { injects: { main: "main.js", preload: "preload.js" } });
  fs.writeFileSync(path.join(dir, "main.js"), `
    exports.onActivate = ctx => {
      ctx.config.onChange((key, value) => recordPluginEvent("main", key, value));
      ctx.ipc.handle("changed", (key, value) => recordPluginEvent("preload", key, value));
      ctx.ipc.handle("save", changes => ctx.config.patch(changes));
    };
  `);
  fs.writeFileSync(path.join(dir, "preload.js"), `
    ctx.config.onChange((key, value) => ctx.ipc.invoke("changed", key, value));
    globalThis.save = () => ctx.config.set("a", 2);
    globalThis.saveRules = () => ctx.config.set("rules", [new Proxy({ disabled: true }, {})]);
  `);
  const events = [];
  global.recordPluginEvent = (...args) => events.push(args);
  loadPluginsIfEnabled();
  new PluginMainLoader().initialize();
  const { jobs, ipc, worlds } = await startPreloads(t);
  assert.equal(await jobs.get(id), null);
  const save = changes => ipc.invoke("BiliLoader.plugin." + id, "save", changes);
  await save({ a: 1, b: "ok" });
  await save({ a: 1, b: "ok" });
  for (const scope of ["preload", "main"]) {
    const received = events.filter(([source]) => source === scope);
    assert.deepEqual(received.sort(), [[scope, "a", 1], [scope, "b", "ok"]]);
  }

  const file = path.join(BiliLoader.path.data, id, "config.json");
  const before = fs.readFileSync(file, "utf8");
  const rename = fs.renameSync;
  const lock = t.mock.method(fs, "renameSync", (from, to) => {
    if (to === file) throw new Error("file busy");
    return rename(from, to);
  });
  events.length = 0;
  const preload = [...worlds.values()].find(world => world.save);
  await assert.rejects(save({ a: 2 }), /file busy/);
  await assert.rejects(preload.save(), /file busy/);
  assert.deepEqual(events, []);
  assert.equal(fs.readFileSync(file, "utf8"), before);
  lock.mock.restore();
  await preload.save();
  assert.equal(readConfig(id).a, 2);
  const invoke = ipc.invoke.bind(ipc);
  t.mock.method(ipc, "invoke", (channel, ...args) => invoke(channel, ...structuredClone(args)));
  await preload.saveRules();
  assert.deepEqual(readConfig(id).rules, [{ disabled: true }]);
});

test("损坏的插件配置在三种入口只读回退默认值，修好后仍可保存", async t => {
  mockMain(t);
  const id = "broken-profile";
  const dir = path.join(BiliLoader.path.plugins, id);
  fixture(dir, id, "1.0.0", { defaults: "defaults.json",
    injects: { main: "main.js", renderer: "renderer.js", preload: "preload.js" } });
  fs.writeFileSync(path.join(dir, "main.js"), 'exports.onActivate = ctx => ctx.ipc.handle("value", () => ctx.config.get("limit"));');
  fs.writeFileSync(path.join(dir, "preload.js"), 'globalThis.limit = ctx.config.get("limit");');
  fs.writeFileSync(path.join(dir, "defaults.json"), '{"limit":3}');
  loadPluginsIfEnabled();
  const data = BiliLoader.plugins[id].path.data;
  fs.mkdirSync(data, { recursive: true });
  const file = path.join(data, "config.json");
  fs.writeFileSync(file, "{");
  new PluginMainLoader().initialize();
  const { runtime, ipc, jobs, worlds } = await startPreloads(t);
  const config = runtime.plugins.find(plugin => plugin.id === id).config;
  assert.equal(await jobs.get(id), null);
  assert.equal(worlds.get(1000).limit, 3);
  assert.equal(await ipc.invoke("BiliLoader.plugin." + id, "value"), 3);
  assert.deepEqual(await config.read(), { limit: 3 });
  await assert.rejects(config.patch({ limit: 4 }), SyntaxError);
  assert.equal(fs.readFileSync(file, "utf8"), "{");
  fs.writeFileSync(file, '{"other":true}');
  await config.patch({ limit: 4 });
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), { other: true, limit: 4 });
});

test("已有目标文件拒绝替换时清理自己的临时文件，并保留并发写入所得的原文件", t => {
  const file = BiliLoader.path.config;
  patchConfig("", { enabled: false });
  const rename = fs.renameSync;
  t.mock.method(fs, "renameSync", (from, to) => {
    if (to !== file) return rename(from, to);
    throw Object.assign(new Error("目标已存在"), { code: "EEXIST" });
  });
  assert.throws(() => patchConfig("", { enabled: true }), /目标已存在/);
  assert.equal(readConfig().enabled, false);
  assert.deepEqual(fs.readdirSync(BiliLoader.path.profile), ["config.json"]);
});

test("配置快照按 JSON 格式统一落盘值和跨窗通知，拒绝无效根对象", async () => {
  const { management } = clientFrame("index.html").runtime;
  const seen = [];
  management.config.onChange(config => seen.push(config));
  const saved = await management.config.patch({ nested: { ignored: undefined, score: Infinity } });
  assert.deepEqual(saved.nested, { score: null });
  assert.deepEqual(seen[0], readConfig());
  assert.deepEqual(saved, readConfig());
  assert.throws(() => patchConfig("", { toJSON: () => [] }));
  assert.deepEqual(readConfig(), saved);
});

test("子帧正在关闭时仍向同窗其他帧同步已保存配置", t => {
  const id = "web-settings";
  fixture(path.join(BiliLoader.path.plugins, id), id, "1.0.0", { injects: { pageScripts: ["renderer.js"] } });
  loadPluginsIfEnabled();
  const received = [];
  const url = "https://live.bilibili.com/";
  const mainFrame = { url, framesInSubtree: [
    { get url() { throw new Error("frame destroyed"); } },
    { url, send: (_channel, plugin, data) => received.push([plugin, data]) },
  ] };
  t.mock.method(electron.webContents, "getAllWebContents", () => [{ mainFrame, isDestroyed: () => false, send() {} }]);
  patchConfig(id, { active: false });
  assert.deepEqual(received, [[id, { active: false }]]);
});
