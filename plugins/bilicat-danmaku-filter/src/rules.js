export function videoKey(player) {
  try {
    const { bvid, aid } = player?.getManifest?.() || {};
    if (typeof bvid === "string" && /^BV[a-zA-Z0-9]{1,20}$/.test(bvid)) return bvid;
    if (/^[1-9]\d*$/.test(aid)) return "av" + aid;
  } catch { /* 播放器换源期间没有稳定的 ID */ }
  return "";
}

export function compile(word) {
  if (typeof word !== "string" || !word.trim() || word.length > 120) throw Error("每条规则限 1–120 字");
  if (word.startsWith("/") && word.endsWith("/")) {
    const source = word.slice(1, -1);
    // 同步回调只允许简单正则，拒绝分组、回溯引用和多重重复。
    if (/[(){}]|\\[1-9k]/.test(source) || (source.match(/[+*?]/g) || []).length > 1)
      throw Error("正则不支持分组、引用、花括号或多个量词");
    const re = new RegExp(source, "iu");
    if (re.test("")) throw Error("正则不能匹配空串");
    return text => re.test(text.slice(0, 512));
  }
  const literal = word.replace(/^\\(?=\/)/, "").toLowerCase();
  return text => text.toLowerCase().includes(literal);
}

export function words(list) {
  if (!Array.isArray(list) || list.length > 300) throw Error("请使用最多 300 条规则的 JSON 数组");
  const unique = [...new Set(list)];
  unique.forEach(compile);
  return unique;
}

export function normalize(text) {
  return text.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\u200b-\u200d]/gu, "");
}

export function matcher(config, id) {
  const checks = [];
  for (const list of [config.get("globalWords"), id && config.get("videoWords")?.[id]]) {
    if (Array.isArray(list)) for (const word of list.slice(0, 300)) {
      try { checks.push(compile(word)); } catch { /* 单条损坏不影响其他规则 */ }
    }
  }
  return text => {
    if (!text) return false;
    const key = normalize(text.slice(0, 512));
    return (config.get("bait") && /不(?:复制|发).*是|复制此弹幕/u.test(key))
      || (config.get("repeater") && /(.{1,24})\1\1/u.test(key))
      || checks.some(test => test(text));
  };
}

export function save(config, id, list) {
  const clean = words(list);
  if (!id) return config.set("globalWords", clean);
  const all = { ...config.get("videoWords") };
  if (clean.length) all[id] = clean;
  else delete all[id];
  return config.set("videoWords", all);
}
