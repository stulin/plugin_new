import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const releaseConfig = JSON.parse(
  fs.readFileSync(path.join(root, "config", "release.json"), "utf8"),
);
const dist = path.join(root, "dist");
const outDir = path.join(root, "release");

if (releaseConfig.version !== pkg.version) {
  throw new Error(
    `config/release.json version ${releaseConfig.version} does not match package.json ${pkg.version}`,
  );
}
const pinnedEpoch = Number(releaseConfig.sourceDateEpoch);
if (!Number.isSafeInteger(pinnedEpoch) || pinnedEpoch <= 0) {
  throw new Error("config/release.json must contain a positive integer sourceDateEpoch");
}

const build = spawnSync(process.execPath, [path.join(root, "scripts", "build.mjs")], {
  env: { ...process.env, AUTOFILL_TEST_HOOKS: "0", APPLYLORE_SAMPLE_COMMERCE: "0" },
  stdio: "inherit",
});
if (build.status !== 0) process.exit(build.status ?? 1);
const verify = spawnSync(process.execPath, [path.join(root, "scripts", "verify-dist.mjs")], {
  stdio: "inherit",
});
if (verify.status !== 0) process.exit(verify.status ?? 1);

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

const crcTable = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  crcTable[index] = value >>> 0;
}

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const year = date.getUTCFullYear();
  if (year < 1980 || year > 2107) throw new Error("ZIP timestamp year is out of range");
  const time =
    (date.getUTCHours() << 11) |
    (date.getUTCMinutes() << 5) |
    Math.floor(date.getUTCSeconds() / 2);
  const day =
    ((year - 1980) << 9) |
    ((date.getUTCMonth() + 1) << 5) |
    date.getUTCDate();
  return { time, day };
}

const sourceDateEpoch = Number(process.env.SOURCE_DATE_EPOCH);
const timestamp = new Date(
  Number.isFinite(sourceDateEpoch) && sourceDateEpoch > 0
    ? sourceDateEpoch * 1000
    : pinnedEpoch * 1000,
);
const { time, day } = dosDateTime(timestamp);

const files = filesUnder("dist").sort();
const localChunks = [];
const centralChunks = [];
let offset = 0;
for (const relative of files) {
  const name = relative.slice("dist/".length);
  const nameBytes = Buffer.from(name, "utf8");
  const data = fs.readFileSync(path.join(root, relative));
  const compressed = zlib.deflateRawSync(data, { level: 9 });
  const crc = crc32(data);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(day, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  local.writeUInt16LE(0, 28);
  localChunks.push(local, nameBytes, compressed);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(time, 12);
  central.writeUInt16LE(day, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(offset, 42);
  centralChunks.push(central, nameBytes);

  offset += local.length + nameBytes.length + compressed.length;
}

const centralSize = centralChunks.reduce((sum, chunk) => sum + chunk.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);
end.writeUInt16LE(0, 20);

const zip = Buffer.concat([...localChunks, ...centralChunks, end]);
fs.mkdirSync(outDir, { recursive: true });
const zipName = `applylore-${pkg.version}-chrome.zip`;
const zipPath = path.join(outDir, zipName);
fs.writeFileSync(zipPath, zip);
const digest = crypto.createHash("sha256").update(zip).digest("hex");
fs.writeFileSync(`${zipPath}.sha256`, `${digest}  ${zipName}\n`);
fs.writeFileSync(
  path.join(outDir, "release-manifest.json"),
  JSON.stringify(
    {
      name: manifestName(),
      version: pkg.version,
      file: zipName,
      bytes: zip.length,
      sha256: digest,
      files,
    },
    null,
    2,
  ) + "\n",
);
function manifestName() {
  const manifest = JSON.parse(fs.readFileSync(path.join(dist, "manifest.json"), "utf8"));
  return manifest.name;
}
console.log(`Packaged ${zipPath}`);
console.log(`${zip.length} bytes, sha256 ${digest}`);
