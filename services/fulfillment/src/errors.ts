export class FulfillmentError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, retryable: boolean) {
    super(code);
    this.name = "FulfillmentError";
    this.code = code;
    this.retryable = retryable;
  }
}

export function safeErrorCode(value: unknown): string {
  if (value instanceof FulfillmentError && /^[a-z0-9_]{1,64}$/.test(value.code)) {
    return value.code;
  }
  return "internal_error";
}

export function isRetryable(value: unknown): boolean {
  return value instanceof FulfillmentError ? value.retryable : true;
}
