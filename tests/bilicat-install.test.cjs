const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { root } = require("./helpers.cjs");
const { inject, uninstall, readArchive } = require("../scripts/inject.js");

const installer = process.env.BILICAT_TEST_INSTALLER || path.resolve(__dirname, "../BiliCat安装器.exe");
const digest = data => createHash("sha256").update(data).digest("hex");

function client() {
  const dir = fs.mkdtempSync(path.join(root, "模拟 客户端-"));
  const resources = path.join(dir, "resources");
  fs.mkdirSync(resources);
  const archive = path.join(resources, "app.asar");
  const checksum = path.join(resources, "app-asar.sha256");
  const pkg = Buffer.from(JSON.stringify({ name: "bilibili", version: "1.16.5" }));
  const entry = Buffer.from("console.log('original')");
  const dep = { files: { "package.json": {} } };
  const json = Buffer.from(JSON.stringify({ files: {
    "package.json": { offset: "0", size: pkg.length },
    "index.js": { offset: String(pkg.length), size: entry.length },
    node_modules: { files: { ajv: dep, "electron-log": dep } },
  } }));
  const header = Buffer.alloc(16 + Math.ceil(json.length / 4) * 4);
  [4, header.length - 8, header.length - 12, json.length].forEach((v, i) => header.writeUInt32LE(v, i * 4));
  json.copy(header, 16);
  const original = Buffer.concat([header, pkg, entry]);
  fs.writeFileSync(archive, original);
  fs.writeFileSync(checksum, digest(original));
  const bundle = path.join(dir, "bundle");
  for (const file of [
    "scripts/install.js", "scripts/inject.js", "scripts/setup.ps1",
    "packages/core/src/entry.js", "packages/core/src/init/paths.js", "packages/core/src/init/defaults.json",
  ]) {
    fs.mkdirSync(path.dirname(path.join(bundle, file)), { recursive: true });
    fs.copyFileSync(path.resolve(__dirname, "..", file), path.join(bundle, file));
  }
  return { dir, resources, archive, checksum, original, bundle };
}

test("安装和重复卸载还原原包与校验值，不覆盖用户配置", () => {
  const { dir, archive, original, checksum, bundle } = client();
  const profile = path.join(dir, "profile");
  fs.mkdirSync(profile);
  const config = path.join(profile, "config.json");
  fs.writeFileSync(config, '{"enabled":false}');
  function run(...args) {
    execFileSync(process.execPath, [path.join(bundle, "scripts/install.js"), "--app", dir, ...args], {
      env: { ...process.env, BILILOADER_PROFILE: profile },
    });
  }
  run();
  assert.ok(readArchive(archive).injected);
  run("--uninstall");
  run("--uninstall");
  assert.deepEqual(fs.readFileSync(archive), original);
  assert.equal(fs.readFileSync(checksum, "utf8"), digest(original));
  assert.ok(!fs.existsSync(archive + ".original"));
  assert.equal(fs.readFileSync(config, "utf8"), '{"enabled":false}');
});

test("升级后仍按原格式还原带 BOM 和 CRLF 的校验文件", () => {
  const { resources, checksum, original, archive } = client();
  const format = data => "\uFEFF" + digest(data) + "\r\n";
  fs.writeFileSync(checksum, format(original));
  inject(resources);
  inject(resources);
  assert.equal(fs.readFileSync(checksum, "utf8"), format(fs.readFileSync(archive)));
  uninstall(resources);
  assert.equal(fs.readFileSync(checksum, "utf8"), format(original));
});

test("同版本备份内容被替换时拒绝覆盖与卸载并保留当前客户端", () => {
  const { resources, archive, original } = client();
  inject(resources);
  const patched = fs.readFileSync(archive);
  original[original.length - 1] ^= 1;
  fs.writeFileSync(archive + ".original", original);
  assert.throws(() => inject(resources), /不匹配/);
  assert.throws(() => uninstall(resources), /不匹配/);
  assert.deepEqual(fs.readFileSync(archive), patched);
});

test("卸载时更新校验文件失败可回滚，重试仍能恢复", t => {
  const { resources, archive, checksum, original } = client();
  inject(resources);
  const patched = fs.readFileSync(archive);
  const rename = fs.renameSync;
  const fail = t.mock.method(fs, "renameSync", (from, to) => {
    if (to === checksum) throw new Error("校验文件被占用");
    rename(from, to);
  });
  assert.throws(() => uninstall(resources), /占用/);
  assert.deepEqual(fs.readFileSync(archive), patched);
  assert.equal(fs.readFileSync(checksum, "utf8").trim(), digest(patched));
  fail.mock.restore();
  uninstall(resources);
  assert.deepEqual(fs.readFileSync(archive), original);
});

// 用 Node 的副本代替 Electron，仅在测试目录运行向导。进程操作和交互均在子 PowerShell 中替换。
if (process.platform === "win32") test("Windows 向导可取消，仅关闭目标目录进程，成功后可启动或跳过", () => {
  const { dir, archive, original, bundle } = client();
  fs.copyFileSync(process.execPath, path.join(dir, "哔哩哔哩.exe"));
  const shell = path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
  const command = `
    # 临时目录可能使用 RUNNER~1 等短路径，模拟进程应像向导一样使用完整路径。
    $process = [PSCustomObject]@{ Path = (Get-Item -LiteralPath (Join-Path $env:BC_TEST_CLIENT '哔哩哔哩.exe')).FullName; HasExited = $false }
    $process | Add-Member ScriptMethod WaitForExit { return $this.HasExited }
    function Get-Process { $process; [PSCustomObject]@{ Path = 'other.exe'; HasExited = $false } }
    function Stop-Process {
      param($InputObject, [switch]$Force)
      if ($InputObject -ne $process) { throw 'wrong process' }
      $process.HasExited = $true
      Write-Host 'TEST_STOP'
    }
    function Start-Process {
      if ($env:ELECTRON_RUN_AS_NODE -or $env:ELECTRON_NO_ASAR) { throw 'unexpected environment' }
      Write-Host 'TEST_START'
    }
    $answers = [Collections.Queue]::new()
    $answers.Enqueue($env:BC_CONFIRM)
    $answers.Enqueue($env:BC_START)
    function Read-Host { $answers.Dequeue() }
    & $env:BC_SCRIPT -AppDir $env:BC_TEST_CLIENT -Uninstall:($env:BC_UNINSTALL -eq 'yes')
    exit $LASTEXITCODE
  `;
  const harness = path.join(dir, "simulate.ps1");
  fs.writeFileSync(harness, "\uFEFF" + command);
  function run(confirm, start, uninstall) {
    return execFileSync(shell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", harness], {
      windowsHide: true, encoding: "utf8",
      env: { ...process.env, BILILOADER_PROFILE: path.join(dir, "profile"), BC_TEST_CLIENT: dir + path.sep + "resources/..",
        BC_SCRIPT: path.join(bundle, "scripts/setup.ps1"), BC_CONFIRM: confirm, BC_START: start, BC_UNINSTALL: uninstall },
    });
  }
  assert.doesNotMatch(run("n", "n", "no"), /TEST_STOP|TEST_START/);
  assert.deepEqual(fs.readFileSync(archive), original);
  assert.match(run("y", "y", "no"), /TEST_STOP[\s\S]+TEST_START/);
  assert.ok(readArchive(archive).injected);
  assert.doesNotMatch(run("y", "n", "yes"), /TEST_START/);
  assert.deepEqual(fs.readFileSync(archive), original);
});

test("图形安装器含窗口图标，能识别模拟客户端安装与还原状态", { skip: process.platform !== "win32" }, () => {
  const exe = installer;
  const { resources, archive } = client();
  const inspect = () => execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Drawing",
    "if (![Drawing.Icon]::ExtractAssociatedIcon($env:BC_TEST_EXE)) { throw 'missing icon' }",
    "$type=[Reflection.Assembly]::LoadFile($env:BC_TEST_EXE).GetType('BiliCatInstaller')",
    "$type::Installed($env:BC_TEST_ARCHIVE)",
  ].join(";")], { windowsHide: true, env: { ...process.env, BC_TEST_EXE: exe, BC_TEST_ARCHIVE: archive }, encoding: "utf8" }).trim();
  assert.equal(inspect(), "False");
  inject(resources);
  assert.equal(inspect(), "True");
  uninstall(resources);
  assert.equal(inspect(), "False");
});

function isolatedInstaller(portable = false) {
  const fixture = client();
  const { dir, bundle } = fixture;
  const download = portable ? bundle : fs.mkdtempSync(path.join(root, "单文件 下载-"));
  const exe = path.join(download, "BiliCat安装器.exe");
  fs.copyFileSync(installer, exe);
  // 老版不识别静默参数，禁止在缺少资源的情况下执行。
  assert.ok(fs.readFileSync(exe).includes(Buffer.from("BiliCat.runtime.zip")));
  fs.copyFileSync(process.execPath, path.join(dir, "哔哩哔哩.exe"));
  const local = path.join(root, "本地 数据-" + path.basename(dir));
  const profile = path.join(local, "个人 配置");
  const runtime = path.join(local, "BiliCat", "runtime");
  fs.mkdirSync(profile, { recursive: true });
  const run = (...args) => execFileSync(exe, ["--silent", "--app", dir, ...args], {
    cwd: download, windowsHide: true, timeout: 30000, stdio: "pipe",
    env: { ...process.env, LOCALAPPDATA: local, BILILOADER_PROFILE: profile },
  });
  return { ...fixture, download, profile, runtime, run };
}

function assertCorePath(archive, home) {
  // 临时目录可能含 RUNNER~1 或目录联接，按实际指向核对入口。
  const entry = readArchive(archive).index.toString();
  const [, value] = entry.match(/^const BILILOADER_CORE = (.+);$/m) || [];
  assert.ok(value, "入口缺少 BILILOADER_CORE");
  const core = JSON.parse(value);
  assert.ok(path.isAbsolute(core));
  assert.equal(fs.realpathSync.native(core), fs.realpathSync.native(path.join(home, "packages/core")));
}

const windows = { skip: process.platform !== "win32" };
test("单个 EXE 安装到固定路径，升级清理废弃插件，卸载逐字节还原并保留用户数据", windows, async () => {
  const { stageRuntime } = await import("../scripts/pack-release.mjs");
  const { archive, checksum, original, resources, download, runtime, profile, run } = isolatedInstaller();
  const format = "\uFEFF" + digest(original) + "\r\n";
  fs.writeFileSync(checksum, format);
  fs.writeFileSync(path.join(profile, "config.json"), '{"enabled":false}');
  const expected = fs.mkdtempSync(path.join(root, "expected-"));
  stageRuntime(expected);
  const files = folder => fs.readdirSync(folder, { recursive: true }).filter(name =>
    fs.statSync(path.join(folder, name)).isFile() && name !== ".bilicat-client").sort();
  function verify() {
    assert.deepEqual(fs.readdirSync(download), ["BiliCat安装器.exe"]);
    assertCorePath(archive, runtime);
    assert.deepEqual(files(runtime), files(expected));
    for (const name of files(expected)) {
      assert.equal(digest(fs.readFileSync(path.join(runtime, name))), digest(fs.readFileSync(path.join(expected, name))), name);
    }
  }
  run();
  verify();
  fs.writeFileSync(path.join(runtime, "packages/core/src/entry.js"), "old");
  for (const id of ["theme-fix", "bilicat-clean-feed"]) {
    for (const home of [runtime, profile]) {
      const plugin = path.join(home, "plugins", id);
      fs.mkdirSync(plugin, { recursive: true });
      fs.writeFileSync(path.join(plugin, "manifest.json"), id);
    }
  }
  run();
  verify();
  run("--uninstall");
  assert.deepEqual(fs.readFileSync(archive), original);
  assert.deepEqual(fs.readFileSync(checksum), Buffer.from(format));
  assert.deepEqual(fs.readdirSync(resources).sort(), ["app-asar.sha256", "app.asar"]);
  assert.deepEqual(fs.readdirSync(path.dirname(runtime)), []);
  assert.equal(fs.readFileSync(path.join(profile, "config.json"), "utf8"), '{"enabled":false}');
  for (const id of ["theme-fix", "bilicat-clean-feed"]) {
    assert.equal(fs.readFileSync(path.join(profile, "plugins", id, "manifest.json"), "utf8"), id);
  }
});

test("单文件升级注入失败恢复旧运行目录，运行文件丢失仍可独立卸载", windows, () => {
  const { runtime, run, archive, original } = isolatedInstaller();
  run();
  const patched = fs.readFileSync(archive);
  const backup = archive + ".original";
  fs.writeFileSync(path.join(runtime, "old.txt"), "old");
  fs.renameSync(backup, backup + ".held");
  assert.throws(() => run(), { status: 1 });
  assert.equal(fs.readFileSync(path.join(runtime, "old.txt"), "utf8"), "old");
  assert.deepEqual(fs.readFileSync(archive), patched);
  fs.renameSync(backup + ".held", backup);
  fs.renameSync(runtime, runtime + ".held");
  run("--uninstall");
  assert.deepEqual(fs.readFileSync(archive), original);
  assert.ok(!fs.existsSync(runtime));
});

test("便携 EXE 直接使用相邻核心，卸载保留便携文件", windows, () => {
  const { run, archive, original, runtime, bundle } = isolatedInstaller(true);
  run();
  assertCorePath(archive, bundle);
  assert.ok(!fs.existsSync(runtime));
  run("--uninstall");
  assert.deepEqual(fs.readFileSync(archive), original);
  assert.ok(fs.existsSync(path.join(bundle, "packages/core/src/entry.js")));
});

test("覆盖升级移出旧内置插件，保留自定义文件、用户插件和迁移配置", () => {
  const { dir, archive, original, bundle } = client();
  const profile = path.join(dir, "profile");
  const id = "bilicat-clean-feed";
  const old = path.join(bundle, "plugins", id);
  const run = (...args) => execFileSync(process.execPath, [path.join(bundle, "scripts/install.js"), "--app", dir, ...args], {
    env: { ...process.env, BILILOADER_PROFILE: profile },
  });
  run();
  for (const folder of [old, path.join(profile, "plugins", id), path.join(profile, "data", id)]) {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "manifest.json"), JSON.stringify({ id, author: "BiliCat" }));
    fs.writeFileSync(path.join(folder, "config.json"), '{"hide-live":true}');
  }
  run();
  assert.equal(fs.existsSync(old), false);
  run();
  run("--uninstall");
  assert.deepEqual(fs.readFileSync(archive), original);
  const backups = fs.readdirSync(bundle).filter(name => name.endsWith(".bak"));
  assert.equal(backups.length, 1);
  for (const folder of [path.join(bundle, backups[0]), path.join(profile, "plugins", id), path.join(profile, "data", id)]) {
    assert.equal(fs.readFileSync(path.join(folder, "config.json"), "utf8"), '{"hide-live":true}');
  }
});

test("升级保留同名目录下的第三方插件", () => {
  const { dir, bundle } = client();
  const id = "bilicat-clean-feed";
  const folder = path.join(bundle, "plugins", id);
  fs.mkdirSync(folder, { recursive: true });
  const manifest = path.join(folder, "manifest.json");
  const text = JSON.stringify({ id, author: "third-party" });
  fs.writeFileSync(manifest, text);
  execFileSync(process.execPath, [path.join(bundle, "scripts/install.js"), "--app", dir], {
    env: { ...process.env, BILILOADER_PROFILE: path.join(dir, "profile") },
  });
  assert.equal(fs.readFileSync(manifest, "utf8"), text);
});

test("截断、内外头长度冲突和非十进制偏移均在写入前拒绝", () => {
  const { resources, archive, checksum, original } = client();
  const invalid = Buffer.from(original);
  invalid.writeUInt32LE(0, 8);
  const offset = Buffer.from(original.toString("latin1").replace('"offset":"0"', '"offset":" "'), "latin1");
  for (const data of [original.subarray(0, 12), invalid, offset]) {
    fs.writeFileSync(archive, data);
    fs.writeFileSync(checksum, digest(data));
    assert.throws(() => inject(resources), /无效/);
    assert.deepEqual(fs.readFileSync(archive), data);
    assert.equal(fs.existsSync(archive + ".original"), false);
  }
});

test("初装校验替换失败恢复先前备份和校验字节，换解压路径重装仍可还原", t => {
  const { resources, archive, checksum, original, bundle } = client();
  const backup = archive + ".original";
  fs.writeFileSync(backup, "旧版本备份");
  const rename = fs.renameSync;
  const busy = t.mock.method(fs, "renameSync", (from, to) => {
    if (to === checksum) throw Error("校验占用");
    rename(from, to);
  });
  assert.throws(() => inject(resources), /占用/);
  assert.deepEqual(fs.readFileSync(archive), original);
  assert.equal(fs.readFileSync(checksum, "utf8"), digest(original));
  assert.equal(fs.readFileSync(backup, "utf8"), "旧版本备份");
  busy.mock.restore();
  const alternate = require(path.join(bundle, "scripts/inject.js"));
  for (let i = 0; i < 3; i++) {
    inject(resources);
    alternate.inject(resources);
    alternate.inject(resources);
    assert.deepEqual(fs.readFileSync(backup), original);
    uninstall(resources);
    assert.deepEqual(fs.readFileSync(archive), original);
    assert.equal(fs.readFileSync(checksum, "utf8"), digest(original));
    assert.deepEqual(fs.readdirSync(resources).sort(), ["app-asar.sha256", "app.asar"]);
  }
});

test("旧主题补丁只移出有内置身份的副本，重复覆盖保留原文件", () => {
  const { dir, bundle } = client();
  const id = "theme-fix";
  const old = path.join(bundle, "plugins", id);
  fs.mkdirSync(old, { recursive: true });
  const run = () => execFileSync(process.execPath, [path.join(bundle, "scripts/install.js"), "--app", dir], {
    env: { ...process.env, BILILOADER_PROFILE: path.join(dir, "profile") },
  });
  const manifest = path.join(old, "manifest.json");
  fs.writeFileSync(manifest, JSON.stringify({ id, author: "third-party" }));
  run();
  assert.ok(fs.existsSync(manifest));
  const data = JSON.stringify({ id, author: "BiliCat" });
  fs.writeFileSync(manifest, data);
  run();
  run();
  assert.ok(!fs.existsSync(old));
  const backups = fs.readdirSync(bundle).filter(name => name.endsWith(".bak"));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(bundle, backups[0], "manifest.json"), "utf8"), data);
});

test("发布摘要无法替换时旧包与旧摘要保持一致，重试发布只更新对应文件", async t => {
  const { publishArchive } = await import("../scripts/pack-release.mjs");
  const out = fs.mkdtempSync(path.join(root, "release-"));
  const name = "BiliLoader-v1.0.0.zip";
  const archive = path.join(out, name);
  const exe = path.join(out, "BiliCat安装器.exe");
  fs.writeFileSync(exe, "old exe");
  const sums = path.join(out, "SHA256SUMS.txt");
  fs.writeFileSync(archive, "old");
  fs.writeFileSync(sums, "old digest");
  const stage = () => {
    const file = path.join(fs.mkdtempSync(path.join(out, "stage-")), name);
    fs.writeFileSync(file, "new");
    const binary = path.join(path.dirname(file), path.basename(exe));
    fs.writeFileSync(binary, "new exe");
    return [file, out, binary];
  };
  const rename = fs.renameSync;
  const lock = t.mock.method(fs, "renameSync", (from, to) => {
    if (to === sums) throw Error("只读");
    rename(from, to);
  });
  assert.throws(() => publishArchive(...stage()), /只读/);
  assert.equal(fs.readFileSync(exe, "utf8"), "old exe");
  assert.equal(fs.readFileSync(archive, "utf8"), "old");
  assert.equal(fs.readFileSync(sums, "utf8"), "old digest");
  lock.mock.restore();
  publishArchive(...stage());
  assert.equal(fs.readFileSync(archive, "utf8"), "new");
  assert.equal(fs.readFileSync(exe, "utf8"), "new exe");
  assert.equal(fs.readFileSync(sums, "utf8"), digest("new") + "  " + name + "\n" + digest("new exe") + "  " + path.basename(exe) + "\n");
  assert.ok(!fs.readdirSync(out).some(file => file.startsWith(".previous-")));
});

test("缺少原版备份时不误报覆盖成功，也不破坏可启动的现有入口", () => {
  const { resources, archive, checksum } = client();
  inject(resources);
  const patched = fs.readFileSync(archive);
  fs.unlinkSync(archive + ".original");
  for (const operation of [inject, uninstall]) {
    assert.throws(() => operation(resources), /备份/);
    assert.deepEqual(fs.readFileSync(archive), patched);
    assert.equal(fs.readFileSync(checksum, "utf8"), digest(patched));
    assert.equal(fs.existsSync(archive + ".original"), false);
  }
});
