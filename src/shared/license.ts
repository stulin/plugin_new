export const LICENSE_STORAGE_KEY = "jobAutofill.license.v1";
export const LICENSE_PREFIX = "AL1";

export interface LicensePublicKey {
  x: string;
  y: string;
}

export type EntitlementStatus = "free" | "active" | "expired" | "invalid";

export interface Entitlement {
  status: EntitlementStatus;
  isPro: boolean;
  plan: "free" | "pro";
  licenseId?: string;
  issuedAt?: number;
  expiresAt?: number;
  message: string;
}

export const PRODUCTION_PUBLIC_KEY: LicensePublicKey = {
  x: "sq2otaWl8askaHZ5XZuLhrHC7Zj1rbFmCxYw-jCqy28",
  y: "rsk0-a0pfymJdo968u7E5IH1ihTCwgdKS9TOZi7UPL4",
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64UrlBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function free(message: string, status: EntitlementStatus = "free"): Entitlement {
  return { status, isPro: false, plan: "free", message };
}

function readPayload(encoded: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(decoder.decode(base64UrlBytes(encoded)));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function verifyLicenseToken(
  token: string,
  publicKey: LicensePublicKey = PRODUCTION_PUBLIC_KEY,
  now: number = Date.now(),
): Promise<Entitlement> {
  const trimmed = token.trim();
  if (!trimmed) return free("No Pro license is activated.");
  const parts = trimmed.split(".");
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) {
    return free("This license key is not valid.", "invalid");
  }
  const payload = readPayload(parts[1] ?? "");
  if (!payload) return free("This license key is not valid.", "invalid");

  const validFields =
    payload.v === 1 &&
    payload.plan === "pro" &&
    typeof payload.sub === "string" &&
    payload.sub.length > 0 &&
    payload.sub.length <= 128 &&
    typeof payload.iat === "number" &&
    Number.isFinite(payload.iat) &&
    typeof payload.jti === "string" &&
    payload.jti.length > 0 &&
    (payload.exp === undefined ||
      (typeof payload.exp === "number" && Number.isFinite(payload.exp)));
  if (!validFields) return free("This license key is not valid.", "invalid");

  try {
    const signature = base64UrlBytes(parts[2] ?? "");
    if (signature.length !== 64) {
      return free("This license key is not valid.", "invalid");
    }
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return free("Secure license verification is unavailable.", "invalid");
    const key = await subtle.importKey(
      "jwk",
      {
        kty: "EC",
        crv: "P-256",
        x: publicKey.x,
        y: publicKey.y,
        ext: true,
      },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const signed = encoder.encode(`${parts[0]}.${parts[1]}`);
    const valid = await subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      bufferOf(signature),
      signed,
    );
    if (!valid) return free("This license key could not be verified.", "invalid");

    const issuedAt = payload.iat as number;
    const expiresAt = payload.exp as number | undefined;
    const base: Entitlement = {
      status: "active",
      isPro: true,
      plan: "pro",
      licenseId: payload.sub as string,
      issuedAt,
      expiresAt,
      message:
        expiresAt === undefined
          ? "Pro license active."
          : "Pro license active until its renewal date.",
    };
    if (expiresAt !== undefined && now >= expiresAt * 1000) {
      return {
        ...base,
        status: "expired",
        isPro: false,
        plan: "free",
        message: "This Pro license has expired. Enter a renewed license key.",
      };
    }
    return base;
  } catch {
    return free("This license key could not be verified.", "invalid");
  }
}
