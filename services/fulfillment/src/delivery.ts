import { FulfillmentError } from "./errors";
import type { FetchLike } from "./types";

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const REQUEST_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch {
    throw new FulfillmentError("upstream_network_error", true);
  } finally {
    clearTimeout(timer);
  }
}

function retryableStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}

export async function fetchCustomerEmail(input: {
  fetchImpl: FetchLike;
  apiBase: string;
  apiKey: string;
  customerId: string;
}): Promise<string> {
  const response = await fetchWithTimeout(
    input.fetchImpl,
    `${input.apiBase}/customers/${encodeURIComponent(input.customerId)}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${input.apiKey}`,
        "Paddle-Version": "1",
      },
    },
  );
  if (!response.ok) {
    const status = response.status;
    throw new FulfillmentError(
      status === 404 ? "paddle_customer_not_found" : `paddle_customer_http_${status}`,
      retryableStatus(status),
    );
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new FulfillmentError("paddle_customer_response_invalid", true);
  }
  const data =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as { data?: unknown }).data
      : undefined;
  const email =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as { email?: unknown }).email
      : undefined;
  if (
    typeof email !== "string" ||
    email.length > 320 ||
    /[\r\n]/.test(email) ||
    !EMAIL.test(email)
  ) {
    throw new FulfillmentError("paddle_customer_email_invalid", false);
  }
  return email;
}

export async function sendLicenseEmail(input: {
  fetchImpl: FetchLike;
  apiKey: string;
  from: string;
  to: string;
  replyTo: string;
  idempotencyKey: string;
  email: { subject: string; text: string; html: string };
}): Promise<string> {
  const response = await fetchWithTimeout(input.fetchImpl, "https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": input.idempotencyKey,
    },
    body: JSON.stringify({
      from: input.from,
      to: [input.to],
      reply_to: input.replyTo,
      subject: input.email.subject,
      text: input.email.text,
      html: input.email.html,
    }),
  });
  if (!response.ok) {
    const status = response.status;
    throw new FulfillmentError(`resend_http_${status}`, retryableStatus(status));
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new FulfillmentError("resend_response_invalid", true);
  }
  const id =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as { id?: unknown }).id
      : undefined;
  if (typeof id !== "string" || !id || id.length > 256) {
    throw new FulfillmentError("resend_response_invalid", true);
  }
  return id;
}
