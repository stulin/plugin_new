import { build } from "esbuild";
import { cp, mkdir, rm, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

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
});

await build({
  absWorkingDir: root,
  entryPoints: { content: "src/content.ts" },
  bundle: true,
  format: "iife",
  target: "chrome114",
  outdir: dist,
  legalComments: "none",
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
