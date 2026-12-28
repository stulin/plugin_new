import { normalizeProfile } from "./profile";
import type { Profile } from "./types";

export const VAULT_STORAGE_KEY = "jobAutofill.vault.v1";
export const VAULT_CONSENT_VERSION = 1;
export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 10;

const KDF = "PBKDF2-SHA256" as const;
const AAD = new TextEncoder().encode("jobAutofill.vault.v1");
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface VaultRecord {
  version: 1;
  kdf: typeof KDF;
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  consentVersion: number;
  updatedAt: string;
}

export interface SealedVault {
  record: VaultRecord;
  key: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function subtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure local encryption is not available in this browser.");
  }
  return globalThis.crypto.subtle;
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const material = await subtle().importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle().deriveKey(
    {
      name: "PBKDF2",
      salt: bufferOf(salt),
      iterations,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
}

async function importVaultKey(key: string): Promise<CryptoKey> {
  const raw = base64ToBytes(key);
  if (raw.length !== 32) throw new Error("Invalid vault key");
  return subtle().importKey("raw", bufferOf(raw), { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function encryptWithKey(
  profile: Profile,
  key: CryptoKey,
  salt: Uint8Array,
  iterations: number,
  consentVersion: number,
): Promise<VaultRecord> {
  const iv = randomBytes(12);
  const plaintext = encoder.encode(JSON.stringify(profile));
  const encrypted = await subtle().encrypt(
    { name: "AES-GCM", iv: bufferOf(iv), additionalData: AAD },
    key,
    plaintext,
  );
  return {
    version: 1,
    kdf: KDF,
    iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    consentVersion,
    updatedAt: new Date().toISOString(),
  };
}

async function decryptWithKey(record: VaultRecord, key: CryptoKey): Promise<Profile> {
  try {
    const decrypted = await subtle().decrypt(
      {
        name: "AES-GCM",
        iv: bufferOf(base64ToBytes(record.iv)),
        additionalData: AAD,
      },
      key,
      bufferOf(base64ToBytes(record.ciphertext)),
    );
    const parsed: unknown = JSON.parse(decoder.decode(decrypted));
    return normalizeProfile(parsed);
  } catch {
    throw new Error("Unable to unlock this vault.");
  }
}

export function isVaultRecord(value: unknown): value is VaultRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<VaultRecord>;
  return (
    record.version === 1 &&
    record.kdf === KDF &&
    typeof record.iterations === "number" &&
    Number.isInteger(record.iterations) &&
    record.iterations >= 100_000 &&
    record.iterations <= 2_000_000 &&
    typeof record.salt === "string" &&
    record.salt.length > 0 &&
    typeof record.iv === "string" &&
    record.iv.length > 0 &&
    typeof record.ciphertext === "string" &&
    record.ciphertext.length > 0 &&
    typeof record.consentVersion === "number" &&
    typeof record.updatedAt === "string"
  );
}

export async function createVault(
  profile: Profile,
  passphrase: string,
): Promise<SealedVault> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Use at least ${MIN_PASSPHRASE_LENGTH} characters for the vault passphrase.`);
  }
  const salt = randomBytes(16);
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const rawKey = await subtle().exportKey("raw", key);
  const record = await encryptWithKey(
    normalizeProfile(profile),
    key,
    salt,
    PBKDF2_ITERATIONS,
    VAULT_CONSENT_VERSION,
  );
  return { record, key: bytesToBase64(new Uint8Array(rawKey)) };
}

export async function unlockVault(
  record: VaultRecord,
  passphrase: string,
): Promise<{ profile: Profile; key: string }> {
  if (!isVaultRecord(record)) throw new Error("This vault record is not valid.");
  const salt = base64ToBytes(record.salt);
  const key = await deriveKey(passphrase, salt, record.iterations);
  const profile = await decryptWithKey(record, key);
  const rawKey = await subtle().exportKey("raw", key);
  return { profile, key: bytesToBase64(new Uint8Array(rawKey)) };
}

export async function openVault(record: VaultRecord, key: string): Promise<Profile> {
  if (!isVaultRecord(record)) throw new Error("This vault record is not valid.");
  return decryptWithKey(record, await importVaultKey(key));
}

export async function resealVault(
  profile: Profile,
  key: string,
  salt: string,
  iterations: number,
  consentVersion: number,
): Promise<VaultRecord> {
  return encryptWithKey(
    normalizeProfile(profile),
    await importVaultKey(key),
    base64ToBytes(salt),
    iterations,
    consentVersion,
  );
}
