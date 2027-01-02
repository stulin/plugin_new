import type { FulfillmentConfig } from "./config";
import { fetchCustomerEmail, sendLicenseEmail } from "./delivery";
import { buildLicenseEmail } from "./email";
import { FulfillmentError, isRetryable, safeErrorCode } from "./errors";
import { issueLicense, readLicenseExpiry } from "./license";
import type { D1FulfillmentStore, FulfillmentRecord } from "./store";
import type { FetchLike } from "./types";

function retryDelayMs(attempt: number, baseSeconds: number): number {
  return Math.min(3600, baseSeconds * 2 ** Math.max(0, attempt - 1)) * 1000;
}

export class FulfillmentProcessor {
  constructor(
    private readonly config: FulfillmentConfig,
    private readonly store: D1FulfillmentStore,
    private readonly fetchImpl: FetchLike,
    private readonly now: () => number = Date.now,
  ) {}

  async processDue(transactionId?: string): Promise<void> {
    const jobs = await this.store.claimDue({
      nowMs: this.now(),
      leaseMs: this.config.leaseSeconds * 1000,
      transactionId,
      limit: 20,
    });

    const workers = Array.from({ length: Math.min(4, jobs.length) }, async (_, worker) => {
      for (let index = worker; index < jobs.length; index += 4) {
        const job = jobs[index];
        if (job) await this.processClaimedJob(job);
      }
    });
    await Promise.all(workers);
  }

  private async processClaimedJob(job: FulfillmentRecord): Promise<void> {
    const startedAt = this.now();
    try {
      if (job.attempts > this.config.maxAttempts) {
        await this.store.markFailed({
          transactionId: job.transactionId,
          attempt: job.attempts,
          errorCode: "max_attempts_exceeded",
          nowMs: startedAt,
        });
        return;
      }

      const customerEmail = await fetchCustomerEmail({
        fetchImpl: this.fetchImpl,
        apiBase: this.config.paddleApiBase,
        apiKey: this.config.paddleApiKey,
        customerId: job.customerId,
      });
      let licenseToken = job.licenseToken;
      let expiresAt: number;
      if (!licenseToken) {
        const license = await issueLicense({
          privateJwkBase64: this.config.licensePrivateJwkBase64,
          transactionId: job.transactionId,
          issuedAt: job.issuedAt,
          days: this.config.licenseDays,
        });
        licenseToken = license.token;
        expiresAt = license.expiresAt;
        const saved = await this.store.saveLicense({
          transactionId: job.transactionId,
          attempt: job.attempts,
          licenseToken,
          nowMs: this.now(),
        });
        if (!saved) {
          throw new FulfillmentError("license_reservation_stale", true);
        }
      } else {
        const storedExpiry = readLicenseExpiry(licenseToken);
        if (storedExpiry === null) {
          throw new FulfillmentError("license_token_invalid", false);
        }
        expiresAt = storedExpiry;
      }
      const message = buildLicenseEmail({
        licenseToken,
        transactionId: job.transactionId,
        expiresAt,
        supportEmail: this.config.supportEmail,
        siteUrl: this.config.siteUrl,
      });
      const emailId = await sendLicenseEmail({
        fetchImpl: this.fetchImpl,
        apiKey: this.config.resendApiKey,
        from: this.config.emailFrom,
        to: customerEmail,
        replyTo: this.config.supportEmail,
        idempotencyKey: `applylore-license-${job.transactionId}`,
        email: message,
      });

      try {
        const recorded = await this.store.markSent({
          transactionId: job.transactionId,
          attempt: job.attempts,
          emailId,
          nowMs: this.now(),
        });
        if (!recorded) {
          console.warn("fulfillment_mark_sent_stale", {
            transactionId: job.transactionId,
            attempt: job.attempts,
          });
        }
      } catch {
        // The email was accepted. Leave the lease in place so a retry uses the
        // same Resend idempotency key and cannot create a second message.
        console.error("fulfillment_mark_sent_failed", {
          transactionId: job.transactionId,
          attempt: job.attempts,
        });
      }
    } catch (error) {
      const code = safeErrorCode(error);
      const retryable = isRetryable(error);
      const failedAt = this.now();
      const exhausted = job.attempts >= this.config.maxAttempts;

      try {
        if (!retryable || exhausted) {
          await this.store.markFailed({
            transactionId: job.transactionId,
            attempt: job.attempts,
            errorCode: code,
            nowMs: failedAt,
          });
        } else {
          await this.store.markPending({
            transactionId: job.transactionId,
            attempt: job.attempts,
            errorCode: code,
            nextAttemptAtMs: failedAt + retryDelayMs(job.attempts, this.config.retryBaseSeconds),
            nowMs: failedAt,
          });
        }
      } catch {
        // The lease expires and the cron sweep will retry. Nothing has been
        // delivered yet for this attempt.
        console.error("fulfillment_record_failure_failed", {
          transactionId: job.transactionId,
          attempt: job.attempts,
        });
      }

      console.error("fulfillment_job_failed", {
        transactionId: job.transactionId,
        attempt: job.attempts,
        errorCode: code,
        retryable,
      });
    }
  }
}

export function executionErrorCode(error: unknown): string {
  return error instanceof FulfillmentError ? error.code : safeErrorCode(error);
}
