// Runs the real Worker locally, in the same engine that Cloudflare uses.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test, { after, before } from "node:test";
import { createTestHarness } from "wrangler";

const configPath = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
const server = createTestHarness({ workers: [{ configPath }] });
before(() => server.listen());
after(() => server.close());

test("it says when it is running", async () => {
  const response = await server.fetch("/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});

test("anything else is a clear 404", async () => {
  assert.equal((await server.fetch("/v1/recordings")).status, 404);
});
