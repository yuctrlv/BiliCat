import { title } from "./companion.js";

const uid = value => (typeof value === "string" || Number.isSafeInteger(value))
  && /^[1-9]\d{0,19}$/.test(value) ? String(value) : "";

export function snapshotURL(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("请使用 HTTPS 快照地址");
  return url.href;
}

async function loadSnapshot(url, signal) {
  const response = await fetch(snapshotURL(url), {
    credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", signal,
  });
  if (!response.ok || !response.body) throw new Error("快照下载失败");
  // Content-Encoding: gzip 由浏览器自动解压，也支持直接托管的 .json.gz。
  let stream = response.body;
  if (/\.gz$/i.test(new URL(url).pathname) && !response.headers.get("content-encoding")) {
    stream = stream.pipeThrough(new DecompressionStream("gzip"));
  }
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "", size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 4 * 1024 * 1024) {
      await reader.cancel();
      throw new Error("快照解压后超过 4 MB");
    }
    text += decoder.decode(value, { stream: true });
  }
  const json = JSON.parse(text + decoder.decode());
  const source = json?.uids ?? json;
  if (!source || typeof source !== "object") throw new Error("快照格式无效");
  const entries = Array.isArray(source) ? source.map(id => [id, "猫友"]) : Object.entries(source);
  if (entries.length > 250000) throw new Error("快照过大");
  return entries.filter(([id, name]) => uid(id) && typeof name === "string" && /^[\p{L}\p{N} ·]{1,16}$/u.test(name));
}

function myUid() {
  const provides = window.app?.__vue_app__?._context?.provides;
  for (const key of Object.getOwnPropertySymbols(provides || {})) {
    const user = provides[key]?._s?.get?.("UserInfoStore")?.userInfo;
    if (user?.isLogin) return uid(user.mid);
  }
  return "";
}

const names = [
  "#user-name[data-user-profile-id] > a",
  ":is(.reply-item,.sub-reply-item,.comment-item,.app_video--comment,.comment-list) :is(.user-name,.sub-user-name,.user-name-link,.user > .name)",
].join(",");
function author(node) {
  const profile = node.closest("[data-user-profile-id],[data-usercard-mid],[data-mid],[data-uid]");
  const data = profile?.dataset;
  return uid(data?.userProfileId || data?.usercardMid || data?.mid || data?.uid ||
    node.href?.match(/^https?:\/\/space\.bilibili\.com\/(\d+)(?:[/?#]|$)/)?.[1]);
}

function badge(assets) {
  const el = document.createElement("span");
  el.title = "BiliCat 哔哩猫用户";
  el.setAttribute("aria-label", el.title);
  el.style.cssText = "display:inline-flex;align-items:center;gap:3px;flex:none;white-space:nowrap;vertical-align:middle;margin-inline:5px;padding:0 6px;font:11px/18px sans-serif;border-radius:10px;background:#ff669918;border:1px solid #ff669944;color:var(--brand_pink,#ff6699);color:color-mix(in srgb,var(--brand_pink,#ff6699) 75%,var(--text1,currentColor))";
  const avatar = document.createElement("img");
  avatar.alt = "";
  avatar.style.cssText = "flex:none;width:16px;height:16px;box-sizing:border-box;object-fit:cover;border-radius:50%;border:1px solid #b58bf688;margin-inline-start:-4px";
  avatar.addEventListener("error", () => avatar.remove(), { once: true });
  el.append(avatar, document.createElement("span"));
  avatar.src = assets.url("avatar.jpg");
  return el;
}

export function mountBadges({ config, assets, onDispose }, { recognition = false } = {}) {
  let dispose;
  function update() {
    dispose?.();
    dispose = null;
    const showSelf = config.get("self") === true;
    const showOthers = recognition && config.get("badges") === true;
    if (!showSelf && !showOthers) return;
    const abort = new AbortController();
    const known = new Map();
    const refresh = new Set();
    let self = myUid();
    if (showOthers) {
      for (const id of String(config.get("friends") || "").split(/[,，\s]+/)) if (uid(id)) known.set(id, "猫友");
    }
    const stop = window.BiliComponents.watchCommentRoots(root => {
      if (root.host && root.host.localName !== "bili-comment-user-info") return;
      const marks = new Map();
      function sync() {
        for (const [node, mark] of marks) {
          if (!root.contains(node) || !node.matches(names) || !hit(node)) {
            mark.remove();
            marks.delete(node);
          }
        }
        for (const node of root.querySelectorAll(names)) {
          const matched = hit(node);
          if (!matched) continue;
          const mark = marks.get(node) || badge(assets);
          marks.set(node, mark);
          const label = mark.lastElementChild;
          if (label.textContent !== matched) label.textContent = matched;
          const name = node.closest("#user-name") || node;
          const level = name.nextElementSibling === mark ? mark.nextElementSibling : name.nextElementSibling;
          const anchor = level?.matches("#user-level,.user-level,.level,.level-link,.user-level-icon,[class*=level-]") ? level : name;
          if (anchor.nextSibling !== mark) anchor.after(mark);
        }
      }
      function hit(node) {
        const id = author(node);
        return id && (id === self ? showSelf && title(config.get("clock")?.total) : known.get(id));
      }
      const observer = new MutationObserver(records => {
        if (root.host || records.some(record => record.type === "attributes"
            || (marks.size && record.removedNodes.length) || [...record.addedNodes].some(node =>
              node.nodeType === 1 && (node.matches(names + ",.level,.user-level,.level-link") || node.querySelector(names))))) sync();
      });
      observer.observe(root, { childList: true, subtree: true,
        attributeFilter: ["data-user-profile-id","data-usercard-mid","data-mid","data-uid","href"] });
      refresh.add(sync);
      sync();
      return () => {
        observer.disconnect();
        refresh.delete(sync);
        for (const mark of marks.values()) mark.remove();
      };
    });
    const timer = setInterval(() => {
      const next = myUid();
      if (next === self) return;
      self = next;
      for (const sync of refresh) sync();
    }, 1500);
    let rank = title(config.get("clock")?.total);
    const off = config.onChange(key => {
      if (key !== "clock" || rank === title(config.get("clock")?.total)) return;
      rank = title(config.get("clock")?.total);
      for (const sync of refresh) sync();
    });
    dispose = () => { abort.abort(); clearInterval(timer); off(); stop(); };
    if (!showOthers) return;
    const service = config.get("service");
    const url = config.get("snapshot") || (typeof service === "string" && service && service.replace(/\/$/, "") + "/uids.json");
    if (typeof url === "string" && url) loadSnapshot(url, abort.signal).then(list => {
      if (abort.signal.aborted) return;
      for (const [id, name] of list) known.set(String(id), name);
      for (const sync of refresh) sync();
    }).catch(() => {
      if (!abort.signal.aborted) window.BiliComponents.Toast.show({ content: "认亲快照读取失败，继续使用本机名单" });
    });
  }
  onDispose(() => dispose?.());
  onDispose(config.onChange(key => {
    if (key === "self" || (recognition && ["friends","snapshot","service","badges"].includes(key))) update();
  }));
  update();
}

export function mountRegistration({ config, onDispose }) {
  if (!location.pathname.endsWith("/index.html")) return;
  let request, previous, timer, retry = 0;
  async function sync() {
    const service = config.get("service");
    // 损坏的字符串 "false" 不能视作用户同意公开 UID。
    if (config.get("register") !== true || typeof service !== "string" || !service) {
      clearInterval(timer);
      request?.abort();
      timer = request = previous = undefined;
      return;
    }
    timer ??= setInterval(sync, 15000);
    const id = myUid();
    const body = JSON.stringify({ uid: id, title: title(config.get("clock")?.total) });
    const key = id && service + body;
    if (previous === key && Date.now() < retry) return;
    request?.abort();
    previous = key;
    if (!key) return;
    const controller = request = new AbortController();
    retry = Date.now() + 300000;
    const timeout = setTimeout(() => controller.abort(), 10000);
    controller.signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
    try {
      const endpoint = new URL(snapshotURL(service));
      if (endpoint.search || endpoint.hash) return;
      endpoint.pathname = endpoint.pathname.replace(/\/$/, "") + "/register";
      const response = await fetch(endpoint.href, {
        method: "POST", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
        headers: { "Content-Type": "application/json" }, body, signal: controller.signal,
      });
      if (response.ok && request === controller) retry = Date.now() + 86400000;
    } catch { /* 离线时稍后重试 */ }
    finally { clearTimeout(timeout); }
  }
  onDispose(config.onChange(key => { if (["register","service","clock"].includes(key)) sync(); }));
  onDispose(() => { clearInterval(timer); request?.abort(); });
  sync();
}
