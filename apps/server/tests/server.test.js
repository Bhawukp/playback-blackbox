// Runs the real Worker and a real database locally, in the same engine that Cloudflare uses.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test, { after, before, beforeEach } from "node:test";
import { gzipSync } from "node:zlib";
import { createTestHarness } from "wrangler";

const PUBLIC = "public-test";
const ADMIN = "admin-test";
const DAY = 86_400_000;
const configPath = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
const secrets = { PUBLIC_KEY: PUBLIC, ADMIN_KEY_HASH: createHash("sha256").update(ADMIN).digest("hex") };
const server = createTestHarness({ workers: [{ configPath, secrets }] });
const worker = () => server.getWorker();
const db = async () => (await worker().getEnv()).DB;

before(async () => {
  await server.listen();
  await worker().applyD1Migrations("DB");
});
beforeEach(async () => {
  await (await db()).batch([(await db()).prepare("DELETE FROM reports"), (await db()).prepare("DELETE FROM codes")]);
});
after(() => server.close());

const report = gzipSync('{"v":1}');
const admin = { Authorization: `Bearer ${ADMIN}` };
let visitor = 0;
/** Each call comes from a new address, unless a test says otherwise. */
const send = ({ id = randomUUID(), key = PUBLIC, body = report, ip = `10.0.${visitor >> 8}.${visitor++ & 255}` } = {}) =>
  server.fetch("/v1/reports", { method: "POST", body, headers: { "X-Blackbox-Key": key, "X-Blackbox-Id": id, "CF-Connecting-IP": ip } });
const list = async (query = "") => (await server.fetch(`/v1/reports${query}`, { headers: admin })).json();
/** Puts rows straight into the database, all in one go. */
const fill = async (rows) => {
  const data = JSON.stringify(rows.map(([at, size], i) => ({ i, at, size })));
  await (await db())
    .prepare("INSERT INTO reports SELECT 's' || (value ->> 'i'), 'i' || (value ->> 'i'), value ->> 'at', value ->> 'size', '' FROM json_each(?)")
    .bind(data)
    .run();
};

test("it says when it is running and ready", async () => {
  assert.deepEqual(await (await server.fetch("/health")).json(), { ok: true, ready: true });
});

test("a report comes back exactly as it was sent, by its link alone", async () => {
  const body = gzipSync(randomBytes(30_000));
  const saved = await send({ body });
  assert.equal(saved.status, 201);
  const { share } = await saved.json();
  assert.match(share, /^[\w-]{22}$/);
  const back = await server.fetch(`/v1/reports/${share}`);
  assert.deepEqual(Buffer.from(await back.arrayBuffer()), body);
  // It must never open as a page, or be unpacked before our size guard sees it.
  assert.equal(back.headers.get("content-type"), "application/octet-stream");
  assert.equal(back.headers.get("content-encoding"), null);
  assert.match(back.headers.get("content-disposition"), /attachment/);
});

test("a report without compression, from an old TV, is fine too", async () => {
  assert.equal((await send({ body: '{"v":1,"id":"x"}' })).status, 201);
});

test("sending twice stores it once, even in the same moment", async () => {
  const id = randomUUID();
  const answers = await Promise.all([send({ id }), send({ id }), send({ id })]);
  const shares = await Promise.all(answers.map(async (a) => (await a.json()).share));
  assert.equal(new Set(shares).size, 1);
  assert.equal((await list()).reports.length, 1);
});

test("the public key can only add", async () => {
  const { share } = await (await send()).json();
  const asPublic = { "X-Blackbox-Key": PUBLIC, Authorization: `Bearer ${PUBLIC}` };
  for (const [path, method] of [["/v1/reports", "GET"], [`/v1/reports/${share}`, "DELETE"], ["/v1/codes", "POST"]]) {
    assert.equal((await server.fetch(path, { method, headers: asPublic })).status, 401, `${method} ${path}`);
  }
});

test("wrong and missing keys are refused", async () => {
  for (const key of ["", "wrong", PUBLIC + "x", ADMIN]) assert.equal((await send({ key })).status, 401);
  for (const Authorization of ["", "Bearer ", "Bearer wrong", ADMIN, `Bearer ${secrets.ADMIN_KEY_HASH}`]) {
    assert.equal((await server.fetch("/v1/reports", { headers: { Authorization } })).status, 401);
  }
});

test("things that aren't reports are refused", async () => {
  assert.equal((await send({ body: "<html>" })).status, 400);
  assert.equal((await send({ body: "" })).status, 400);
  assert.equal((await send({ id: "x" })).status, 400);
  assert.equal((await send({ id: "'; DROP TABLE reports; --" })).status, 400);
  const big = Buffer.concat([report, randomBytes(1_000_001)]);
  assert.equal((await send({ body: big })).status, 413);
  // Without an announced size
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(big);
      controller.close();
    },
  });
  const sneaky = await server.fetch("/v1/reports", { method: "POST", body: stream, duplex: "half", headers: { "X-Blackbox-Key": PUBLIC, "X-Blackbox-Id": randomUUID() } });
  assert.equal(sneaky.status, 413);
  assert.equal((await list()).reports.length, 0);
});

test("one address can't send without end", async () => {
  const statuses = [];
  for (let i = 0; i < 40; i++) statuses.push((await send({ ip: "192.0.2.1" })).status);
  assert.ok(statuses.includes(429), "the limit was never reached");
  assert.equal(statuses[0], 201);
});

test("a day has a limit, in number and in size, and tomorrow is a new day", async () => {
  const now = Date.now();
  await fill(Array.from({ length: 1000 }, (_, i) => [now - i, 10]));
  assert.equal((await send()).status, 429);
  await (await db()).prepare("UPDATE reports SET created_at = created_at - ?").bind(DAY).run();
  assert.equal((await send()).status, 201);
  await (await db()).prepare("DELETE FROM reports").run();
  await fill([[now, 19_999_999]]);
  assert.equal((await send()).status, 429);
});

test("the list is newest first, in pages, and holds no contents", async () => {
  const now = Date.now();
  await fill(Array.from({ length: 130 }, (_, i) => [now - i * 1000, 10]));
  const first = await list();
  assert.equal(first.reports.length, 100);
  assert.equal(first.more, true);
  assert.deepEqual(first.reports[0], { share: "s0", at: now, size: 10 });
  const second = await list(`?before=${first.reports.at(-1).at}`);
  assert.deepEqual([second.reports.length, second.more, second.reports[0].share], [30, false, "s100"]);
});

test("deleting works once", async () => {
  const { share } = await (await send()).json();
  const remove = () => server.fetch(`/v1/reports/${share}`, { method: "DELETE", headers: admin });
  assert.equal((await remove()).status, 200);
  assert.equal((await remove()).status, 404);
  assert.equal((await server.fetch(`/v1/reports/${share}`)).status, 404);
});

test("the nightly job deletes after 14 days, not sooner", async () => {
  const now = Date.now();
  await fill([[now - 14 * DAY - 60_000, 1], [now - 14 * DAY + 60_000, 1], [now, 1]]);
  await worker().scheduled({ cron: "0 3 * * *" });
  assert.deepEqual((await list()).reports.map((r) => r.share), ["s2", "s1"]);
});

test("a code for one viewer works for 48 hours, in small letters too", async () => {
  const made = await server.fetch("/v1/codes", { method: "POST", headers: admin });
  assert.equal(made.status, 201);
  const { code, expires } = await made.json();
  assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.ok(Math.abs(expires - Date.now() - 2 * DAY) < 5000);
  const check = (name, key = PUBLIC) => server.fetch(`/v1/codes/${name}`, { headers: { "X-Blackbox-Key": key } });
  const { left } = await (await check(code.toLowerCase())).json();
  assert.ok(left > 2 * DAY - 5000 && left <= 2 * DAY);
  assert.equal((await check("NOPE22")).status, 404);
  assert.equal((await check(code, "wrong")).status, 401);
  await (await db()).prepare("UPDATE codes SET expires_at = ?").bind(Date.now() - 1).run();
  assert.equal((await check(code)).status, 404);
});

test("no address of a visitor is stored", async () => {
  await send({ ip: "203.0.113.77" });
  const everything = JSON.stringify((await (await db()).prepare("SELECT * FROM reports").all()).results);
  assert.ok(!everything.includes("203.0.113"));
});

test("browsers on any website may call it", async () => {
  const ask = await server.fetch("/v1/reports", { method: "OPTIONS", headers: { Origin: "https://shop.example", "Access-Control-Request-Method": "POST" } });
  assert.equal(ask.status, 204);
  assert.match(ask.headers.get("access-control-allow-headers"), /X-Blackbox-Key/);
  // Errors need the header as well, or the page can't read them.
  for (const path of ["/v1/reports", "/nope"]) assert.equal((await server.fetch(path)).headers.get("access-control-allow-origin"), "*");
});

test("storing and deleting stay far below the free daily limit", async () => {
  const DB = await db();
  const insert = await DB.prepare("INSERT INTO reports VALUES ('a', 'b', 1, 1, 'x')").run();
  const remove = await DB.prepare("DELETE FROM reports WHERE share = 'a'").run();
  console.log(`rows written: ${insert.meta.rows_written} to store, ${remove.meta.rows_written} to delete`);
  assert.ok(insert.meta.rows_written + remove.meta.rows_written <= 10);
});

test("anything else is a clear 404", async () => {
  for (const path of ["/", "/v1", "/v1/projects", "/v1/reports/a/b", "/v2/reports"]) assert.equal((await server.fetch(path)).status, 404, path);
});
