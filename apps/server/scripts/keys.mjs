/* Makes the two keys and gives them to your server. The admin key is shown once and saved nowhere. Run again to replace both. */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

const make = (kind) => `${kind}_${randomBytes(32).toString("base64url")}`;
const publicKey = make("public");
const adminKey = make("admin");
const secrets = JSON.stringify({ PUBLIC_KEY: publicKey, ADMIN_KEY_HASH: createHash("sha256").update(adminKey).digest("hex") });

const show = process.argv.includes("--show-only"); // for trying it out without a Cloudflare account
if (!show) {
  const { status } = spawnSync("npx wrangler secret bulk", { input: secrets, stdio: ["pipe", "inherit", "inherit"], shell: true });
  if (status !== 0) {
    console.error("\nThe keys were not saved. Did you run “npx wrangler deploy” first?");
    process.exit(1);
  }
}
console.log(`
Public key, for your website's code. It can only add reports:
  ${publicKey}

Admin key, for you. It opens the inbox. Keep it in a password manager, because it is never shown again:
  ${adminKey}
`);
if (show) console.log(`For .dev.vars:\n${Object.entries(JSON.parse(secrets)).map((pair) => pair.join("=")).join("\n")}`);
