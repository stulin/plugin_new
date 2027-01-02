// @vitest-environment node

import { DatabaseSync, type StatementSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../services/fulfillment/src/app";
import { loadConfig } from "../services/fulfillment/src/config";
import { verifyPaddleSignature } from "../services/fulfillment/src/paddle";
import { FulfillmentProcessor } from "../services/fulfillment/src/processor";
import { D1FulfillmentStore } from "../services/fulfillment/src/store";
import type {
  D1Database,
  D1PreparedStatement,
  Env,
  FetchLike,
} from "../services/fulfillment/src/types";
import { verifyLicenseToken, type LicensePublicKey } from "../src/shared/license";

const MIGRATION = fs.readFileSync(
  path.join(process.cwd(), "services", "fulfillment", "migrations", "0001_create_fulfillments.sql"),
  "utf8",
);
const NOW_MS = Date.parse("2027-01-02T00:00:00Z");
const NOW_SECONDS = Math.floor(NOW_MS / 1000);
const ID_BODY = "01jh2k3m4n5p6q7r8s9t0v1w2x";
const EVENT_ID = `evt_${ID_BODY}`;
const TRANSACTION_ID = `txn_${ID_BODY}`;
const CUSTOMER_ID = `ctm_${ID_BODY}`;
const PRICE_ID = "pri_01mbam5xqh26hjyzeje8d2k5af";
const OTHER_PRICE_ID = `pri_${"z".repeat(26)}`;
const WEBHOOK_SECRET = "whsec_test_applylore_fulfillment_0123456789";
const API_BASE = "https://api.paddle.test";
const BUYER_EMAIL = "buyer@example.com";

class SqliteStatement implements D1PreparedStatement {
  private params: Array<string | number | null> = [];

  constructor(private readonly statement: StatementSync) {}

  bind(...values: unknown[]): D1PreparedStatement {
    this.params = values as Array<string | number | null>;
    return this;
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> {
    const row = this.statement.get(...this.params);
    return (row ?? null) as T | null;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results?: T[] }> {
    return { results: this.statement.all(...this.params) as T[] };
  }

  async run(): Promise<{ meta?: { changes?: number } }> {
    const result = this.statement.run(...this.params);
    return { meta: { changes: Number(result.changes) } };
  }
}

class SqliteD1 implements D1Database {
  readonly db = new DatabaseSync(":memory:");

  constructor() {
    this.db.exec(MIGRATION);
  }

  prepare(query: string): D1PreparedStatement {
    return new SqliteStatement(this.db.prepare(query));
  }

  count(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM fulfillments").get() as
      | { count: number | bigint }
      | undefined;
    return Number(row?.count ?? 0);
  }
}

interface TestKeys {
  envBase64: string;
  publicKey: LicensePublicKey;
}

let keysPromise: Promise<TestKeys> | undefined;

function testKeys(): Promise<TestKeys> {
  keysPromise ??= (async () => {
    const pair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    );
    const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    return {
      envBase64: Buffer.from(JSON.stringify(privateJwk), "utf8").toString("base64"),
      publicKey: { x: publicJwk.x ?? "", y: publicJwk.y ?? "" },
    };
  })();
  return keysPromise;
}

function makeEnv(db: D1Database, key: TestKeys, overrides: Partial<Env> = {}): Env {
  return {
    DB: db,
    PADDLE_PRICE_ID: PRICE_ID,
    PADDLE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    PADDLE_API_KEY: "pdl_test_api_key_1234567890",
    PADDLE_API_BASE: API_BASE,
    LICENSE_PRIVATE_JWK_B64: key.envBase64,
    LICENSE_DAYS: "365",
    RESEND_API_KEY: "re_test_api_key_1234567890",
    EMAIL_FROM: "ApplyLore <licenses@applylore.test>",
    SUPPORT_EMAIL: "support@applylore.test",
    SITE_URL: "https://applylore.test/",
    PADDLE_SIGNATURE_TOLERANCE_SECONDS: "300",
    MAX_FULFILLMENT_ATTEMPTS: "3",
    FULFILLMENT_LEASE_SECONDS: "60",
    FULFILLMENT_RETRY_BASE_SECONDS: "60",
    ...overrides,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

interface FetchHandlers {
  paddle?: (callIndex: number) => Promise<Response> | Response;
  resend?: (callIndex: number) => Promise<Response> | Response;
}

function recordingFetch(handlers: FetchHandlers = {}): {
  fetchImpl: FetchLike;
  calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  let paddleIndex = 0;
  let resendIndex = 0;
  const fetchImpl: FetchLike = async (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });
    if (url.startsWith(`${API_BASE}/customers/`)) {
      const index = paddleIndex;
      paddleIndex += 1;
      return handlers.paddle
        ? handlers.paddle(index)
        : jsonResponse(200, { data: { id: CUSTOMER_ID, email: BUYER_EMAIL } });
    }
    if (url === "https://api.resend.com/emails") {
      const index = resendIndex;
      resendIndex += 1;
      return handlers.resend
        ? handlers.resend(index)
        : jsonResponse(200, { id: "email_123" });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  return { fetchImpl, calls };
}

function eventBody(
  overrides: {
    eventType?: string;
    status?: string;
    priceId?: string;
  } = {},
): Record<string, unknown> {
  return {
    event_id: EVENT_ID,
    event_type: overrides.eventType ?? "transaction.completed",
    occurred_at: new Date(NOW_MS).toISOString(),
    notification_id: `ntf_${ID_BODY}`,
    data: {
      id: TRANSACTION_ID,
      status: overrides.status ?? "completed",
      customer_id: CUSTOMER_ID,
      currency_code: "USD",
      items: [
        {
          price: {
            id: overrides.priceId ?? PRICE_ID,
            product_id: `pro_${ID_BODY}`,
            billing_cycle: null,
          },
          quantity: 1,
        },
      ],
    },
  };
}

const encoder = new TextEncoder();

async function hmacHex(value: string, secret = WEBHOOK_SECRET): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(value)),
  );
  return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function signatureHeader(
  rawBody: string,
  timestampSeconds = NOW_SECONDS,
  secret = WEBHOOK_SECRET,
): Promise<string> {
  return `ts=${timestampSeconds};h1=${await hmacHex(`${timestampSeconds}:${rawBody}`, secret)}`;
}

async function postWebhook(
  app: ReturnType<typeof createApp>,
  body: Record<string, unknown> = eventBody(),
  options: { signature?: string | null } = {},
): Promise<Awaited<ReturnType<ReturnType<typeof createApp>>>> {
  const raw = JSON.stringify(body);
  const signature =
    options.signature === undefined ? await signatureHeader(raw) : options.signature;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (signature !== null) headers["Paddle-Signature"] = signature;
  return app(
    new Request("https://fulfillment.test/paddle/webhook", {
      method: "POST",
      headers,
      body: raw,
    }),
  );
}

async function setup(options: { nowMs?: number; envOverrides?: Partial<Env>; handlers?: FetchHandlers } = {}) {
  const key = await testKeys();
  const db = new SqliteD1();
  const store = new D1FulfillmentStore(db);
  const env = makeEnv(db, key, options.envOverrides);
  const clock = { now: options.nowMs ?? NOW_MS };
  const fetchKit = recordingFetch(options.handlers);
  const app = createApp({
    env,
    store,
    fetchImpl: fetchKit.fetchImpl,
    now: () => clock.now,
  });
  return { app, db, store, env, clock, fetchKit, key };
}

function resendCalls(calls: FetchCall[]): FetchCall[] {
  return calls.filter((call) => call.url === "https://api.resend.com/emails");
}

function bodyOf(call: FetchCall | undefined): {
  to: string[];
  from: string;
  reply_to: string;
  subject: string;
  text: string;
  html: string;
} {
  return JSON.parse(String(call?.init?.body)) as {
    to: string[];
    from: string;
    reply_to: string;
    subject: string;
    text: string;
    html: string;
  };
}

function licenseTokenFromEmail(body: { text: string }): string {
  const line = body.text.split("\n").find((value) => value.startsWith("AL1."));
  if (!line) throw new Error("License line not found in email body");
  return line;
}

describe("Paddle webhook signature verification", () => {
  it("accepts a current signature and an additional rotating h1 value", async () => {
    const raw = "{}";
    const good = await hmacHex(`${NOW_SECONDS}:${raw}`);
    expect(
      await verifyPaddleSignature({
        rawBody: raw,
        signatureHeader: `ts=${NOW_SECONDS};h1=${"0".repeat(64)};h1=${good}`,
        secret: WEBHOOK_SECRET,
        nowMs: NOW_MS,
        toleranceSeconds: 300,
      }),
    ).toBe(true);
  });

  it("rejects stale, tampered, wrong-secret and malformed signatures", async () => {
    const raw = "{}";
    const stale = await signatureHeader(raw, NOW_SECONDS - 600);
    const wrong = await signatureHeader(raw, NOW_SECONDS, "another_secret_0123456789");
    for (const header of [
      stale,
      wrong,
      `ts=${NOW_SECONDS};h1=${"0".repeat(64)}`,
      `ts=${NOW_SECONDS};h1=not-hex`,
      "garbage",
      null,
    ]) {
      expect(
        await verifyPaddleSignature({
          rawBody: raw,
          signatureHeader: header,
          secret: WEBHOOK_SECRET,
          nowMs: NOW_MS,
          toleranceSeconds: 300,
        }),
      ).toBe(false);
    }
    const good = await signatureHeader(raw);
    expect(
      await verifyPaddleSignature({
        rawBody: `${raw} `,
        signatureHeader: good,
        secret: WEBHOOK_SECRET,
        nowMs: NOW_MS,
        toleranceSeconds: 300,
      }),
    ).toBe(false);
  });
});

describe("automatic Paddle license fulfilment", () => {
  it("issues one offline-verifiable license and emails it to the Paddle customer", async () => {
    const { app, db, store, clock, fetchKit, key } = await setup();
    const result = await postWebhook(app);
    expect(result.response.status).toBe(200);
    await result.background;

    const record = await store.get(TRANSACTION_ID);
    expect(record?.status).toBe("sent");
    expect(record?.emailId).toBe("email_123");
    expect(record?.attempts).toBe(1);
    expect(record?.licenseToken).toBeNull();
    expect(record?.errorCode).toBeNull();
    expect(record?.issuedAt).toBe(NOW_SECONDS);
    expect(db.count()).toBe(1);
    expect(JSON.stringify(record)).not.toContain(BUYER_EMAIL);

    const paddle = fetchKit.calls.find((call) => call.url.startsWith(`${API_BASE}/customers/`));
    expect(paddle?.url).toBe(`${API_BASE}/customers/${CUSTOMER_ID}`);
    const paddleHeaders = new Headers(paddle?.init?.headers);
    expect(paddleHeaders.get("Authorization")).toBe("Bearer pdl_test_api_key_1234567890");

    const sent = resendCalls(fetchKit.calls);
    expect(sent).toHaveLength(1);
    const body = bodyOf(sent[0]);
    expect(body.to).toEqual([BUYER_EMAIL]);
    expect(body.from).toBe("ApplyLore <licenses@applylore.test>");
    expect(body.reply_to).toBe("support@applylore.test");
    expect(new Headers(sent[0]?.init?.headers).get("Idempotency-Key")).toBe(
      `applylore-license-${TRANSACTION_ID}`,
    );

    const token = licenseTokenFromEmail(body);
    const entitlement = await verifyLicenseToken(token, key.publicKey, clock.now);
    expect(entitlement.isPro).toBe(true);
    expect(entitlement.status).toBe("active");
    expect(entitlement.licenseId).toBe(TRANSACTION_ID);
    expect(entitlement.issuedAt).toBe(NOW_SECONDS);
    expect(entitlement.expiresAt).toBe(NOW_SECONDS + 365 * 86_400);
    const payload = Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8");
    expect(payload).not.toContain(BUYER_EMAIL);
    expect(payload).not.toContain("ApplyLore");
  });

  it("acknowledges Paddle before the email provider finishes", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { app, store } = await setup({
      handlers: {
        resend: async () => {
          await gate;
          return jsonResponse(200, { id: "email_deferred" });
        },
      },
    });

    const result = await postWebhook(app);
    let statusAtResponse: string | undefined;
    let failure: unknown;
    try {
      expect(result.response.status).toBe(200);
      statusAtResponse = (await store.get(TRANSACTION_ID))?.status;
      failure = result.background ? undefined : new Error("No background task scheduled");
    } finally {
      release();
      await result.background;
    }
    expect(failure).toBeUndefined();
    expect(statusAtResponse).toBe("processing");
    expect((await store.get(TRANSACTION_ID))?.status).toBe("sent");
  });

  it("ignores other events, unpaid transactions and other prices", async () => {
    const cases = [
      { body: eventBody({ eventType: "order.created" }), reason: "event_type" },
      { body: eventBody({ status: "paid" }), reason: "transaction_status" },
      { body: eventBody({ priceId: OTHER_PRICE_ID }), reason: "price" },
    ];
    for (const item of cases) {
      const { app, db, fetchKit } = await setup();
      const result = await postWebhook(app, item.body);
      expect(result.response.status).toBe(200);
      await expect(result.response.json()).resolves.toEqual({
        accepted: true,
        ignored: item.reason,
      });
      expect(result.background).toBeUndefined();
      expect(db.count()).toBe(0);
      expect(fetchKit.calls).toHaveLength(0);
    }
  });

  it("refuses missing, tampered and stale signatures without creating a job", async () => {
    const { app, db, fetchKit } = await setup();
    const raw = JSON.stringify(eventBody());
    const good = await signatureHeader(raw);
    const cases = [
      null,
      await signatureHeader(raw, NOW_SECONDS, "another_secret_0123456789"),
      await signatureHeader(raw, NOW_SECONDS - 600),
      good,
    ];
    for (let index = 0; index < cases.length; index += 1) {
      const body = index === 3 ? `${raw} ` : raw;
      const result = await app(
        new Request("https://fulfillment.test/paddle/webhook", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(cases[index] === null ? {} : { "Paddle-Signature": cases[index] as string }),
          },
          body,
        }),
      );
      expect(result.response.status).toBe(401);
      expect(result.background).toBeUndefined();
    }
    expect(db.count()).toBe(0);
    expect(fetchKit.calls).toHaveLength(0);
  });

  it("does not send a second email for a duplicate completed event", async () => {
    const { app, store, fetchKit } = await setup();
    const first = await postWebhook(app);
    await first.background;
    const second = await postWebhook(app);
    expect(second.response.status).toBe(200);
    expect(second.background).toBeUndefined();
    await second.background;
    expect(resendCalls(fetchKit.calls)).toHaveLength(1);
    const record = await store.get(TRANSACTION_ID);
    expect(record?.status).toBe("sent");
    expect(record?.attempts).toBe(1);
  });

  it("retries transient delivery failures with the same key, body and idempotency header", async () => {
    const { app, store, clock, env, fetchKit, key } = await setup({
      handlers: {
        resend: (index) =>
          index === 0 ? jsonResponse(503, { message: "temporary" }) : jsonResponse(200, { id: "email_after_retry" }),
      },
    });
    const first = await postWebhook(app);
    expect(first.response.status).toBe(200);
    await first.background;

    const pending = await store.get(TRANSACTION_ID);
    expect(pending?.status).toBe("pending");
    expect(pending?.attempts).toBe(1);
    expect(pending?.errorCode).toBe("resend_http_503");
    expect(pending?.licenseToken).toMatch(/^AL1\./);
    expect(new Date(pending?.nextAttemptAt ?? 0).getTime()).toBe(NOW_MS + 60_000);
    expect(resendCalls(fetchKit.calls)).toHaveLength(1);

    clock.now += 60_000;
    const processor = new FulfillmentProcessor(loadConfig(env), store, fetchKit.fetchImpl, () => clock.now);
    await processor.processDue();

    const sent = await store.get(TRANSACTION_ID);
    expect(sent?.status).toBe("sent");
    expect(sent?.attempts).toBe(2);
    expect(sent?.emailId).toBe("email_after_retry");
    expect(sent?.licenseToken).toBeNull();
    expect(resendCalls(fetchKit.calls)).toHaveLength(2);

    const firstCall = resendCalls(fetchKit.calls)[0];
    const secondCall = resendCalls(fetchKit.calls)[1];
    expect(String(firstCall?.init?.body)).toBe(String(secondCall?.init?.body));
    expect(new Headers(firstCall?.init?.headers).get("Idempotency-Key")).toBe(
      new Headers(secondCall?.init?.headers).get("Idempotency-Key"),
    );
    const token = licenseTokenFromEmail(bodyOf(secondCall));
    expect((await verifyLicenseToken(token, key.publicKey, clock.now)).isPro).toBe(true);
  });

  it("marks permanent delivery errors failed and stops automatic retries", async () => {
    const { app, store, clock, env, fetchKit } = await setup({
      handlers: { resend: () => jsonResponse(422, { message: "validation failed" }) },
    });
    const result = await postWebhook(app);
    await result.background;
    const failed = await store.get(TRANSACTION_ID);
    expect(failed?.status).toBe("failed");
    expect(failed?.errorCode).toBe("resend_http_422");
    expect(failed?.attempts).toBe(1);
    expect(resendCalls(fetchKit.calls)).toHaveLength(1);

    clock.now += 3_600_000;
    const processor = new FulfillmentProcessor(loadConfig(env), store, fetchKit.fetchImpl, () => clock.now);
    await processor.processDue();
    expect(resendCalls(fetchKit.calls)).toHaveLength(1);
    expect((await store.get(TRANSACTION_ID))?.status).toBe("failed");
  });

  it("stops after the configured maximum attempts", async () => {
    const { app, store, clock, env, fetchKit } = await setup({
      envOverrides: { MAX_FULFILLMENT_ATTEMPTS: "2", FULFILLMENT_RETRY_BASE_SECONDS: "1" },
      handlers: { resend: () => jsonResponse(503, {}) },
    });
    const result = await postWebhook(app);
    await result.background;
    expect((await store.get(TRANSACTION_ID))?.status).toBe("pending");
    expect((await store.get(TRANSACTION_ID))?.attempts).toBe(1);

    clock.now += 1_000;
    const processor = new FulfillmentProcessor(loadConfig(env), store, fetchKit.fetchImpl, () => clock.now);
    await processor.processDue();
    const exhausted = await store.get(TRANSACTION_ID);
    expect(exhausted?.status).toBe("failed");
    expect(exhausted?.attempts).toBe(2);
    expect(exhausted?.errorCode).toBe("resend_http_503");

    clock.now += 3_600_000;
    await processor.processDue();
    expect(resendCalls(fetchKit.calls)).toHaveLength(2);
  });

  it("reports unhealthy when required configuration or the database is unavailable", async () => {
    const { env, store, fetchKit, db } = await setup();
    const healthy = createApp({ env, store, fetchImpl: fetchKit.fetchImpl, now: () => NOW_MS });
    const ok = await healthy(new Request("https://fulfillment.test/health"));
    expect(ok.response.status).toBe(200);
    expect(await ok.response.json()).toEqual({
      ok: true,
      service: "applylore-license-fulfillment",
    });

    const broken = createApp({
      env: { ...env, RESEND_API_KEY: "" },
      store,
      fetchImpl: fetchKit.fetchImpl,
      now: () => NOW_MS,
    });
    expect((await broken(new Request("https://fulfillment.test/health"))).response.status).toBe(503);
    db.db.close();
    const dbDown = createApp({
      env,
      store,
      fetchImpl: fetchKit.fetchImpl,
      now: () => NOW_MS,
    });
    expect((await dbDown(new Request("https://fulfillment.test/health"))).response.status).toBe(503);
  });

  it("returns method, path and malformed-event errors without exposing internals", async () => {
    const { app, db } = await setup();
    const wrongMethod = await app(
      new Request("https://fulfillment.test/paddle/webhook", { method: "GET" }),
    );
    expect(wrongMethod.response.status).toBe(405);
    expect(wrongMethod.response.headers.get("Allow")).toBe("POST");

    const notFound = await app(new Request("https://fulfillment.test/unknown"));
    expect(notFound.response.status).toBe(404);

    const raw = JSON.stringify({ event_id: EVENT_ID, event_type: "transaction.completed" });
    const invalid = await app(
      new Request("https://fulfillment.test/paddle/webhook", {
        method: "POST",
        headers: { "Paddle-Signature": await signatureHeader(raw) },
        body: raw,
      }),
    );
    expect(invalid.response.status).toBe(400);
    expect(await invalid.response.text()).toBe('{"error":"invalid_event"}');
    expect(db.count()).toBe(0);
  });
});
