import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

function filesUnder(relative) {
  const full = path.join(root, relative);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [relative.replaceAll("\\", "/")];
  return fs
    .readdirSync(full, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? filesUnder(path.join(relative, entry.name))
        : [path.join(relative, entry.name).replaceAll("\\", "/")],
    );
}

const expected = [
  "dist/LICENSE",
  "dist/THIRD_PARTY_NOTICES.md",
  "dist/background.js",
  "dist/content.js",
  "dist/icons/icon128.png",
  "dist/icons/icon16.png",
  "dist/icons/icon32.png",
  "dist/icons/icon48.png",
  "dist/manifest.json",
  "dist/sidepanel.css",
  "dist/sidepanel.html",
  "dist/sidepanel.js",
];
const actual = filesUnder("dist").sort();
if (JSON.stringify(actual) !== JSON.stringify(expected)) {
  throw new Error(
    `Unexpected dist file set.\nExpected: ${expected.join(", ")}\nActual: ${actual.join(", ")}`,
  );
}

const manifest = JSON.parse(fs.readFileSync(path.join(dist, "manifest.json"), "utf8"));
if (manifest.version !== pkg.version) {
  throw new Error(`Manifest version ${manifest.version} does not match package ${pkg.version}`);
}
if (manifest.manifest_version !== 3 || !String(manifest.name).startsWith("ApplyLore")) {
  throw new Error("Unexpected manifest identity or MV3 version");
}
if (JSON.stringify(manifest.permissions) !== JSON.stringify(["storage", "sidePanel"])) {
  throw new Error("Release permissions changed from the approved minimum");
}
if (manifest.host_permissions !== undefined) {
  throw new Error("Release must not request fixed host permissions");
}
if (manifest.content_scripts?.length !== 1 || manifest.content_scripts[0]?.all_frames) {
  throw new Error("Content-script scope changed");
}

const html = fs.readFileSync(path.join(dist, "sidepanel.html"), "utf8");
const css = fs.readFileSync(path.join(dist, "sidepanel.css"), "utf8");
const js = [
  fs.readFileSync(path.join(dist, "sidepanel.js"), "utf8"),
  fs.readFileSync(path.join(dist, "content.js"), "utf8"),
  fs.readFileSync(path.join(dist, "background.js"), "utf8"),
].join("\n");

if (/<(?:script|img|iframe|link)\b[^>]*(?:src|href)=["']https?:/i.test(html)) {
  throw new Error("External script or asset reference found in sidepanel.html");
}
if (/@import|url\s*\(/i.test(css)) {
  throw new Error("External asset reference found in sidepanel.css");
}
for (const [label, pattern] of [
  ["dynamic import", /\bimport\s*\(/],
  ["require", /\brequire\s*\(/],
  ["eval", /\beval\s*\(/],
  ["new Function", /\bnew\s+Function\s*\(/],
  ["fetch", /\bfetch\s*\(/],
  ["XMLHttpRequest", /\bXMLHttpRequest\b/],
  ["WebSocket", /\bWebSocket\b/],
]) {
  if (pattern.test(js)) throw new Error(`Disallowed runtime pattern (${label}) in dist`);
}
if (/\b(?:Simplify|17nbist|FormPilot|FormFilla|OpenJobAutofill)\b/i.test(js + html + css)) {
  throw new Error("Risk-bearing upstream identifier found in dist");
}
if (js.includes("\n//# sourceMappingURL=")) {
  throw new Error("Source maps or source map links must not ship");
}
if (
  js.includes("checkout.example.com") ||
  js.includes("support@example.com") ||
  js.includes("__APPLYLORE_SAMPLE_COMMERCE__")
) {
  throw new Error("Sample commerce values must not enter a store release");
}
if (js.includes("__AUTOFILL_TEST_HOOKS__") || js.includes('.get("tab")')) {
  throw new Error("Test-only tab override code leaked into the production bundle");
}
if (!html.includes("ApplyLore") || !js.includes("vault")) {
  throw new Error("Expected ApplyLore vault UI is missing from the built package");
}

function pngDimensions(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    throw new Error(`${file} is not a PNG`);
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

for (const size of [16, 32, 48, 128]) {
  const file = path.join(dist, "icons", `icon${size}.png`);
  const dimensions = pngDimensions(file);
  if (dimensions.width !== size || dimensions.height !== size) {
    throw new Error(`Icon ${size} has dimensions ${dimensions.width}x${dimensions.height}`);
  }
}

console.log(
  `Release check passed: ${actual.length} runtime files, ApplyLore ${manifest.version}, minimum Chrome ${manifest.minimum_chrome_version}.`,
);
