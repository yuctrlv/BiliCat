const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { root } = require("./helpers.cjs");
const { inject, uninstall, readArchive } = require("../scripts/inject.js");

const digest = data => createHash("sha256").update(data).digest("hex");

function client() {
  const dir = fs.mkdtempSync(path.join(root, "client-"));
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
  return { dir, resources, archive, checksum, original };
}

test("安装和重复卸载还原原包与校验值，不覆盖用户配置", () => {
  const { dir, archive, original, checksum } = client();
  const profile = path.join(dir, "profile");
  fs.mkdirSync(profile);
  const config = path.join(profile, "config.json");
  fs.writeFileSync(config, '{"enabled":false}');
  function run(...args) {
    execFileSync(process.execPath, [require.resolve("../scripts/install.js"), "--app", dir, ...args], {
      env: { ...process.env, BILILOADER_PROFILE: profile },
    });
  }
  run();
  assert.ok(readArchive(archive).injected);
  run("--uninstall");
  run("--uninstall");
  assert.deepEqual(fs.readFileSync(archive), original);
  assert.equal(fs.readFileSync(checksum, "utf8").trim(), digest(original));
  assert.ok(!fs.existsSync(archive + ".original"));
  assert.equal(fs.readFileSync(config, "utf8"), '{"enabled":false}');
});

test("同版本备份内容被替换时拒绝卸载并保留当前客户端", () => {
  const { resources, archive, original } = client();
  inject(resources);
  const patched = fs.readFileSync(archive);
  original[original.length - 1] ^= 1;
  fs.writeFileSync(archive + ".original", original);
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
  const { dir, archive, original } = client();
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
        BC_SCRIPT: path.resolve(__dirname, "../scripts/setup.ps1"), BC_CONFIRM: confirm, BC_START: start, BC_UNINSTALL: uninstall },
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
  const exe = path.resolve(__dirname, "../BiliCat安装器.exe");
  assert.ok(fs.statSync(exe).size < 100000);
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
