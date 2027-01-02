import { FulfillmentError } from "./errors";
import type { Env } from "./types";

export interface FulfillmentConfig {
  paddlePriceId: string;
  paddleWebhookSecret: string;
  paddleApiKey: string;
  paddleApiBase: string;
  licensePrivateJwkBase64: string;
  licenseDays: number;
  resendApiKey: string;
  emailFrom: string;
  supportEmail: string;
  siteUrl: string;
  signatureToleranceSeconds: number;
  maxAttempts: number;
  leaseSeconds: number;
  retryBaseSeconds: number;
}

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const PADDLE_PRICE = /^pri_[a-z0-9]{26}$/;

function required(env: Env, name: keyof Env): string {
  const value = env[name];
  if (typeof value !== "string" || !value.trim()) {
    throw new FulfillmentError(`${String(name).toLowerCase()}_missing`, false);
  }
  return value.trim();
}

function boundedInteger(
  value: string | undefined,
  fallback: number,
  name: string,
  minimum: number,
  maximum: number,
): number {
  if (value === undefined || !value.trim()) return fallback;
  if (!/^\d+$/.test(value.trim())) {
    throw new FulfillmentError(`${name}_invalid`, false);
  }
  const parsed = Number(value.trim());
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new FulfillmentError(`${name}_invalid`, false);
  }
  return parsed;
}

function httpsUrl(value: string, name: string): string {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || !parsed.hostname) throw new Error("invalid");
    return parsed.toString();
  } catch {
    throw new FulfillmentError(`${name}_invalid`, false);
  }
}

function emailAddress(value: string, name: string): string {
  if (value.length > 320 || !EMAIL.test(value)) {
    throw new FulfillmentError(`${name}_invalid`, false);
  }
  return value;
}

function sender(value: string): string {
  if (value.length > 320 || /[\r\n]/.test(value)) {
    throw new FulfillmentError("email_from_invalid", false);
  }
  const bracketed = /^[^<>]+<\s*([^\s<>]+)\s*>$/.exec(value);
  const address = bracketed ? (bracketed[1] ?? "") : value;
  emailAddress(address, "email_from");
  return value;
}

export function loadConfig(env: Env): FulfillmentConfig {
  const priceId = required(env, "PADDLE_PRICE_ID");
  if (!PADDLE_PRICE.test(priceId)) {
    throw new FulfillmentError("paddle_price_id_invalid", false);
  }
  const webhookSecret = required(env, "PADDLE_WEBHOOK_SECRET");
  if (webhookSecret.length < 16) {
    throw new FulfillmentError("paddle_webhook_secret_invalid", false);
  }
  const apiKey = required(env, "PADDLE_API_KEY");
  if (apiKey.length < 8 || /[\r\n]/.test(apiKey)) {
    throw new FulfillmentError("paddle_api_key_invalid", false);
  }
  const apiBase = httpsUrl(
    env.PADDLE_API_BASE?.trim() || "https://api.paddle.com",
    "paddle_api_base",
  ).replace(/\/+$/, "");
  const licensePrivateJwkBase64 = required(env, "LICENSE_PRIVATE_JWK_B64");
  const resendApiKey = required(env, "RESEND_API_KEY");
  if (resendApiKey.length < 8 || /[\r\n]/.test(resendApiKey)) {
    throw new FulfillmentError("resend_api_key_invalid", false);
  }
  const supportEmail = emailAddress(required(env, "SUPPORT_EMAIL"), "support_email");
  const siteUrl = httpsUrl(required(env, "SITE_URL"), "site_url");

  return {
    paddlePriceId: priceId,
    paddleWebhookSecret: webhookSecret,
    paddleApiKey: apiKey,
    paddleApiBase: apiBase,
    licensePrivateJwkBase64,
    licenseDays: boundedInteger(env.LICENSE_DAYS, 365, "license_days", 1, 3650),
    resendApiKey,
    emailFrom: sender(required(env, "EMAIL_FROM")),
    supportEmail,
    siteUrl,
    signatureToleranceSeconds: boundedInteger(
      env.PADDLE_SIGNATURE_TOLERANCE_SECONDS,
      300,
      "signature_tolerance_seconds",
      1,
      3600,
    ),
    maxAttempts: boundedInteger(
      env.MAX_FULFILLMENT_ATTEMPTS,
      12,
      "max_attempts",
      1,
      100,
    ),
    leaseSeconds: boundedInteger(
      env.FULFILLMENT_LEASE_SECONDS,
      60,
      "lease_seconds",
      10,
      600,
    ),
    retryBaseSeconds: boundedInteger(
      env.FULFILLMENT_RETRY_BASE_SECONDS,
      60,
      "retry_base_seconds",
      1,
      3600,
    ),
  };
}
