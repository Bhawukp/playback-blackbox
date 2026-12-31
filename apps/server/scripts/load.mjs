/* Measures a running server. Use your own: node scripts/load.mjs https://… PUBLIC_KEY ADMIN_KEY
   It stores 25 reports of a normal size, reads each eight times, and deletes them again. */
import { randomBytes, randomUUID } from "node:crypto";

const [server = "http://localhost:8787", publicKey = "public-key-for-this-computer", adminKey = "admin-key-for-this-computer"] = process.argv.slice(2);
const base = `${server.replace(/\/+$/, "")}/v1/reports`;
const body = Buffer.concat([Buffer.from([0x1f, 0x8b]), randomBytes(25_000)]);

async function many(name, jobs, atOnce, expected) {
  const times = [];
  const results = [];
  let wrong = 0;
  const queue = [...jobs];
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (let job; (job = queue.shift()); ) {
        const start = performance.now();
        const response = await job();
        results.push(await (response.headers.get("content-type")?.includes("json") ? response.json() : response.arrayBuffer()));
        times.push(performance.now() - start);
        if (!expected.includes(response.status)) wrong++;
      }
    }),
  );
  times.sort((a, b) => a - b);
  const at = (part) => `${Math.round(times[Math.min(times.length - 1, Math.floor(times.length * part))])} ms`;
  console.log(`${name}: ${times.length} requests, ${atOnce} at once. Half within ${at(0.5)}, 95% within ${at(0.95)}, slowest ${at(1)}. ${wrong} failed.`);
  return results;
}

const saved = await many("Store", Array.from({ length: 25 }, () => () => fetch(base, { method: "POST", body, headers: { "X-Blackbox-Key": publicKey, "X-Blackbox-Id": randomUUID() } })), 5, [201]);
const shares = saved.map((s) => s.share).filter(Boolean);
await many("Read", Array.from({ length: 8 }, () => shares.map((share) => () => fetch(`${base}/${share}`))).flat(), 10, [200]);
await many("Delete", shares.map((share) => () => fetch(`${base}/${share}`, { method: "DELETE", headers: { Authorization: `Bearer ${adminKey}` } })), 5, [200]);
