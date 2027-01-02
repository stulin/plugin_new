import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outfile = path.join(root, "services", "fulfillment", "dist", "worker.js");

await build({
  entryPoints: [path.join(root, "services", "fulfillment", "src", "worker.ts")],
  outfile,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: false,
  sourcemap: false,
  legalComments: "none",
  logLevel: "warning",
});

const bytes = fs.statSync(outfile).size;
if (bytes < 1_000) {
  throw new Error("Fulfillment worker bundle is unexpectedly small");
}
console.log(`Built fulfillment worker: ${(bytes / 1024).toFixed(1)} KiB (${outfile})`);
