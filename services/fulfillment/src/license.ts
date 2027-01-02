import { FulfillmentError } from "./errors";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const LICENSE_PREFIX = "AL1";

interface IssuedLicense {
  token: string;
  licenseId: string;
  issuedAt: number;
  expiresAt: number;
}

function decodeBase64(value: string): Uint8Array {
  const normalized = value
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function encodeBase64Url(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function parsePrivateJwk(encoded: string): JsonWebKey {
  try {
    const decoded = decoder.decode(decodeBase64(encoded));
    const parsed = JSON.parse(decoded) as JsonWebKey;
    if (
      parsed?.kty !== "EC" ||
      parsed.crv !== "P-256" ||
      typeof parsed.d !== "string" ||
      typeof parsed.x !== "string" ||
      typeof parsed.y !== "string"
    ) {
      throw new Error("invalid_jwk");
    }
    return parsed;
  } catch {
    throw new FulfillmentError("license_private_key_invalid", false);
  }
}

export function readLicenseExpiry(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) return null;
  try {
    const payload = JSON.parse(decoder.decode(decodeBase64(parts[1] ?? ""))) as {
      exp?: unknown;
    };
    return typeof payload.exp === "number" && Number.isFinite(payload.exp)
      ? payload.exp
      : null;
  } catch {
    return null;
  }
}

async function deterministicUuid(input: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(input)),
  ).slice(0, 16);
  digest[6] = ((digest[6] ?? 0) & 0x0f) | 0x50;
  digest[8] = ((digest[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(
    16,
    20,
  )}-${hex.slice(20)}`;
}

export async function issueLicense(input: {
  privateJwkBase64: string;
  transactionId: string;
  issuedAt: number;
  days: number;
}): Promise<IssuedLicense> {
  const jwk = parsePrivateJwk(input.privateJwkBase64);
  const expiresAt = input.issuedAt + input.days * 86_400;

  try {
    const privateKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    const publicKey = await crypto.subtle.importKey(
      "jwk",
      {
        kty: "EC",
        crv: "P-256",
        x: jwk.x,
        y: jwk.y,
        ext: true,
      },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const payload = {
      v: 1,
      plan: "pro",
      sub: input.transactionId,
      iat: input.issuedAt,
      jti: await deterministicUuid(`applylore-license:${input.transactionId}`),
      exp: expiresAt,
    };
    const payloadPart = encodeBase64Url(encoder.encode(JSON.stringify(payload)));
    const signed = `${LICENSE_PREFIX}.${payloadPart}`;
    const signature = new Uint8Array(
      await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        privateKey,
        encoder.encode(signed),
      ),
    );
    const verified = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      bufferOf(signature),
      encoder.encode(signed),
    );
    if (!verified) throw new Error("signature_check_failed");

    return {
      token: `${signed}.${encodeBase64Url(signature)}`,
      licenseId: input.transactionId,
      issuedAt: input.issuedAt,
      expiresAt,
    };
  } catch (error) {
    if (error instanceof FulfillmentError) throw error;
    throw new FulfillmentError("license_signing_failed", false);
  }
}
