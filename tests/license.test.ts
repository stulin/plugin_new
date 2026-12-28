// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  verifyLicenseToken,
  type LicensePublicKey,
} from "../src/shared/license";

const encoder = new TextEncoder();

function base64Url(value: Uint8Array): string {
  return Buffer.from(value)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function issuer() {
  const subtle = globalThis.crypto.subtle;
  const pair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const exported = await subtle.exportKey("jwk", pair.publicKey);
  const publicKey: LicensePublicKey = { x: exported.x ?? "", y: exported.y ?? "" };
  return { privateKey: pair.privateKey, publicKey };
}

async function signToken(
  privateKey: CryptoKey,
  payload: Record<string, unknown>,
): Promise<string> {
  const encoded = base64Url(encoder.encode(JSON.stringify(payload)));
  const signed = `AL1.${encoded}`;
  const signature = new Uint8Array(
    await globalThis.crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      privateKey,
      encoder.encode(signed),
    ),
  );
  return `${signed}.${base64Url(signature)}`;
}

describe("offline Pro license verification", () => {
  it("accepts a valid signed license and extracts no buyer email", async () => {
    const { privateKey, publicKey } = await issuer();
    const token = await signToken(privateKey, {
      v: 1,
      plan: "pro",
      sub: "order-2026-0001",
      iat: 1_800_000_000,
      exp: 1_831_536_000,
      jti: "test-license-1",
    });
    const result = await verifyLicenseToken(token, publicKey, 1_810_000_000_000);
    expect(result.status).toBe("active");
    expect(result.isPro).toBe(true);
    expect(result.licenseId).toBe("order-2026-0001");
    expect(JSON.stringify(result)).not.toContain("@");
  });

  it("rejects expired, tampered and wrongly signed licenses", async () => {
    const first = await issuer();
    const second = await issuer();
    const payload = {
      v: 1,
      plan: "pro",
      sub: "order-2026-0002",
      iat: 1_800_000_000,
      exp: 1_800_100_000,
      jti: "test-license-2",
    };
    const token = await signToken(first.privateKey, payload);
    const expired = await verifyLicenseToken(token, first.publicKey, 1_800_200_000_000);
    expect(expired.status).toBe("expired");
    expect(expired.isPro).toBe(false);

    const [prefix, encoded, signature] = token.split(".");
    const tampered = `${prefix}.${encoded}.${signature?.slice(0, -4)}AAAA`;
    expect((await verifyLicenseToken(tampered, first.publicKey)).status).toBe("invalid");
    expect((await verifyLicenseToken(token, second.publicKey)).status).toBe("invalid");
    expect((await verifyLicenseToken("not-a-license", first.publicKey)).status).toBe("invalid");
  });
});
