export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const now = () => new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

async function state(db: D1Database) {
  const [tickets, meta] = await Promise.all([
    db.prepare("SELECT number, name, phone, service, counter, status, created FROM tickets ORDER BY number").all(),
    db.prepare("SELECT next_number FROM queue_meta WHERE id = 1").first<{ next_number: number }>(),
  ]);
  return { tickets: tickets.results, nextNumber: meta?.next_number ?? 1 };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      if (request.method === "GET" && url.pathname === "/api/state") {
        try { return json(await state(env.DB)); }
        catch (error) { return json({ error: "Không thể đọc dữ liệu hàng đợi", detail: String(error) }, 500); }
      }

      if (request.method === "POST" && url.pathname === "/api/tickets") {
        try {
          const body = await request.json() as { name?: string; phone?: string; service?: string; counter?: number };
          if (!body.name?.trim() || !body.service?.trim() || !Number.isInteger(body.counter) || Number(body.counter) < 1 || Number(body.counter) > 15) {
            return json({ error: "Thông tin lấy số chưa hợp lệ." }, 400);
          }
          const stamp = now();
          const results = await env.DB.batch([
            env.DB.prepare(`INSERT INTO tickets (number, name, phone, service, counter, status, created, updated)
              SELECT next_number, ?, ?, ?, ?, 'waiting', ?, ? FROM queue_meta WHERE id = 1 RETURNING number, name, phone, service, counter, status, created`)
              .bind(body.name.trim(), body.phone?.trim() ?? "", body.service.trim(), body.counter, stamp, stamp),
            env.DB.prepare("UPDATE queue_meta SET next_number = next_number + 1 WHERE id = 1"),
          ]);
          const ticket = results[0]?.results?.[0];
          if (!ticket) return json({ error: "Không cấp được số thứ tự." }, 500);
          return json({ ticket }, 201);
        } catch (error) { return json({ error: "Không thể cấp số", detail: String(error) }, 500); }
      }

      const callMatch = url.pathname.match(/^\/api\/counters\/(\d+)\/call$/);
      const finishMatch = url.pathname.match(/^\/api\/counters\/(\d+)\/finish$/);
      const skipMatch = url.pathname.match(/^\/api\/counters\/(\d+)\/skip$/);
      if (request.method === "POST" && (callMatch || finishMatch || skipMatch)) {
        const counter = Number((callMatch || finishMatch || skipMatch)![1]);
        if (counter < 1 || counter > 15) return json({ error: "Quầy không hợp lệ." }, 400);
        const stamp = now();
        try {
          let result;
          if (callMatch) {
            result = await env.DB.prepare(`UPDATE tickets SET status = 'calling', updated = ?
              WHERE number = (SELECT number FROM tickets WHERE counter = ? AND status = 'waiting' ORDER BY number LIMIT 1)
              AND status = 'waiting'
              AND NOT EXISTS (SELECT 1 FROM tickets WHERE counter = ? AND status = 'calling')
              RETURNING number, name, service, counter, status, created`).bind(stamp, counter, counter).all();
            if (!result.results.length) return json({ error: "Quầy đang phục vụ hoặc không có lượt chờ." }, 409);
          } else if (finishMatch) {
            result = await env.DB.prepare("UPDATE tickets SET status = 'done', updated = ? WHERE counter = ? AND status = 'calling' RETURNING number").bind(stamp, counter).all();
            if (!result.results.length) return json({ error: "Quầy hiện không có lượt đang phục vụ." }, 409);
          } else {
            result = await env.DB.prepare(`UPDATE tickets SET status = 'skipped', updated = ?
              WHERE number = (SELECT number FROM tickets WHERE counter = ? AND status = 'waiting' ORDER BY number LIMIT 1)
              AND status = 'waiting' RETURNING number`).bind(stamp, counter).all();
            if (!result.results.length) return json({ error: "Quầy hiện không có lượt chờ để bỏ qua." }, 409);
          }
          return json({ success: true, changed: result.results[0] });
        } catch (error) { return json({ error: "Không thể cập nhật lượt", detail: String(error) }, 500); }
      }
      return json({ error: "API không tồn tại." }, 404);
    }
    return env.ASSETS.fetch(request);
  },
};
