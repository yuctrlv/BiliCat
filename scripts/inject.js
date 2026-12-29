const fs = require("fs");
const path = require("path");
const { createHash } = require("crypto");

const CORE_DIR = path.resolve(__dirname, "../packages/core");
const marker = "// BiliLoader Bootstrap Loader";

function bootstrap() {
  return Buffer.from([
    marker,
    `const BILILOADER_CORE = ${JSON.stringify(CORE_DIR.replace(/\\/g, "/"))};`,
    "try {",
    '    require(require("path").join(BILILOADER_CORE, "src", "entry.js"));',
    "} catch (e) {",
    '    console.error("[BiliLoader] 加载失败:", e.message);',
    '    require(require("path").join(process.resourcesPath, "app.asar", "_index.js"));',
    "}",
    "",
  ].join("\n"));
}

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

// 只替换摘要，保留原有 BOM、换行格式或无换行结尾。
function verifyChecksum(file, archive) {
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, "utf8");
  if (text.trim() !== sha256(archive)) throw new Error("客户端 app.asar 校验失败");
  return text;
}

function headerHash(archive) {
  return sha256(archive.subarray(16, 16 + archive.readUInt32LE(12)));
}

// ASAR 由两个 Chromium Pickle 头和文件数据组成。仅追加入口，保留所有原文件偏移和 unpacked 布局。
function encodeHeader(header) {
  const json = Buffer.from(JSON.stringify(header));
  const result = Buffer.alloc(16 + Math.ceil(json.length / 4) * 4);
  result.writeUInt32LE(4, 0);
  result.writeUInt32LE(result.length - 8, 4);
  result.writeUInt32LE(result.length - 12, 8);
  result.writeUInt32LE(json.length, 12);
  json.copy(result, 16);
  return result;
}

function readArchive(archive) {
  fs.accessSync(path.join(CORE_DIR, "src", "entry.js"), fs.constants.R_OK);
  const original = fs.readFileSync(archive);
  if (original.length < 16) throw new Error("客户端 app.asar 文件头无效");
  const offset = 8 + original.readUInt32LE(4);
  const size = original.readUInt32LE(12);
  if (original.readUInt32LE(0) !== 4 || offset > original.length ||
      original.readUInt32LE(8) !== offset - 12 || offset !== 16 + Math.ceil(size / 4) * 4) {
    throw new Error("客户端 app.asar 文件头无效");
  }
  const header = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(original.subarray(16, 16 + size)));
  if (!header?.files || typeof header.files !== "object" || Array.isArray(header.files)) {
    throw new Error("客户端 app.asar 文件表无效");
  }
  const { files } = header;
  const data = original.subarray(offset);

  function readEntry(name) {
    const entry = files[name];
    if (typeof entry?.offset !== "string" || !/^(0|[1-9]\d*)$/.test(entry.offset) ||
        entry.unpacked || entry.link || entry.files) {
      throw new Error("客户端 app.asar 中的 " + name + " 无效");
    }
    const start = Number(entry.offset);
    if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(entry.size)
      || entry.size <= 0 || start + entry.size > data.length) {
      throw new Error(`客户端 app.asar 中的 ${name} 无效`);
    }
    return data.subarray(start, start + entry.size);
  }

  const pkg = JSON.parse(readEntry("package.json").toString());
  if (pkg?.name !== "bilibili" || typeof pkg.version !== "string" || !pkg.version || (pkg.main && pkg.main !== "index.js")) {
    throw new Error("无法识别哔哩哔哩客户端入口");
  }
  if (!files.node_modules?.files?.ajv?.files?.["package.json"]) {
    throw new Error("客户端缺少校验插件清单所需的 ajv");
  }
  const index = readEntry("index.js");
  const injected = index.toString("utf8", 0, marker.length) === marker;
  if (injected !== !!files["_index.js"]) throw new Error("客户端入口与 BiliLoader 备份不匹配");
  if (injected) readEntry("_index.js");
  return { original, header, data, index, injected, version: pkg.version };
}

function inject(resources, expectedVersion) {
  const archive = path.join(resources, "app.asar");
  const checksum = path.join(resources, "app-asar.sha256");
  const client = readArchive(archive);
  const { original, header, index, injected, version } = client;
  const { files } = header;
  let data = client.data;
  if (expectedVersion && version !== expectedVersion) {
    throw new Error(`安装版本不符，预期 ${expectedVersion}，实际 ${version}`);
  }
  if (!files.node_modules?.files?.["electron-log"]?.files?.["package.json"]) {
    throw new Error("客户端缺少 BiliLoader 所需的 electron-log");
  }
  const checksumText = verifyChecksum(checksum, original);
  const loader = bootstrap();
  if (injected) {
    matchingBackup(archive, client);
    if (index.equals(loader)) return { version, headerHash: headerHash(original) };
    data = data.subarray(0, data.length - index.length);
  } else {
    files["_index.js"] = files["index.js"];
  }

  const hash = sha256(loader);
  files["index.js"] = {
    offset: String(data.length), size: loader.length,
    integrity: { algorithm: "SHA256", hash, blockSize: 4194304, blocks: [hash] },
  };
  const encoded = encodeHeader(header);
  const patched = Buffer.concat([encoded, data, loader]);
  replaceArchive(resources, original, patched, checksumText, injected ? "upgrade" : "install");
  return { version, headerHash: headerHash(encoded) };
}

function matchingBackup(archive, client) {
  const backup = archive + ".original";
  if (!fs.existsSync(backup)) throw new Error("未找到原版备份，请使用官方安装包恢复");
  if (!fs.lstatSync(backup).isFile()) throw new Error("原版备份路径无效");
  const saved = readArchive(backup);
  // 同版本也可能重新打包。验证文件表与数据区，不修改正在使用的入口。
  const files = { ...client.header.files };
  files["index.js"] = files["_index.js"];
  delete files["_index.js"];
  if (saved.injected || saved.version !== client.version ||
      JSON.stringify({ ...client.header, files }) !== JSON.stringify(saved.header) ||
      client.data.length !== saved.data.length + client.index.length ||
      client.index.byteOffset !== client.data.byteOffset + saved.data.length ||
      !client.data.subarray(0, saved.data.length).equals(saved.data)) {
    throw new Error("原版备份与当前客户端不匹配，已取消操作");
  }
  return saved;
}

function uninstall(resources) {
  const archive = path.join(resources, "app.asar");
  const checksum = path.join(resources, "app-asar.sha256");
  const client = readArchive(archive);
  if (!client.injected) return client.version;
  const saved = matchingBackup(archive, client);
  const checksumText = verifyChecksum(checksum, client.original);
  replaceArchive(resources, client.original, saved.original, checksumText, "uninstall");
  return saved.version;
}

// 先备齐新文件和回滚材料，再替换。首次安装遇到上个版本的备份时也要能撤回。
function replaceArchive(resources, original, next, checksumText, action) {
  const archive = path.join(resources, "app.asar");
  const backup = archive + ".original";
  const checksum = path.join(resources, "app-asar.sha256");
  const temp = fs.mkdtempSync(path.join(resources, "bilicat-"));
  const staged = path.join(temp, "app.asar");
  const saved = path.join(temp, "original");
  const prior = path.join(temp, "previous");
  const sum = path.join(temp, "sha256");
  let moved = false, installed = false, replaced = false, retain = false;
  try {
    fs.writeFileSync(staged, next);
    fs.writeFileSync(saved, original);
    if (checksumText) fs.writeFileSync(sum, checksumText.replace(checksumText.trim(), sha256(next)));
    if (action !== "upgrade" && fs.existsSync(backup)) {
      if (!fs.lstatSync(backup).isFile()) throw new Error("原版备份路径无效");
      fs.renameSync(backup, prior);
      moved = true;
    }
    if (action === "install") {
      fs.renameSync(saved, backup);
      installed = true;
    }
    fs.renameSync(staged, archive);
    replaced = true;
    if (checksumText) fs.renameSync(sum, checksum);
  } catch (error) {
    try {
      if (replaced) fs.renameSync(installed ? backup : saved, archive);
      else if (installed) fs.unlinkSync(backup);
      if (moved) fs.renameSync(prior, backup);
    } catch (rollback) {
      retain = true;
      throw new AggregateError([error, rollback], "回滚失败，已保留恢复文件：" + temp);
    }
    throw error;
  } finally {
    if (!retain) fs.rmSync(temp, { recursive: true, force: true });
  }
}

module.exports = { inject, uninstall, readArchive, CORE_DIR };

if (require.main === module) {
  console.log(inject(path.join(path.dirname(process.execPath), "resources"), process.argv[2]).version);
}
