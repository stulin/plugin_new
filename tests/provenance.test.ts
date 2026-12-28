import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function filesUnder(relative: string): string[] {
  const full = path.join(root, relative);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [full];
  return fs.readdirSync(full, { withFileTypes: true }).flatMap((entry) => {
    const child = path.join(relative, entry.name);
    return entry.isDirectory() ? filesUnder(child) : [path.join(root, child)];
  });
}

describe("originality and provenance guard", () => {
  const productFiles = [
    ...filesUnder("src"),
    ...filesUnder("scripts"),
    ...filesUnder("public"),
    path.join(root, "manifest.json"),
    path.join(root, "package.json"),
  ];
  const textFiles = productFiles.filter((file) =>
    /\.(?:ts|tsx|js|mjs|json|html|css|py|md)$/i.test(file),
  );
  const productText = textFiles.map((file) => fs.readFileSync(file, "utf8")).join("\n");

  it("does not contain identifiers from risky upstream sources", () => {
    const forbidden = [
      /pbanhockgagggenencehbnadejlgchfc/i,
      /\bSimplify\b/i,
      /remoteConfig\.json/i,
      /17nbist/i,
      /\bform-?pilot\b/i,
      /\bFormFilla\b/i,
      /\bOpenJobAutofill\b/i,
      /\bjob-autofill-extension\b/i,
    ];
    for (const pattern of forbidden) {
      expect(productText, `forbidden source token: ${pattern}`).not.toMatch(pattern);
    }
  });

  it("has no third-party runtime npm dependencies", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
    };
    expect(pkg.dependencies ?? {}).toEqual({});
  });

  it("keeps runtime imports local and original", () => {
    const sourceFiles = filesUnder("src").filter((file) => /\.(?:ts|tsx)$/.test(file));
    for (const file of sourceFiles) {
      const text = fs.readFileSync(file, "utf8");
      for (const match of text.matchAll(/\bfrom\s+["']([^"']+)["']/g)) {
        const specifier = match[1] ?? "";
        expect(specifier.startsWith("."), `${path.basename(file)} imports ${specifier}`).toBe(true);
      }
    }
  });

  it("ships only original local icons and no external assets", () => {
    const assets = filesUnder("public").map((file) => path.basename(file)).sort();
    expect(assets).toEqual(["icon128.png", "icon16.png", "icon32.png", "icon48.png"]);
  });

  it("keeps the manifest scoped and non-invasive", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "manifest.json"), "utf8"),
    ) as {
      permissions: string[];
      host_permissions?: string[];
      content_scripts: Array<{ matches: string[] }>;
    };
    expect(manifest.permissions).toEqual(["storage", "sidePanel"]);
    expect(manifest.host_permissions ?? []).toEqual([]);
    expect(JSON.stringify(manifest)).not.toContain("<all_urls>");
    const matches = manifest.content_scripts.flatMap((entry) => entry.matches).join(" ");
    expect(matches).toContain("myworkdayjobs.com");
    expect(matches).toContain("greenhouse.io");
    expect(matches).toContain("jobs.lever.co");
    expect(matches).toContain("jobs.ashbyhq.com");
  });
});
