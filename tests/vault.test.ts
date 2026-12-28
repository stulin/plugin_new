// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  createVault,
  isVaultRecord,
  openVault,
  resealVault,
  unlockVault,
} from "../src/shared/vault";
import { sampleProfile } from "./helpers";

const PASSPHRASE = "correct horse battery staple";

describe("encrypted local vault", () => {
  it("encrypts the profile at rest and unlocks only with the right passphrase", async () => {
    const profile = sampleProfile();
    const { record, key } = await createVault(profile, PASSPHRASE);
    expect(isVaultRecord(record)).toBe(true);
    expect(record.ciphertext).not.toContain("ada@example.com");
    expect(record.ciphertext).not.toContain("Analytical Engines");
    expect(record.consentVersion).toBe(1);
    expect(key).toHaveLength(44);

    const opened = await unlockVault(record, PASSPHRASE);
    expect(opened.profile.personal.email).toBe("ada@example.com");
    expect(opened.profile.work[0]?.company).toBe("Analytical Engines");
    expect(opened.key).toBe(key);
    await expect(unlockVault(record, "wrong passphrase value")).rejects.toThrow(
      "Unable to unlock this vault",
    );
  });

  it("can reopen with the session key and reseal edits with a fresh IV", async () => {
    const { record, key } = await createVault(sampleProfile(), PASSPHRASE);
    const profile = await openVault(record, key);
    profile.personal.preferredName = "Augusta";
    const resealed = await resealVault(
      profile,
      key,
      record.salt,
      record.iterations,
      record.consentVersion,
    );
    expect(resealed.iv).not.toBe(record.iv);
    expect(resealed.ciphertext).not.toBe(record.ciphertext);
    expect((await openVault(resealed, key)).personal.preferredName).toBe("Augusta");
  });

  it("rejects weak passphrases and malformed records", async () => {
    await expect(createVault(sampleProfile(), "short")).rejects.toThrow("at least 10 characters");
    expect(isVaultRecord(null)).toBe(false);
    expect(isVaultRecord({ version: 1, kdf: "PBKDF2-SHA256", iterations: 1 })).toBe(false);
  });
});
