const encoder = new TextEncoder();

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export interface SignatureInput {
  rawBody: string;
  signatureHeader: string | null;
  secret: string;
  nowMs: number;
  toleranceSeconds: number;
}

function decodeHex(value: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(value)) return null;
  const bytes = new Uint8Array(32);
  for (let index = 0; index < bytes.length; index += 1) {
    const parsed = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
    if (!Number.isFinite(parsed)) return null;
    bytes[index] = parsed;
  }
  return bytes;
}

function parseSignatureHeader(
  header: string,
): { timestamp: number; signatures: Uint8Array[] } | null {
  let timestamp: number | null = null;
  const signatures: Uint8Array[] = [];

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === "ts") {
      if (!/^\d{1,12}$/.test(value) || timestamp !== null) return null;
      timestamp = Number(value);
    } else if (key === "h1") {
      const signature = decodeHex(value);
      if (signature) signatures.push(signature);
    }
  }

  if (timestamp === null || !Number.isFinite(timestamp) || signatures.length === 0) {
    return null;
  }
  return { timestamp, signatures };
}

export async function verifyPaddleSignature(input: SignatureInput): Promise<boolean> {
  if (!input.secret || !input.signatureHeader) return false;

  const parsed = parseSignatureHeader(input.signatureHeader);
  if (!parsed) return false;

  const nowSeconds = input.nowMs / 1000;
  if (
    !Number.isFinite(nowSeconds) ||
    Math.abs(nowSeconds - parsed.timestamp) > input.toleranceSeconds
  ) {
    return false;
  }

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(input.secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const signed = encoder.encode(`${parsed.timestamp}:${input.rawBody}`);
    for (const signature of parsed.signatures) {
      if (await crypto.subtle.verify("HMAC", key, bufferOf(signature), bufferOf(signed))) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export type PaddleEventDecision =
  | { kind: "ignore"; reason: "event_type" | "transaction_status" | "price" }
  | {
      kind: "process";
      eventId: string;
      transactionId: string;
      customerId: string;
      priceId: string;
    };

const EVENT_ID = /^evt_[a-z0-9]{26}$/;
const TRANSACTION_ID = /^txn_[a-z0-9]{26}$/;
const CUSTOMER_ID = /^ctm_[a-z0-9]{26}$/;
const PRICE_ID = /^pri_[a-z0-9]{26}$/;

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function parsePaddleEvent(
  rawBody: string,
  targetPriceId: string,
): PaddleEventDecision {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new Error("invalid_paddle_event_json");
  }
  const envelope = object(parsed);
  if (!envelope || typeof envelope.event_type !== "string") {
    throw new Error("invalid_paddle_event");
  }
  if (envelope.event_type !== "transaction.completed") {
    return { kind: "ignore", reason: "event_type" };
  }

  const eventId = envelope.event_id;
  if (typeof eventId !== "string" || !EVENT_ID.test(eventId)) {
    throw new Error("invalid_paddle_event_id");
  }
  const data = object(envelope.data);
  if (!data) throw new Error("invalid_paddle_transaction");

  if (data.status !== "completed") {
    return { kind: "ignore", reason: "transaction_status" };
  }

  const transactionId = data.id;
  const customerId = data.customer_id;
  if (typeof transactionId !== "string" || !TRANSACTION_ID.test(transactionId)) {
    throw new Error("invalid_paddle_transaction_id");
  }
  if (typeof customerId !== "string" || !CUSTOMER_ID.test(customerId)) {
    throw new Error("invalid_paddle_customer_id");
  }
  if (!Array.isArray(data.items)) {
    throw new Error("invalid_paddle_transaction_items");
  }

  const priceIds: string[] = [];
  for (const item of data.items) {
    const entry = object(item);
    const price = object(entry?.price);
    if (typeof price?.id === "string" && PRICE_ID.test(price.id)) {
      priceIds.push(price.id);
    }
  }
  if (!priceIds.includes(targetPriceId)) {
    return { kind: "ignore", reason: "price" };
  }

  return {
    kind: "process",
    eventId,
    transactionId,
    customerId,
    priceId: targetPriceId,
  };
}
