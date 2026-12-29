const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const {
  BiliLoader, PluginMainLoader, loadPluginsIfEnabled, readConfig, patchConfig, mockMain, clientFrame, startPreloads, resolveFile,
} = require("./helpers.cjs");

const id = "bilicat-icon-studio";
const image = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAwX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCqADXH/9k=";

function wallpaper(t) {
  mockMain(t);
  fs.cpSync(path.resolve(__dirname, "../plugins", id), path.join(BiliLoader.path.plugins, id), { recursive: true });
  loadPluginsIfEnabled();
  const original = Module._load;
  const mock = t.mock.method(Module, "_load", function(name, ...args) {
    if (name === "electron") return { nativeImage: {
      createFromBuffer: bytes => ({ isEmpty: () => bytes.toString("base64") !== image }),
    } };
    return original.call(this, name, ...args);
  });
  new PluginMainLoader().initialize();
  mock.mock.restore();
  const { runtime } = clientFrame("index.html");
  const { ipc } = runtime.pluginBindings(id, new AbortController().signal);
  const folder = path.join(BiliLoader.path.data, id);
  return { invoke: ipc.invoke, folder, files: () => fs.readdirSync(folder).filter(file => file.endsWith(".jpg")) };
}

test("首页首屏使用独立开屏图，清壁纸不影响开屏，关闭后保留原生 Logo", async t => {
  const { invoke } = wallpaper(t);
  const startup = async pageName => [...(await startPreloads(t, { pageName })).styles].join("");
  const first = await startup("index.html");
  const url = first.match(/#bili-splash.*?url\("([^"]+)"\)/s)?.[1];
  assert.ok(url && fs.existsSync(resolveFile(url)));
  assert.match(first, /#bili-splash > svg.bili_logo\s*\{[^}]*display: none/);
  assert.doesNotMatch(await startup("player.html"), /bili-splash/);
  await invoke("saveWallpaper", image);
  await invoke("saveSplash", image);
  assert.notEqual(readConfig(id)["bg-image-path"], readConfig(id)["splash-image-path"]);
  await invoke("clearWallpaper");
  assert.ok((await startup("index.html")).includes(image));
  patchConfig(id, { "splash-mode": "native" });
  assert.doesNotMatch(await startup("index.html"), /bili-splash/);
  patchConfig(id, { "splash-mode": "custom", "splash-image-path": "../private.jpg" });
  assert.match(await startup("index.html"), /splash-default\.svg/);
});

test("上传自动开启首页，只保存文件名，连续换图保留全局范围，清除删除副本", async t => {
  const { invoke, folder, files } = wallpaper(t);
  patchConfig(id, { "bg-scope": "off" });
  await invoke("saveWallpaper", image);
  const saved = readConfig(id);
  assert.equal(saved["bg-scope"], "home");
  assert.equal(saved["bg-preset"], "custom");
  assert.deepEqual(files(), [saved["bg-image-path"]]);
  assert.equal(fs.readFileSync(path.join(folder, "config.json"), "utf8").includes(image), false);
  assert.equal(await invoke("readWallpaper"), image);
  patchConfig(id, { "bg-scope": "global" });
  await Promise.all([invoke("saveWallpaper", image), invoke("saveWallpaper", image)]);
  assert.equal(readConfig(id)["bg-scope"], "global");
  assert.notEqual(readConfig(id)["bg-image-path"], saved["bg-image-path"]);
  assert.deepEqual(files(), [readConfig(id)["bg-image-path"]]);
  await invoke("clearWallpaper");
  assert.equal(readConfig(id)["bg-scope"], "off");
  assert.equal(readConfig(id)["bg-image-path"], "");
  assert.deepEqual(files(), []);
});

test("替换配置失败时保留原壁纸并移除新文件", async t => {
  const { invoke, files } = wallpaper(t);
  await invoke("saveWallpaper", image);
  const before = files();
  t.mock.method(fs, "renameSync", () => { throw new Error("无法替换"); });
  await assert.rejects(invoke("saveWallpaper", image), /无法替换/);
  assert.deepEqual(files(), before);
  assert.equal(await invoke("readWallpaper"), image);
});

test("拒绝伪装、解码失败和过大图片，配置路径越界时不读取也不删除", async t => {
  const { invoke, folder } = wallpaper(t);
  const outside = path.join(folder, "../outside.jpg");
  patchConfig(id, { "bg-image-path": "../outside.jpg" });
  fs.writeFileSync(outside, "keep");
  assert.equal(await invoke("readWallpaper"), "");
  await invoke("clearWallpaper");
  assert.equal(fs.readFileSync(outside, "utf8"), "keep");
  const corrupt = Buffer.from(image, "base64");
  corrupt[corrupt.length - 4] ^= 1;
  await assert.rejects(invoke("saveWallpaper", corrupt.toString("base64")), /解码/);
  await assert.rejects(invoke("saveWallpaper", Buffer.from("<svg/>").toString("base64")));
  await assert.rejects(invoke("saveWallpaper", "A".repeat(7 * 1024 * 1024)));
  assert.equal(readConfig(id)["bg-image-path"], "");
});

test("本地上传拒绝扩展名伪装和超大源文件", async () => {
  const { uploadWallpaper } = await import("../plugins/bilicat-icon-studio/src/wallpaper.js");
  const file = new File(["<svg>"], "fake.png", { type: "image/png" });
  await assert.rejects(uploadWallpaper(file), /图片格式/);
  await assert.rejects(uploadWallpaper({ name: "large.jpg", type: "image/jpeg", size: 33 * 1024 * 1024 }), /32 MB/);
});

test("清除时遇到文件占用可再次清理，保留同目录其他图片", async t => {
  const { invoke, folder, files } = wallpaper(t);
  await invoke("saveWallpaper", image);
  fs.writeFileSync(path.join(folder, "other.jpg"), "keep");
  const busy = t.mock.method(fs.promises, "rm", async () => { throw new Error("占用"); }, { times: 1 });
  await assert.rejects(invoke("clearWallpaper"), /占用/);
  busy.mock.restore();
  await invoke("clearWallpaper");
  assert.deepEqual(files(), ["other.jpg"]);
});

test("高清壁纸按比例缩小，IPC 接收压缩结果并释放位图", async t => {
  const { uploadWallpaper } = await import("../plugins/bilicat-icon-studio/src/wallpaper.js");
  const original = { document: global.document, createImageBitmap: global.createImageBitmap };
  t.after(() => Object.assign(global, original));
  const bitmap = { width: 7680, height: 4320, close: t.mock.fn() };
  global.createImageBitmap = async () => bitmap;
  const drawImage = t.mock.fn();
  const canvas = { getContext: () => ({ drawImage, fillRect() {} }), toDataURL: () => "data:image/jpeg;base64," + image };
  global.document = { createElement: () => canvas };
  const invoke = t.mock.fn();
  const file = new File([Buffer.from(image, "base64")], "local.jpg", { type: "image/jpeg" });
  await uploadWallpaper(file, { signal: new AbortController().signal, ipc: { invoke } });
  assert.deepEqual(drawImage.mock.calls[0].arguments, [bitmap, 0, 0, 2560, 1440]);
  assert.deepEqual(invoke.mock.calls[0].arguments, ["saveWallpaper", image]);
  assert.equal(bitmap.close.mock.callCount(), 1);
});

test("字体 IPC 只读受管文件，切换系统字体和恢复默认保留用户原件", async t => {
  const { invoke, folder } = wallpaper(t);
  await invoke("setFont", "霞鹜文楷");
  assert.equal(readConfig(id)["font-name"], "霞鹜文楷");
  fs.writeFileSync(path.join(folder, "personal.ttf"), "keep");
  const bytes = Buffer.alloc(64);
  bytes.writeUInt32BE(0x10000);
  bytes.writeUInt16BE(1, 4);
  const data = bytes.toString("base64");
  await invoke("setFont", "", "ttf", data);
  const file = readConfig(id)["font-file"];
  assert.match(file, /^font-[\da-f-]+\.ttf$/);
  assert.equal(await invoke("readFont"), data);
  assert.equal(readConfig(id)["font-name"], "");
  await assert.rejects(invoke("setFont", "", "otf", data));
  await assert.rejects(invoke("setFont", '";}body{background:url(x)'));
  assert.equal(await invoke("readFont"), data);
  await invoke("setFont", "");
  assert.equal(fs.existsSync(path.join(folder, file)), false);
  patchConfig(id, { "font-file": "../personal.ttf" });
  assert.equal(await invoke("readFont"), "");
  await invoke("setFont", "");
  assert.equal(fs.readFileSync(path.join(folder, "personal.ttf"), "utf8"), "keep");
});

test("字体保存配置失败时回收新副本并保留原字体", async t => {
  const { invoke, folder } = wallpaper(t);
  await invoke("setFont", "MiSans");
  const bytes = Buffer.alloc(64);
  bytes.write("OTTO");
  bytes.writeUInt16BE(1, 4);
  t.mock.method(fs, "renameSync", () => { throw new Error("无法替换"); });
  await assert.rejects(invoke("setFont", "", "otf", bytes.toString("base64")), /无法替换/);
  assert.equal(readConfig(id)["font-name"], "MiSans");
  assert.deepEqual(fs.readdirSync(folder).filter(name => name.endsWith(".otf")), []);
});
