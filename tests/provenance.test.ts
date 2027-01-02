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
    ...filesUnder("public"),
    path.join(root, "manifest.json"),
    path.join(root, "package.json"),
  ];
  const textFiles = productFiles.filter((file) =>
    /\.(?:ts|tsx|js|mjs|json|html|css|py|md)$/i.test(file),
  );
  const productText = textFiles.map((file) => fs.readFileSync(file, "utf8")).join("\n");
  const runtimeSource = filesUnder("src")
    .filter((file) => /\.(?:ts|tsx)$/.test(file))
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
  const sidepanelHtml = fs.readFileSync(
    path.join(root, "src", "sidepanel", "index.html"),
    "utf8",
  );
  const sidepanelCss = fs.readFileSync(
    path.join(root, "src", "sidepanel", "style.css"),
    "utf8",
  );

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
    expect(runtimeSource).not.toMatch(/\bimport\s*\(/);
    expect(runtimeSource).not.toMatch(/\brequire\s*\(/);
    expect(runtimeSource).not.toMatch(/\beval\s*\(/);
    expect(runtimeSource).not.toMatch(/\bnew\s+Function\s*\(/);
  });

  it("contains no runtime network or telemetry APIs", () => {
    for (const forbidden of [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bWebSocket\b/,
      /\bEventSource\b/,
      /\bsendBeacon\s*\(/,
      /\bnavigator\.connection\b/,
      /\banalytics\b/i,
      /\btelemetry\b/i,
    ]) {
      expect(runtimeSource, `unexpected network/telemetry token: ${forbidden}`).not.toMatch(
        forbidden,
      );
    }
  });

  it("ships only original local icons and no external assets", () => {
    const assets = filesUnder("public").map((file) => path.basename(file)).sort();
    expect(assets).toEqual(["icon128.png", "icon16.png", "icon32.png", "icon48.png"]);
    expect(sidepanelHtml).not.toMatch(
      /<(?:script|img|iframe|link)\b[^>]*(?:src|href)=["']https?:/i,
    );
    expect(sidepanelCss).not.toMatch(/@import|url\s*\(/i);
  });

  it("keeps the manifest scoped and non-invasive", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "manifest.json"), "utf8"),
    ) as Record<string, unknown> & {
      permissions: string[];
      host_permissions?: string[];
      optional_permissions?: unknown;
      web_accessible_resources?: unknown;
      content_scripts: Array<{
        matches: string[];
        js: string[];
        run_at?: string;
        all_frames?: boolean;
        match_about_blank?: boolean;
        match_origin_as_fallback?: boolean;
      }>;
    };
    expect(Object.keys(manifest).sort()).toEqual([
      "action",
      "background",
      "content_scripts",
      "description",
      "icons",
      "manifest_version",
      "minimum_chrome_version",
      "name",
      "permissions",
      "side_panel",
      "version",
    ]);
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.minimum_chrome_version).toBe("114");
    expect(String(manifest.name)).toMatch(/^ApplyLore/);
    expect(manifest.permissions).toEqual(["storage", "sidePanel"]);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.optional_permissions).toBeUndefined();
    expect(manifest.web_accessible_resources).toBeUndefined();
    expect(JSON.stringify(manifest)).not.toContain("<all_urls>");
    expect(manifest.content_scripts).toHaveLength(1);
    const script = manifest.content_scripts[0];
    expect(Object.keys(script ?? {}).sort()).toEqual(["js", "matches", "run_at"]);
    expect(script?.js).toEqual(["content.js"]);
    expect(script?.run_at).toBe("document_idle");
    expect(script?.all_frames).toBeUndefined();
    expect(script?.match_about_blank).toBeUndefined();
    expect(script?.match_origin_as_fallback).toBeUndefined();
    expect(script?.matches).toEqual([
      "https://*.myworkdayjobs.com/*",
      "https://*.myworkdaysite.com/*",
      "https://boards.greenhouse.io/*",
      "https://job-boards.greenhouse.io/*",
      "https://jobs.lever.co/*",
      "https://jobs.ashbyhq.com/*",
    ]);
    expect(manifest.action).toEqual({
      default_title: "Open ApplyLore",
      default_icon: {
        "16": "icons/icon16.png",
        "32": "icons/icon32.png",
      },
    });
    expect(manifest.background).toEqual({
      service_worker: "background.js",
      type: "module",
    });
    expect(manifest.side_panel).toEqual({ default_path: "sidepanel.html" });
  });

  it("pins the release ZIP timestamp to the package version", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {
      version: string;
    };
    const release = JSON.parse(
      fs.readFileSync(path.join(root, "config", "release.json"), "utf8"),
    ) as { version?: unknown; sourceDateEpoch?: unknown };
    expect(release.version).toBe(pkg.version);
    expect(Number.isSafeInteger(release.sourceDateEpoch)).toBe(true);
    expect(Number(release.sourceDateEpoch)).toBeGreaterThan(0);
  });
});
