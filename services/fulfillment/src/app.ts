import { loadConfig, type FulfillmentConfig } from "./config";
import { safeErrorCode } from "./errors";
import { parsePaddleEvent, verifyPaddleSignature } from "./paddle";
import { FulfillmentProcessor, executionErrorCode } from "./processor";
import type { D1FulfillmentStore } from "./store";
import type { AppResult, Env, FetchLike } from "./types";

const MAX_BODY_BYTES = 1_048_576;
const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
};
const encoder = new TextEncoder();

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, ...extra },
  });
}

function methodNotAllowed(allow: string): Response {
  return json(405, { error: "method_not_allowed" }, { Allow: allow });
}

export interface AppDependencies {
  env: Env;
  store: D1FulfillmentStore;
  fetchImpl: FetchLike;
  now?: () => number;
}

export function createApp(deps: AppDependencies): (request: Request) => Promise<AppResult> {
  const now = deps.now ?? Date.now;

  async function config(): Promise<FulfillmentConfig> {
    return loadConfig(deps.env);
  }

  async function health(): Promise<AppResult> {
    try {
      await config();
      await deps.store.ping();
      return { response: json(200, { ok: true, service: "applylore-license-fulfillment" }) };
    } catch (error) {
      console.error("fulfillment_health_unavailable", { errorCode: safeErrorCode(error) });
      return { response: json(503, { ok: false }) };
    }
  }

  async function webhook(request: Request): Promise<AppResult> {
    let cfg: FulfillmentConfig;
    try {
      cfg = await config();
    } catch (error) {
      console.error("fulfillment_config_invalid", { errorCode: safeErrorCode(error) });
      return { response: json(500, { error: "service_unavailable" }) };
    }

    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return { response: json(413, { error: "payload_too_large" }) };
    }

    let rawBody: string;
    try {
      rawBody = await request.text();
    } catch {
      return { response: json(400, { error: "invalid_body" }) };
    }
    if (encoder.encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return { response: json(413, { error: "payload_too_large" }) };
    }
    if (!rawBody) return { response: json(400, { error: "invalid_body" }) };

    const verified = await verifyPaddleSignature({
      rawBody,
      signatureHeader: request.headers.get("paddle-signature"),
      secret: cfg.paddleWebhookSecret,
      nowMs: now(),
      toleranceSeconds: cfg.signatureToleranceSeconds,
    });
    if (!verified) return { response: json(401, { error: "invalid_signature" }) };

    let decision;
    try {
      decision = parsePaddleEvent(rawBody, cfg.paddlePriceId);
    } catch {
      return { response: json(400, { error: "invalid_event" }) };
    }
    if (decision.kind === "ignore") {
      return { response: json(200, { accepted: true, ignored: decision.reason }) };
    }

    let queued;
    try {
      queued = await deps.store.enqueue({
        transactionId: decision.transactionId,
        eventId: decision.eventId,
        customerId: decision.customerId,
        nowMs: now(),
      });
    } catch (error) {
      console.error("fulfillment_enqueue_failed", { errorCode: safeErrorCode(error) });
      return { response: json(500, { error: "service_unavailable" }) };
    }

    let background: Promise<void> | undefined;
    if (queued.record.status === "pending" || queued.record.status === "processing") {
      const processor = new FulfillmentProcessor(cfg, deps.store, deps.fetchImpl, now);
      background = processor.processDue(decision.transactionId).catch((error) => {
        console.error("fulfillment_processing_error", {
          errorCode: executionErrorCode(error),
          transactionId: decision.transactionId,
        });
      });
    }

    return { response: json(200, { accepted: true }), background };
  }

  return async (request: Request): Promise<AppResult> => {
    const path = new URL(request.url).pathname;
    if (path === "/health") {
      if (request.method !== "GET") return { response: methodNotAllowed("GET") };
      return health();
    }
    if (path === "/paddle/webhook") {
      if (request.method !== "POST") return { response: methodNotAllowed("POST") };
      return webhook(request);
    }
    return { response: json(404, { error: "not_found" }) };
  };
}
