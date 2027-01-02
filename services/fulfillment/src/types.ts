export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface Env {
  DB: D1Database;
  PADDLE_PRICE_ID?: string;
  PADDLE_WEBHOOK_SECRET?: string;
  PADDLE_API_KEY?: string;
  PADDLE_API_BASE?: string;
  LICENSE_PRIVATE_JWK_B64?: string;
  LICENSE_DAYS?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  SUPPORT_EMAIL?: string;
  SITE_URL?: string;
  PADDLE_SIGNATURE_TOLERANCE_SECONDS?: string;
  MAX_FULFILLMENT_ATTEMPTS?: string;
  FULFILLMENT_LEASE_SECONDS?: string;
  FULFILLMENT_RETRY_BASE_SECONDS?: string;
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface AppResult {
  response: Response;
  background?: Promise<void>;
}
