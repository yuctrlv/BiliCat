const titles = ["小奶猫", "沙发干饭猫", "熬夜刷番大橘", "资深吸猫师", "哔哩猫守护神"];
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
      if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415);
      if (Number(request.headers.get("content-length")) > 256) return reply(413);
      const reader = request.body?.getReader();
      if (!reader) return reply(400);
      let body = "";
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        body += decoder.decode(value, { stream: true });
        if (body.length > 256) { await reader.cancel(); return reply(413); }
      }
      let item;
      try { item = JSON.parse(body + decoder.decode()); } catch { return reply(400); }
      const { uid, title } = item || {};
      if (typeof uid !== "string" || !/^[1-9]\d{0,19}$/.test(uid) || !titles.includes(title)) return reply(400);
      if (!(await env.LIMIT.limit({ key: "uid:" + uid })).success) return reply(429);
      await env.CATS.put(uid, title, { metadata: { title } });
      return reply(200);
    }
    if (pathname !== "/uids.json" || request.method !== "GET") return reply(404);
    const key = new Request(origin + pathname);
    const cached = await caches.default.match(key);
    if (cached) return cached;
    const data = {};
    let cursor;
    do {
      const page = await env.CATS.list({ cursor });
      for (const entry of page.keys) data[entry.name] = entry.metadata?.title;
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
    const result = Response.json(data, {
      headers: { ...cors, "Cache-Control": "public, max-age=300" },
    });
    ctx.waitUntil(caches.default.put(key, result.clone()));
    return result;
  },
};
