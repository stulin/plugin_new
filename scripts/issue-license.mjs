import { webcrypto } from "node:crypto";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const PREFIX = "AL1";

function argument(name, fallback = "") {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? (process.argv[index + 1] ?? fallback) : fallback;
}

const privateKeyFile =
  process.env.APPLYLORE_LICENSE_PRIVATE_KEY_FILE ||
  argument("private-key-file", "");
const sub = argument("sub");
const lifetime = process.argv.includes("--lifetime");
const days = Number(argument("days", "365"));
const now = argument("now") ? Number(argument("now")) : Math.floor(Date.now() / 1000);

if (!privateKeyFile) {
  console.error(
    "Set APPLYLORE_LICENSE_PRIVATE_KEY_FILE (or --private-key-file) to the issuer JWK file kept outside this repository.",
  );
  process.exit(2);
}
if (!sub || sub.length > 128) {
  console.error("Provide --sub with an opaque license/order id (1-128 chars). Do not use an email address.");
  process.exit(2);
}
if (!Number.isFinite(now) || now <= 0) {
  console.error("--now must be a positive Unix timestamp in seconds");
  process.exit(2);
}
if (!lifetime && (!Number.isFinite(days) || days <= 0)) {
  console.error("--days must be a positive number");
  process.exit(2);
}

const encoder = new TextEncoder();
function base64Url(value) {
  return Buffer.from(value)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

const privateJwk = JSON.parse(fs.readFileSync(path.resolve(privateKeyFile), "utf8"));
const privateKey = await webcrypto.subtle.importKey(
  "jwk",
  privateJwk,
  { name: "ECDSA", namedCurve: "P-256" },
  false,
  ["sign"],
);
const publicKey = await webcrypto.subtle.importKey(
  "jwk",
  { kty: "EC", crv: "P-256", x: privateJwk.x, y: privateJwk.y, ext: true },
  { name: "ECDSA", namedCurve: "P-256" },
  false,
  ["verify"],
);

const payload = {
  v: 1,
  plan: "pro",
  sub,
  iat: now,
  jti: randomUUID(),
  ...(lifetime ? {} : { exp: now + Math.round(days * 86_400) }),
};
const payloadPart = base64Url(encoder.encode(JSON.stringify(payload)));
const signed = `${PREFIX}.${payloadPart}`;
const signature = new Uint8Array(
  await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    encoder.encode(signed),
  ),
);
const signaturePart = base64Url(signature);
const verified = await webcrypto.subtle.verify(
  { name: "ECDSA", hash: "SHA-256" },
  publicKey,
  signature,
  encoder.encode(signed),
);
if (!verified) throw new Error("Issued signature did not verify");

const token = `${signed}.${signaturePart}`;
console.error(
  JSON.stringify({
    plan: payload.plan,
    licenseId: payload.sub,
    issuedAt: payload.iat,
    expiresAt: payload.exp ?? null,
    tokenLength: token.length,
  }),
);
console.log(token);
