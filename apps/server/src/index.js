/**
 * A guarded shelf: it stores a report and gives it back. It never looks inside one, because reading them is the job of the report page.
 *
 *   POST   /v1/reports          public key   store a report, returns { share }
 *   GET    /v1/reports/:share   anyone who has the link
 *   GET    /v1/reports          admin key    the list, newest first
 *   DELETE /v1/reports/:share   admin key
 *   POST   /v1/codes            admin key    a code that switches one viewer to automatic reports
 *   GET    /v1/codes/:code      public key   is this code still valid?
 */
const DAY = 86_400_000;
const MOST_BYTES = 1_000_000; // one report. A normal one has about 25,000
/* The free database holds 500 MB. With these two, 14 days of the worst case still fit. */
const REPORTS_A_DAY = 1000;
const BYTES_A_DAY = 20_000_000;
const PAGE = 100;
const CODE_MS = 2 * DAY;
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no I, L, O, 0 or 1: they look alike on a TV
const ID = /^[\w-]{8,64}$/;

const HEADERS = {
  // Any website may call this server. The keys decide what it may do, and no cookies are used.
  "Access-Control-Allow-Origin": "*",
  "X-Content-Type-Options": "nosniff",
};
const json = (data, status = 200) => Response.json(data, { status, headers: { ...HEADERS, "Cache-Control": "no-store" } });
const no = (status, error) => json({ error }, status);

export default {
  async fetch(request, env) {
    try {
      return await answer(request, env);
    } catch (error) {
      // Seen with "npx wrangler tail". The visitor gets no details.
      console.error(error);
      return no(503, "The server has a problem. Try again later.");
    }
  },

  async scheduled(event, env) {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM reports WHERE created_at < ?").bind(now - (Number(env.KEEP_DAYS) || 14) * DAY),
      env.DB.prepare("DELETE FROM codes WHERE expires_at < ?").bind(now),
    ]);
  },
};

async function answer(request, env) {
  const { pathname, searchParams } = new URL(request.url);
  const { method } = request;
  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...HEADERS, "Access-Control-Allow-Methods": "GET, POST, DELETE", "Access-Control-Allow-Headers": "Authorization, X-Blackbox-Key, X-Blackbox-Id", "Access-Control-Max-Age": "86400" },
    });
  }
  if (method === "GET" && pathname === "/health") return json({ ok: true, ready: Boolean(env.PUBLIC_KEY && env.ADMIN_KEY_HASH) });

  const [, version, kind, name, ...rest] = pathname.split("/");
  if (version !== "v1" || !["reports", "codes"].includes(kind) || rest.length) return no(404, "Not found");
  if (!env.PUBLIC_KEY || !env.ADMIN_KEY_HASH) return no(503, "This server has no keys yet. Run “npm run keys”.");

  if (kind === "reports" && name && method === "GET") return give(env, name);
  if (kind === "reports" && !name && method === "POST") return (await isPublic(request, env)) ? store(request, env) : no(401, "Wrong key");
  if (kind === "codes" && name && method === "GET") return (await isPublic(request, env)) ? checkCode(request, env, name) : no(401, "Wrong key");

  // Everything else is for the owner of this server.
  if (!(await isAdmin(request, env))) return no(401, "Wrong admin key");
  if (kind === "reports" && !name && method === "GET") return list(env, searchParams);
  if (kind === "reports" && name && method === "DELETE") {
    const { meta } = await env.DB.prepare("DELETE FROM reports WHERE share = ?").bind(name).run();
    return meta.changes ? json({ ok: true }) : no(404, "This report doesn’t exist any more");
  }
  if (kind === "codes" && !name && method === "POST") return makeCode(env);
  return no(405, "Not allowed");
}

/* ---- Who is asking? ---- */

const hash = async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
/** Takes equally long for a nearly right key as for a wrong one, so that nobody can guess it letter by letter. */
const same = (a, b) => a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b);

/** This key is in the code of a website, so everyone can read it. It can only add reports. */
async function isPublic(request, env) {
  return same(await hash(request.headers.get("X-Blackbox-Key") ?? ""), await hash(env.PUBLIC_KEY));
}

/** Only the hash of the admin key is stored here, so reading the settings doesn't give anyone the key. */
async function isAdmin(request, env) {
  const [, key] = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "") ?? [];
  return Boolean(key) && same(await hash(key), Uint8Array.from(env.ADMIN_KEY_HASH.match(/../g) ?? [], (pair) => parseInt(pair, 16)));
}

/** Cloudflare counts per address for a minute. We never store the address. */
async function tooFast(request, env) {
  if (!env.LIMITER) return false;
  return !(await env.LIMITER.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" })).success;
}

/* ---- Reports ---- */

/** Random text that nobody can guess: 128 bits. */
const secret = () => crypto.getRandomValues(new Uint8Array(16)).toBase64({ alphabet: "base64url", omitPadding: true });

/** Reads the report, and stops as soon as it is too big. The announced size can be missing or wrong. */
async function readBody(request) {
  if (Number(request.headers.get("Content-Length")) > MOST_BYTES) return null;
  const parts = [];
  let size = 0;
  for await (const part of request.body ?? []) {
    size += part.byteLength;
    if (size > MOST_BYTES) return null;
    parts.push(part);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    body.set(part, at);
    at += part.byteLength;
  }
  return body;
}

/** Compressed files start with 1f 8b, and uncompressed reports with {"v": . Anything else isn't ours. */
const looksLikeReport = (body) => (body[0] === 0x1f && body[1] === 0x8b) || new TextDecoder().decode(body.subarray(0, 5)) === '{"v":';

async function store(request, env) {
  const id = request.headers.get("X-Blackbox-Id") ?? "";
  if (!ID.test(id)) return no(400, "The report has no valid id");
  if (await tooFast(request, env)) return no(429, "Too many reports. Try again in a minute.");

  const body = await readBody(request);
  if (!body) return no(413, "This report is too big");
  if (!looksLikeReport(body)) return no(400, "This isn’t a Black Box report");

  const now = Date.now();
  const [today, before] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS reports, COALESCE(SUM(size), 0) AS bytes FROM reports WHERE created_at > ?").bind(now - DAY),
    env.DB.prepare("SELECT share FROM reports WHERE id = ?").bind(id),
  ]);
  // The browser didn't hear our answer last time, and sent it again.
  if (before.results.length) return json({ share: before.results[0].share });
  const { reports, bytes } = today.results[0];
  if (reports >= REPORTS_A_DAY || bytes + body.byteLength > BYTES_A_DAY) return no(429, "This server has received enough for today");

  const saved = await env.DB.prepare("INSERT INTO reports (share, id, created_at, size, body) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING share")
    .bind(secret(), id, now, body.byteLength, body.toBase64())
    .first();
  // Nothing returned: the same report arrived twice in the same moment.
  const { share } = saved ?? (await env.DB.prepare("SELECT share FROM reports WHERE id = ?").bind(id).first());
  return json({ share }, saved ? 201 : 200);
}

async function give(env, share) {
  const row = await env.DB.prepare("SELECT body FROM reports WHERE share = ?").bind(share).first();
  if (!row) return no(404, "This report doesn’t exist any more");
  return new Response(Uint8Array.fromBase64(row.body), {
    headers: {
      ...HEADERS,
      // A plain file, so that a browser never shows it as a page. The report page unpacks it, with its own size guard.
      "Content-Type": "application/octet-stream",
      "Content-Disposition": 'attachment; filename="report.blackbox"',
      "Cache-Control": "private, max-age=3600",
    },
  });
}

async function list(env, params) {
  const before = Number(params.get("before")) || Number.MAX_SAFE_INTEGER;
  const { results } = await env.DB.prepare("SELECT share, created_at AS at, size FROM reports WHERE created_at < ? ORDER BY created_at DESC LIMIT ?").bind(before, PAGE).all();
  return json({ reports: results, more: results.length === PAGE, keepDays: Number(env.KEEP_DAYS) || 14 });
}

/* ---- One-viewer mode ---- */

async function makeCode(env) {
  const expires = Date.now() + CODE_MS;
  // Short enough to type on a TV. All a stranger could do with a guessed code is send us their own reports.
  const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => LETTERS[n % LETTERS.length]).join("");
  await env.DB.prepare("INSERT INTO codes (code, expires_at) VALUES (?, ?)").bind(code, expires).run();
  return json({ code, expires }, 201);
}

async function checkCode(request, env, code) {
  if (await tooFast(request, env)) return no(429, "Too many tries. Try again in a minute.");
  const row = await env.DB.prepare("SELECT expires_at FROM codes WHERE code = ?").bind(code.toUpperCase()).first();
  const left = (row?.expires_at ?? 0) - Date.now();
  // We send the time that is left, not the end time: the clock on a TV is often wrong.
  return left > 0 ? json({ left }) : no(404, "This code has expired or doesn’t exist");
}
