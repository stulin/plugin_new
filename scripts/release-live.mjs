import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(
  fs.readFileSync(path.join(root, "config", "commerce.live.json"), "utf8"),
);

if (!config.checkoutUrl?.startsWith("https://")) {
  throw new Error("Live checkoutUrl must be an https:// URL");
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.supportEmail ?? "")) {
  throw new Error("Live supportEmail must be a valid email address");
}
if (/example\.(com|test)$/i.test(new URL(config.checkoutUrl).hostname)) {
  throw new Error("Sample checkout URL cannot be used for a live release");
}
if (/@example\.(com|test)$/i.test(config.supportEmail)) {
  throw new Error("Sample support email cannot be used for a live release");
}

const result = spawnSync(
  process.execPath,
  [path.join(root, "scripts", "package-release.mjs")],
  {
    env: {
      ...process.env,
      AUTOFILL_TEST_HOOKS: "0",
      APPLYLORE_SAMPLE_COMMERCE: "0",
      APPLYLORE_CHECKOUT_URL: config.checkoutUrl,
      APPLYLORE_SUPPORT_EMAIL: config.supportEmail,
    },
    stdio: "inherit",
  },
);
if (result.status !== 0) process.exit(result.status ?? 1);

const built = fs.readFileSync(path.join(root, "dist", "sidepanel.js"), "utf8");
if (
  !built.includes(JSON.stringify(config.checkoutUrl)) ||
  !built.includes(JSON.stringify(config.supportEmail))
) {
  throw new Error("Live commerce settings were not embedded in the side panel bundle");
}
console.log("Live commerce check passed: checkout URL and private support email are embedded.");
