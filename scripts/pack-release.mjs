#!/usr/bin/env node
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const VERSION_FILES = [
  "package.json",
  "packages/core/package.json",
  "plugins/bililoader-extension/manifest.json",
];
const SYNTAX_CHECK_DIRS = [
  "packages/core/src",
  "plugins",
  "scripts",
  "server",
];
const RELEASE_SCRIPTS = [
  "inject.js",
  "install.js",
  "install-linux.js",
  "install-mac.js",
  "setup.ps1",
  "update-client.ps1",
  "linux",
];
const IGNORED_COPY_NAMES = new Set([
  "node_modules",
  "package-lock.json",
  ".DS_Store",
  "Thumbs.db",
]);

function parseArgs(argv) {
  const options = {
    tag: null,
    outDir: path.join(ROOT, "dist"),
    checkOnly: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--tag") {
      options.tag = argv[++i];
      if (!options.tag) throw new Error("--tag 需要指定版本标签，例如 v0.1.0");
    } else if (arg === "--out") {
      const out = argv[++i];
      if (!out) throw new Error("--out 需要指定输出目录");
      options.outDir = path.resolve(ROOT, out);
    } else if (arg === "--check-only") {
      options.checkOnly = true;
    } else {
      throw new Error(`未知参数: ${arg}`);
    }
  }
  return options;
}

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), "utf8"));
}

function verifyVersions(expectedTag) {
  const versions = VERSION_FILES.map((file) => {
    const data = readJson(file);
    if (typeof data.version !== "string" || !SEMVER_RE.test(data.version)) {
      throw new Error(`${file} 中的版本号无效: ${data.version}`);
    }
    return { file, version: data.version };
  });

  const baseVersion = versions[0].version;
  for (const entry of versions.slice(1)) {
    if (entry.version !== baseVersion) {
      throw new Error(
        `版本号不一致: ${versions[0].file}=${baseVersion}，${entry.file}=${entry.version}`
      );
    }
  }

  const tag = expectedTag || `v${baseVersion}`;
  if (expectedTag && expectedTag !== `v${baseVersion}`) {
    throw new Error(`Tag (${expectedTag}) 与仓库版本 (v${baseVersion}) 不一致`);
  }

  return { version: baseVersion, tag };
}

function collectJsFiles(dir) {
  const files = [];
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_COPY_NAMES.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectJsFiles(fullPath));
    } else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) {
      files.push(fullPath);
    }
  }
  return files;
}

function runSyntaxChecks() {
  const files = SYNTAX_CHECK_DIRS.flatMap((rel) => collectJsFiles(path.join(ROOT, rel)));
  for (const file of files) {
    execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
  }
  console.log(`语法检查通过（共 ${files.length} 个脚本文件）`);
}

function copyFiltered(src, dest) {
  const stat = fs.lstatSync(src);
  if (stat.isSymbolicLink()) throw new Error("发布目录不允许符号链接或联接：" + src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      if (IGNORED_COPY_NAMES.has(entry.name) || entry.name.startsWith(".bilicat-")) continue;
      if (src === path.join(ROOT, "plugins") && ["theme-fix", "bilicat-clean-feed"].includes(entry.name)) continue;
      copyFiltered(path.join(src, entry.name), path.join(dest, entry.name));
    }
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  if (process.platform !== "win32") {
    fs.chmodSync(dest, stat.mode);
  }
}

function writeReleasePackageJson(destPath) {
  const pkg = readJson("package.json");
  delete pkg.devDependencies;
  const releasePkg = {
    ...pkg,
    scripts: {
      setup: pkg.scripts?.setup || "node scripts/install.js",
    },
  };
  fs.writeFileSync(destPath, JSON.stringify(releasePkg, null, 2) + "\n", "utf8");
}

// 单文件内嵌包与便携包共用运行文件和过滤规则。
export function stageRuntime(dir) {
  writeReleasePackageJson(path.join(dir, "package.json"));
  for (const item of ["packages/core/package.json", "packages/core/src", "plugins",
    "LICENSE", "THIRD_PARTY_NOTICES.md", ...RELEASE_SCRIPTS.map(name => "scripts/" + name)]) {
    copyFiltered(path.join(ROOT, item), path.join(dir, item));
  }
}

function createZipArchive(stageParent, folderName, zipPath) {
  if (process.platform === "win32") {
    // Windows tar 可能按系统代码页写入中文文件名。显式标记 ZIP 条目为 UTF-8。
    const powershell = path.join(
      process.env.SystemRoot || "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe"
    );
    execFileSync(powershell, [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      [
        "$ErrorActionPreference='Stop'",
        "Add-Type -AssemblyName System.IO.Compression.FileSystem",
        "Add-Type -AssemblyName System.IO.Compression",
        "$out=[System.IO.Compression.ZipFile]::Open($env:BL_ZIP_DEST, [System.IO.Compression.ZipArchiveMode]::Create, [Text.Encoding]::UTF8)",
        "try { foreach ($file in [IO.Directory]::EnumerateFiles($env:BL_ZIP_SRC, '*', [IO.SearchOption]::AllDirectories)) { " +
          "$name=$file.Substring([IO.Path]::GetDirectoryName($env:BL_ZIP_SRC).Length + 1).Replace([char]92,[char]47); " +
          "[void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($out, $file, $name) " +
          "} } finally { $out.Dispose() }",
        "$zip=[System.IO.Compression.ZipFile]::OpenRead($env:BL_ZIP_DEST)",
        "try { if (!$zip.GetEntry($env:BL_ZIP_ENTRY)) { throw 'Installer entry missing' } } finally { $zip.Dispose() }",
      ].join("; "),
    ], {
      env: { ...process.env, BL_ZIP_SRC: path.join(stageParent, folderName), BL_ZIP_DEST: zipPath, BL_ZIP_ENTRY: folderName + "/BiliCat安装器.exe" },
      stdio: "inherit",
      windowsHide: true,
    });
    return;
  }
  execFileSync("zip", ["-rq", zipPath, folderName], {
    cwd: stageParent,
    stdio: "inherit",
  });
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const { version, tag } = verifyVersions(options.tag);
  console.log(`版本校验通过: ${tag} (${version})`);
  const installer = "BiliCat安装器.exe";
  if (process.platform !== "win32") return pack(options, tag, path.join(ROOT, installer));
  // 校验和发布都从当前源码构建，不改动仓库中已跟踪的安装器。
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "bilicat-build-"));
  try {
    const binaryPath = path.join(temp, installer);
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
      "-File", path.join(ROOT, "scripts/build-installer.ps1"), "-OutputPath", binaryPath], { stdio: "inherit", windowsHide: true });
    pack(options, tag, binaryPath);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

function pack(options, tag, binaryPath) {
  const installer = path.basename(binaryPath);
  const binary = fs.readFileSync(binaryPath);
  const pe = binary.length >= 64 ? binary.readUInt32LE(60) : 0;
  if (pe < 64 || pe + 94 > binary.length || !binary.includes(Buffer.from("BiliCat.runtime.zip")) || binary.readUInt16LE() !== 0x5a4d ||
      binary.readUInt32LE(pe) !== 0x4550 || binary.readUInt16LE(pe + 92) !== 2 ||
      !binary.includes(Buffer.from("BiliCatInstaller"))) {
    throw new Error("请先运行 scripts/build-installer.ps1 生成有效的 Windows 图形安装器");
  }
  runSyntaxChecks();
  execFileSync(process.execPath, ["--test"], {
    cwd: path.join(ROOT, "tests"),
    env: { ...process.env, BILICAT_TEST_INSTALLER: binaryPath },
    stdio: "inherit",
  });

  if (options.checkOnly) return;

  const releaseName = `BiliLoader-${tag}`;
  fs.mkdirSync(options.outDir, { recursive: true });
  const stageRoot = fs.mkdtempSync(path.join(options.outDir, ".bilicat-"));
  const releaseDir = path.join(stageRoot, releaseName);
  const zipName = `${releaseName}.zip`;
  const zipPath = path.join(options.outDir, zipName);
  try {
    fs.mkdirSync(releaseDir);
    copyFiltered(binaryPath, path.join(releaseDir, installer));
    for (const file of ["README.md", "docs/assets", "setup.cmd", "uninstall.cmd", "setup.sh"]) {
      copyFiltered(path.join(ROOT, file), path.join(releaseDir, file));
    }
    if (process.platform !== "win32") {
      fs.chmodSync(path.join(releaseDir, "setup.sh"), 0o755);
    }

    stageRuntime(releaseDir);
    copyFiltered(path.join(ROOT, "server/cloudflare-worker"), path.join(releaseDir, "server/cloudflare-worker"));
    const stagedZip = path.join(stageRoot, zipName);
    createZipArchive(stageRoot, releaseName, stagedZip);
    const digest = publishArchive(stagedZip, options.outDir, path.join(releaseDir, installer));
    const sizeKb = (fs.statSync(zipPath).size / 1024).toFixed(1);
    console.log(`已生成发布包: ${path.relative(ROOT, zipPath)} (${sizeKb} KB)`);
    console.log(`SHA256: ${digest}`);
  } finally {
    fs.rmSync(stageRoot, { recursive: true, force: true });
  }
}

// 最后发布摘要。任一替换失败时按逆序还原已替换的文件。
export function publishArchive(stagedZip, outDir, installer) {
  const files = installer ? [stagedZip, installer] : [stagedZip];
  const hashes = files.map(sha256File);
  const sums = path.join(path.dirname(stagedZip), "SHA256SUMS.txt");
  fs.writeFileSync(sums, files.map((file, i) => hashes[i] + "  " + path.basename(file) + "\n").join(""), { flag: "wx" });
  const changes = [];
  try {
    for (const file of files) {
      const dest = path.join(outDir, path.basename(file));
      let previous;
      if (fs.existsSync(dest)) {
        if (!fs.lstatSync(dest).isFile()) throw new Error("发布包目标不是普通文件");
        previous = path.join(outDir, ".previous-" + crypto.randomUUID());
        fs.copyFileSync(dest, previous, fs.constants.COPYFILE_EXCL);
      }
      changes.push({ dest, previous, replaced: false });
      fs.renameSync(file, dest);
      changes.at(-1).replaced = true;
    }
    fs.renameSync(sums, path.join(outDir, "SHA256SUMS.txt"));
  } catch (error) {
    for (const { dest, previous, replaced } of changes.reverse()) {
      if (replaced && previous) fs.renameSync(previous, dest);
      else if (replaced) fs.unlinkSync(dest);
      else if (previous) fs.unlinkSync(previous);
    }
    throw error;
  }
  for (const { previous } of changes) if (previous) fs.unlinkSync(previous);
  return hashes[0];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`打包失败: ${error.message}`);
    process.exitCode = 1;
  }
}
