import { FulfillmentError } from "./errors";
import type { D1Database } from "./types";

export type FulfillmentStatus = "pending" | "processing" | "sent" | "failed";

export interface FulfillmentRecord {
  transactionId: string;
  eventId: string;
  customerId: string;
  status: FulfillmentStatus;
  attempts: number;
  issuedAt: number;
  nextAttemptAt: string;
  leaseUntil: string | null;
  emailId: string | null;
  licenseToken: string | null;
  errorCode: string | null;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
}

interface Row {
  transaction_id: string;
  event_id: string;
  customer_id: string;
  status: FulfillmentStatus;
  attempts: number;
  issued_at: number;
  next_attempt_at: string;
  lease_until: string | null;
  email_id: string | null;
  license_token: string | null;
  error_code: string | null;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
}

const COLUMNS = `transaction_id, event_id, customer_id, status, attempts, issued_at,
  next_attempt_at, lease_until, email_id, license_token, error_code, created_at, updated_at, sent_at`;

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function mapRow(row: Row): FulfillmentRecord {
  return {
    transactionId: row.transaction_id,
    eventId: row.event_id,
    customerId: row.customer_id,
    status: row.status,
    attempts: row.attempts,
    issuedAt: row.issued_at,
    nextAttemptAt: row.next_attempt_at,
    leaseUntil: row.lease_until,
    emailId: row.email_id,
    licenseToken: row.license_token,
    errorCode: row.error_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sentAt: row.sent_at,
  };
}

export class D1FulfillmentStore {
  constructor(private readonly db: D1Database) {}

  async enqueue(input: {
    transactionId: string;
    eventId: string;
    customerId: string;
    nowMs: number;
  }): Promise<{ record: FulfillmentRecord; inserted: boolean }> {
    const now = iso(input.nowMs);
    const result = await this.db
      .prepare(
        `INSERT INTO fulfillments
          (transaction_id, event_id, customer_id, status, attempts, issued_at,
           next_attempt_at, lease_until, email_id, license_token, error_code, created_at, updated_at, sent_at)
         VALUES (?, ?, ?, 'pending', 0, ?, ?, NULL, NULL, NULL, NULL, ?, ?, NULL)
         ON CONFLICT(transaction_id) DO NOTHING`,
      )
      .bind(
        input.transactionId,
        input.eventId,
        input.customerId,
        Math.floor(input.nowMs / 1000),
        now,
        now,
        now,
      )
      .run();
    const record = await this.get(input.transactionId);
    if (!record) throw new FulfillmentError("fulfillment_record_missing", true);
    return { record, inserted: (result.meta?.changes ?? 0) === 1 };
  }

  async get(transactionId: string): Promise<FulfillmentRecord | null> {
    const row = await this.db
      .prepare(`SELECT ${COLUMNS} FROM fulfillments WHERE transaction_id = ?`)
      .bind(transactionId)
      .first<Row>();
    return row ? mapRow(row) : null;
  }

  async claimDue(input: {
    nowMs: number;
    leaseMs: number;
    transactionId?: string;
    limit?: number;
  }): Promise<FulfillmentRecord[]> {
    const now = iso(input.nowMs);
    const limit = input.limit ?? 25;
    const due =
      "((status = 'pending' AND next_attempt_at <= ?) OR " +
      "(status = 'processing' AND lease_until IS NOT NULL AND lease_until <= ?))";
    const statement = input.transactionId
      ? this.db
          .prepare(
            `SELECT transaction_id FROM fulfillments
             WHERE ${due} AND transaction_id = ?
             ORDER BY next_attempt_at ASC LIMIT ?`,
          )
          .bind(now, now, input.transactionId, limit)
      : this.db
          .prepare(
            `SELECT transaction_id FROM fulfillments
             WHERE ${due}
             ORDER BY next_attempt_at ASC LIMIT ?`,
          )
          .bind(now, now, limit);
    const rows = await statement.all<{ transaction_id: string }>();
    const claimed: FulfillmentRecord[] = [];
    const leaseUntil = iso(input.nowMs + input.leaseMs);

    for (const row of rows.results ?? []) {
      const result = await this.db
        .prepare(
          `UPDATE fulfillments
           SET status = 'processing', attempts = attempts + 1, lease_until = ?,
               updated_at = ?, error_code = NULL
           WHERE transaction_id = ? AND ${due}`,
        )
        .bind(leaseUntil, now, row.transaction_id, now, now)
        .run();
      if ((result.meta?.changes ?? 0) !== 1) continue;
      const record = await this.get(row.transaction_id);
      if (record) claimed.push(record);
    }
    return claimed;
  }

  async saveLicense(input: {
    transactionId: string;
    attempt: number;
    licenseToken: string;
    nowMs: number;
  }): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE fulfillments
         SET license_token = ?, updated_at = ?
         WHERE transaction_id = ? AND attempts = ? AND status = 'processing'
           AND license_token IS NULL`,
      )
      .bind(input.licenseToken, iso(input.nowMs), input.transactionId, input.attempt)
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async markSent(input: {
    transactionId: string;
    attempt: number;
    emailId: string;
    nowMs: number;
  }): Promise<boolean> {
    const now = iso(input.nowMs);
    const result = await this.db
      .prepare(
        `UPDATE fulfillments
         SET status = 'sent', email_id = ?, license_token = NULL, error_code = NULL, lease_until = NULL,
             sent_at = ?, updated_at = ?
         WHERE transaction_id = ? AND attempts = ? AND status = 'processing'`,
      )
      .bind(input.emailId, now, now, input.transactionId, input.attempt)
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async markPending(input: {
    transactionId: string;
    attempt: number;
    errorCode: string;
    nextAttemptAtMs: number;
    nowMs: number;
  }): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE fulfillments
         SET status = 'pending', error_code = ?, next_attempt_at = ?, lease_until = NULL,
             updated_at = ?
         WHERE transaction_id = ? AND attempts = ? AND status = 'processing'`,
      )
      .bind(
        input.errorCode,
        iso(input.nextAttemptAtMs),
        iso(input.nowMs),
        input.transactionId,
        input.attempt,
      )
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async markFailed(input: {
    transactionId: string;
    attempt: number;
    errorCode: string;
    nowMs: number;
  }): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE fulfillments
         SET status = 'failed', error_code = ?, lease_until = NULL, updated_at = ?
         WHERE transaction_id = ? AND attempts = ? AND status = 'processing'`,
      )
      .bind(input.errorCode, iso(input.nowMs), input.transactionId, input.attempt)
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }

  async ping(): Promise<void> {
    await this.db.prepare("SELECT 1 AS ok").first<{ ok: number }>();
  }
}
