const titles = ["小奶猫", "沙发干饭猫", "熬夜刷番大橘", "资深吸猫师", "哔哩猫守护神"];
const validEntry = (uid, title) => typeof uid === "string" && /^[1-9]\d{0,19}$/.test(uid) && titles.includes(title);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const reply = (status, data = {}) => Response.json(data, { status, headers: cors });

export default {
  async fetch(request, env, ctx) {
    const { pathname, origin } = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (pathname === "/register" && request.method === "POST") {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      if (!(await env.LIMIT.limit({ key: ip })).success) return reply(429);
      if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") return reply(415);
      if (Number(request.headers.get("content-length")) > 256) return reply(413);
      const reader = request.body?.getReader();
      if (!reader) return reply(400);
      let body = "", size = 0, item;
      const decoder = new TextDecoder("utf-8", { fatal: true });
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 256) {
            await reader.cancel().catch(() => {});
            return reply(413);
          }
          body += decoder.decode(value, { stream: true });
        }
        item = JSON.parse(body + decoder.decode());
      } catch {
        await reader.cancel().catch(() => {});
        return reply(400);
      }
      const { uid, title } = item || {};
      if (!validEntry(uid, title)) return reply(400);
      if (!(await env.LIMIT.limit({ key: "uid:" + uid })).success) return reply(429);
      await env.CATS.put(uid, title, { metadata: { title } });
      return reply(200);
    }
    if (pathname !== "/uids.json" || request.method !== "GET") return reply(404);
    const key = new Request(origin + pathname);
    const cached = await caches.default.match(key);
    if (cached) return cached;
    const data = Object.create(null);
    const cursors = new Set();
    let cursor;
    do {
      const page = await env.CATS.list({ cursor });
      for (const entry of page.keys) {
        const title = entry.metadata?.title;
        if (validEntry(entry.name, title)) data[entry.name] = title;
      }
      if (page.list_complete) break;
      cursor = page.cursor;
      if (!cursor || cursors.has(cursor)) return reply(503);
      cursors.add(cursor);
    } while (cursor);
    const result = Response.json(data, {
      headers: { ...cors, "Cache-Control": "public, max-age=300" },
    });
    ctx.waitUntil(caches.default.put(key, result.clone()));
    return result;
  },
};
