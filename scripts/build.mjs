import { build } from "esbuild";
import { cp, mkdir, rm, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const testHooks = process.env.AUTOFILL_TEST_HOOKS === "1";
const sampleCommerce =
  process.argv.includes("--sample") || process.env.APPLYLORE_SAMPLE_COMMERCE === "1";
const sampleCheckout = "https://checkout.example.com/applylore-pro";
const sampleSupportEmail = "support@example.com";
const checkoutUrl = sampleCommerce
  ? sampleCheckout
  : (process.env.APPLYLORE_CHECKOUT_URL ?? "").trim();
const supportEmail = sampleCommerce
  ? sampleSupportEmail
  : (process.env.APPLYLORE_SUPPORT_EMAIL ?? "").trim();
if (checkoutUrl && !checkoutUrl.startsWith("https://")) {
  throw new Error("APPLYLORE_CHECKOUT_URL must be an https:// URL when set.");
}
if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
  throw new Error("APPLYLORE_SUPPORT_EMAIL must be an email address when set.");
}
if (
  !sampleCommerce &&
  !testHooks &&
  (checkoutUrl === sampleCheckout ||
    supportEmail === sampleSupportEmail ||
    /(?:^|\/\/)(?:[^/]+\.)?example\.(?:com|test)(?:\/|$)/i.test(checkoutUrl) ||
    /@example\.(?:com|test)$/i.test(supportEmail))
) {
  throw new Error("Sample commerce values must not be used in a production build.");
}
const define = {
  __APPLYLORE_CHECKOUT_URL__: JSON.stringify(checkoutUrl),
  __APPLYLORE_SUPPORT_EMAIL__: JSON.stringify(supportEmail),
  __APPLYLORE_SAMPLE_COMMERCE__: JSON.stringify(sampleCommerce),
};
const testTabPlugin = {
  name: "autofill-test-tab",
  setup(build) {
    build.onResolve({ filter: /^\.\/tab-context$/ }, () => ({
      path: path.join(root, "src", "sidepanel", "tab-context.e2e.ts"),
    }));
  },
};

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

await build({
  absWorkingDir: root,
  entryPoints: {
    background: "src/background.ts",
    sidepanel: "src/sidepanel/main.ts",
  },
  bundle: true,
  format: "esm",
  target: "chrome114",
  outdir: dist,
  legalComments: "none",
  minifySyntax: !testHooks,
  define,
  plugins: testHooks ? [testTabPlugin] : [],
});

await build({
  absWorkingDir: root,
  entryPoints: { content: "src/content.ts" },
  bundle: true,
  format: "iife",
  target: "chrome114",
  outdir: dist,
  legalComments: "none",
  define,
});

await cp(path.join(root, "manifest.json"), path.join(dist, "manifest.json"));
await cp(path.join(root, "LICENSE"), path.join(dist, "LICENSE"));
await cp(
  path.join(root, "THIRD_PARTY_NOTICES.md"),
  path.join(dist, "THIRD_PARTY_NOTICES.md"),
);
await cp(
  path.join(root, "src/sidepanel/index.html"),
  path.join(dist, "sidepanel.html"),
);
await cp(
  path.join(root, "src/sidepanel/style.css"),
  path.join(dist, "sidepanel.css"),
);
await mkdir(path.join(dist, "icons"), { recursive: true });
for (const name of await readdir(path.join(root, "public/icons"))) {
  await cp(path.join(root, "public/icons", name), path.join(dist, "icons", name));
}

async function count(dir) {
  let files = 0;
  let bytes = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await count(full);
      files += nested.files;
      bytes += nested.bytes;
    } else {
      files += 1;
      bytes += (await stat(full)).size;
    }
  }
  return { files, bytes };
}

const summary = await count(dist);
console.log(
  `Built dist/: ${summary.files} files, ${(summary.bytes / 1024).toFixed(1)} KiB`,
);
if (sampleCommerce) {
  console.warn("Sample commerce build: checkout.example.com / support@example.com are test-only values.");
}
