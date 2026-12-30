export function videoKey(player) {
  try {
    const { bvid, aid, cid } = player?.getManifest?.() || {};
    const part = /^[1-9]\d{0,19}$/.test(cid) ? "-" + cid : "";
    if (typeof bvid === "string" && /^BV[a-zA-Z0-9]{1,20}$/.test(bvid)) return bvid + part;
    if ((typeof aid === "string" || Number.isSafeInteger(aid)) && /^[1-9]\d{0,19}$/.test(aid)) return "av" + aid + part;
  } catch { /* 播放器换源期间没有稳定的 ID */ }
  return "";
}

// 无分组、只有一个量词也可能二次回溯，例如 a+z 遇到一长串 a。
// 将这一分支拆成定长前缀、单字符连续段、定长后缀。只向前找各段，
// 同一连续段中的后续起点不可能比第一个起点走得更远。
function boundedTest(source, re) {
  if (!/[+*]/.test(source)) return text => re.test(text);
  // 输入已经过 RegExp 的 u 模式语法校验。字符类、转义和代理对须整体读取。
  const atoms = source.match(/\\(?:u[dD][89aAbB]..\\u[dD][c-fC-F]..|u....|x..|c.|.)|\[(?:\\.|[^\]\\])*\]|./gsu);
  const q = atoms.findIndex(a => a === "+" || a === "*");
  if (q < 0) return text => re.test(text);
  const left = atoms.lastIndexOf("|", q) + 1;
  const right = atoms.indexOf("|", q);
  const end = right < 0 ? atoms.length : right;
  if (q + 1 === end || atoms[left] === "^") return text => re.test(text);
  const branches = [];
  if (left) branches.push(atoms.slice(0, left - 1).join(""));
  if (right >= 0) branches.push(atoms.slice(right + 1).join(""));
  const alternate = branches.length && new RegExp(branches.join("|"), "iu");
  const prefix = atoms.slice(left, atoms[q] === "+" ? q : q - 1).join("");
  const before = new RegExp(prefix, "giu");
  const span = new RegExp(atoms[q - 1] + "*", "iyu");
  const after = new RegExp(atoms.slice(q + 1, end).join(""), "giu");
  return text => {
    if (alternate && alternate.test(text)) return true;
    before.lastIndex = after.lastIndex = 0;
    let tail = after.exec(text);
    if (!prefix) return !!tail;
    let covered = -1;
    while (tail) {
      const head = before.exec(text);
      if (!head) return false;
      const start = before.lastIndex;
      // 允许定长前缀自身重叠，且不在 UTF-16 代理对中间重新开始。
      before.lastIndex = head.index + (text.codePointAt(head.index) > 0xffff ? 2 : 1);
      if (start <= covered) continue;
      if (tail.index < start) {
        after.lastIndex = start;
        tail = after.exec(text);
        if (!tail) return false;
      }
      span.lastIndex = start;
      span.test(text);
      covered = span.lastIndex;
      if (tail.index <= covered) return true;
    }
    return false;
  };
}

// 快捷屏蔽保存的是完整原句，按弹幕检查上限存储，避免截断后误伤其他句子。
function validWord(word) {
  if (typeof word !== "string" || !word.trim()) return false;
  return word.startsWith("整句：") ? word.length <= 515 && !!word.slice(3).trim() : word.length <= 120;
}

function parseRule(word) {
  if (!validWord(word)) throw Error("普通规则限 1–120 字，整句屏蔽限 1–512 字");
  if (word.startsWith("整句：")) {
    return { sentence: word.slice(3) };
  }
  if (word.startsWith("/") && word.endsWith("/")) {
    const source = word.slice(1, -1);
    // 同步回调只允许简单正则，拒绝分组、回溯引用和多重重复。
    if (/[(){}]|\\[1-9k]/.test(source) || (source.match(/[+*?]/g) || []).length > 1)
      throw Error("正则不支持分组、引用、花括号或多个量词");
    const re = new RegExp(source, "iu");
    if (re.test("")) throw Error("正则不能匹配空串");
    return boundedTest(source, re);
  }
  return word.replace(/^\\(?=\/)/, "").toLowerCase();
}

export function compile(word) {
  const rule = parseRule(word);
  if (rule.sentence) return text => text.trim() === rule.sentence;
  return typeof rule === "string" ? text => text.toLowerCase().includes(rule) : text => rule(text.slice(0, 512));
}

export function words(list) {
  if (!Array.isArray(list) || list.length > 300) throw Error("请使用最多 300 条规则的 JSON 数组");
  const unique = [...new Set(list)];
  unique.forEach(parseRule);
  return unique;
}

export function normalize(text) {
  const compact = text.normalize("NFKC").toLowerCase().replace(/[\s\u200b-\u200d]/gu, "");
  // 只压缩由同一个符号构成的整句，保留 ?!、!? 等组合的区别。
  if (/^[\p{P}\p{S}]+$/u.test(compact)) return compact.replace(/^(.)(?:\1)+$/u, "$1");
  return compact.replace(/\p{P}/gu, "");
}

export function videoRules(config) {
  const data = config.get("videoWords");
  return data && typeof data === "object" && !Array.isArray(data) ? data : {};
}

export function ruleList(config, id) {
  const list = id ? videoRules(config)[id] : config.get("globalWords");
  return Array.isArray(list) ? list.slice(0, 300).filter(validWord) : [];
}

export function matcher(config, id) {
  const checks = [], literals = [], exact = new Set(), cache = new Map();
  const bait = config.get("bait"), repeater = config.get("repeater");
  // 旧版以 BV/av 号保存的规则仍适用于全部分 P。
  const scopes = id ? [...new Set([id.split("-")[0], id])] : [];
  for (const word of new Set([...ruleList(config), ...scopes.flatMap(key => ruleList(config, key))])) {
    try {
      const rule = parseRule(word);
      if (rule.sentence) exact.add(rule.sentence);
      else if (typeof rule === "string") literals.push(rule);
      else checks.push(rule);
    } catch { /* 单条损坏不影响其他规则 */ }
  }
  function blocked(text, key, sample) {
    if (bait) {
      const end = key.lastIndexOf("是");
      if (key.includes("复制此弹幕") || (end > 0 && /不(?:复制|发)/u.test(key.slice(0, end)))) return true;
    }
    if (repeater && /(.{1,24})\1\1/u.test(key)) return true;
    return explicit(text, sample);
  }
  function explicit(text, sample = text.slice(0, 512)) {
    if (exact.size && exact.has(text.trim())) return true;
    if (literals.length) {
      const lower = text.toLowerCase();
      for (const literal of literals) if (lower.includes(literal)) return true;
    }
    return checks.some(test => test(sample));
  }
  // 原生过滤和 DOM 补漏会遇到同一条弹幕，复用结果和归一化文本。
  function inspect(text) {
    const hit = text.length <= 512 && cache.get(text);
    if (hit) return hit;
    const sample = text.slice(0, 512);
    const key = normalize(sample);
    const result = { key, muted: !!sample && blocked(text, key, sample) };
    if (text.length > 512) return result;
    if (cache.size >= 256) cache.delete(cache.keys().next().value);
    cache.set(text, result);
    return result;
  }
  const match = text => inspect(text).muted;
  match.inspect = inspect;
  match.explicit = explicit;
  return match;
}

export function save(config, id, list) {
  const clean = words(list);
  if (!id) return config.set("globalWords", clean);
  const all = { ...videoRules(config) };
  if (clean.length) all[id] = clean;
  else delete all[id];
  return config.set("videoWords", all);
}
