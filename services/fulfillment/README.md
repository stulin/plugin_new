# ApplyLore Pro license fulfilment

This directory contains the optional server-side service that turns a paid
Paddle transaction into an emailed ApplyLore Pro license key. It is separate
from the Chrome extension and from the static GitHub Pages storefront.

The service is implemented and tested in this repository, but it is not active
until the owner creates the Cloudflare/Resend resources, stores the secrets,
deploys the Worker and adds the Paddle notification destination.

## What it does

```text
Paddle transaction.completed
        │
        ▼
POST /paddle/webhook
  verify Paddle-Signature (HMAC-SHA256 over "timestamp:raw body")
  accept only a completed transaction containing the configured Live price ID
  insert one idempotent (transaction_id) row in D1, return 200 immediately
        │
        ├── background task (immediate attempt)
        └── cron every minute (retry/sweep)
                 │
                 ▼
  Paddle API GET /customers/{customer_id}  (only customer.read permission)
  sign an offline P-256 license with the issuer key
  send one transactional email through Resend
  mark the row sent and clear the temporary license token
```

Paddle asks for a response within five seconds. The webhook therefore verifies
and enqueues only; it does not wait for the Paddle customer lookup or the email
provider. D1 is the durable queue. A cron trigger runs every minute to retry
failed tasks with exponential backoff and to pick up work if the immediate
background task was interrupted.

## Guarantees and limits

- The signature is checked against the raw request body before any database or
  API work. The timestamp must be inside the configured tolerance (default 300
  seconds). Multiple `h1` values are accepted for secret rotation.
- Only `transaction.completed` with `data.status === "completed"` and the exact
  configured price ID is accepted. Other events and other products are
  acknowledged and ignored.
- One D1 row is keyed by the Paddle transaction ID. Duplicate notifications do
  not create a second license or email.
- The signed token is reused across retries and cleared when the send is
  recorded as successful. The Resend `Idempotency-Key` is also derived from the
  transaction ID.
- Transient Paddle/Resend/network failures retry with exponential backoff
  (default base 60 seconds, capped at one hour) up to 12 attempts. HTTP 4xx
  validation/auth errors and invalid issuer configuration stop automatic
  retries so a broken configuration is visible instead of looping forever.
- The D1 row stores the opaque transaction, event and customer IDs, status,
  attempt count, timestamps, error code, Resend message ID and — only until the
  email is accepted — the license token. It does not store the buyer email.
  Paddle's customer API is queried for the address at delivery time.
- This is not a subscription or revocation service. One completed transaction
  issues one 365-day license. Refund, chargeback and support handling remain
  operator processes.
- The Worker bundle contains no npm runtime dependencies and uses only standard
  Web APIs.

## Prerequisites

1. A Cloudflare account with Workers and D1 available.
2. A Resend account and a **sending domain verified in Resend**. `EMAIL_FROM`
   must use that domain (for example
   `ApplyLore <licenses@your-domain.example>`). A Gmail address can be used for
   support and `Reply-To`, but it cannot be the From address for buyer email.
3. The Paddle issuer private JWK file kept outside this repository in a
   restricted secrets directory.
4. A Paddle API key with **customer.read** only, from
   **Paddle → Developer tools → Authentication** (the API key is not the
   webhook secret).

## One-time setup

Run commands from `services/fulfillment` unless noted.

1. Log in and create the D1 database:

   ```powershell
   npx wrangler login
   npx wrangler d1 create applylore-license
   ```

   Replace `REPLACE_WITH_D1_DATABASE_ID` in `wrangler.toml` with the returned
   `database_id`.

2. Build the service from the repository root:

   ```powershell
   pnpm fulfillment:build
   ```

   The output is the gitignored `dist/worker.js`. The Worker configuration
   points at that file.

3. Apply the migration:

   ```powershell
   npx wrangler d1 migrations apply applylore-license --remote
   ```

4. Store the secrets listed below with `npx wrangler secret put <NAME>`. They
   are encrypted by Cloudflare and must never be committed or pasted into an
   issue.

   | Secret | Value |
   |---|---|
   | `PADDLE_WEBHOOK_SECRET` | Endpoint secret key from the Paddle notification destination |
   | `PADDLE_API_KEY` | Paddle API key restricted to `customer.read` |
   | `RESEND_API_KEY` | Resend API key |
   | `EMAIL_FROM` | Resend-verified sender, e.g. `ApplyLore <licenses@your-domain.example>` |
   | `LICENSE_PRIVATE_JWK_B64` | Base64 of the issuer JWK JSON |

   To base64-encode the issuer JWK without printing it:

   ```powershell
   $jwkPath = "<path-to-license-issuer.jwk.json>"
   $jwkBase64 = [Convert]::ToBase64String(
     [IO.File]::ReadAllBytes($jwkPath)
   )
   $jwkBase64 | npx wrangler secret put LICENSE_PRIVATE_JWK_B64
   Remove-Variable jwkBase64, jwkPath
   ```

   The public checkout values in `wrangler.toml` are already set to the live
   ApplyLore Pro price ID, `$29/12-month` USD configuration, public support
   mailbox and site URL. Change these public product values only if the product
   changes. `PADDLE_API_BASE` defaults to `https://api.paddle.com`; use
   `https://sandbox-api.paddle.com` only in a separate sandbox deployment with
   the sandbox price/key.

5. Deploy:

   ```powershell
   npx wrangler deploy
   ```

   Note the printed `https://applylore-license-fulfillment.<your-subdomain>.workers.dev`
   URL.

6. In Paddle go to **Events → Notifications → New destination**. Choose URL,
   set the destination to:

   ```text
   https://applylore-license-fulfillment.<your-subdomain>.workers.dev/paddle/webhook
   ```

   Subscribe to **`transaction.completed`** only, use the platform/live traffic
   source, save, and copy the endpoint secret key into
   `PADDLE_WEBHOOK_SECRET`. Cloudflare picks up a rotated secret without a
   rebuild.

7. Check readiness:

   ```powershell
   Invoke-WebRequest https://applylore-license-fulfillment.<your-subdomain>.workers.dev/health |
     Select-Object StatusCode, Content
   ```

   It must return HTTP 200 with `{"ok":true,...}`. A 503 means a required
   configuration value, secret or the D1 binding is missing.

## Post-deploy verification

Use a low-value real purchase after Paddle has approved the site and the live
checkout works, then check the delivery row:

```powershell
npx wrangler d1 execute applylore-license --remote --command `
  "SELECT transaction_id, status, attempts, error_code, sent_at FROM fulfillments ORDER BY created_at DESC LIMIT 20;"
```

- `sent` means the license email was accepted by Resend and the temporary
  license token was cleared from D1.
- `failed` means automatic delivery stopped (permanent error or maximum
  attempts). Inspect the error code, fix the cause, then requeue the row.
- `pending` with a future `next_attempt_at` is waiting for the cron retry.
- `processing` with an old `lease_until` is picked up automatically by the
  next cron after the lease expires.

Paddle's webhook simulator can test the signature path, but events that point
at a customer that does not exist in the configured Paddle account will stop
at the customer lookup. Use a separate sandbox deployment or a real low-value
live purchase for a full end-to-end test. Refund the test purchase separately.

### Requeue a failed delivery

After fixing the cause (verified sender, API key, Resend account, etc.), reset
only that transaction:

```powershell
npx wrangler d1 execute applylore-license --remote --command `
  "UPDATE fulfillments SET status='pending', attempts=0, error_code=NULL, lease_until=NULL, next_attempt_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE transaction_id='txn_...';"
```

The row keeps its existing `license_token` so the retry sends the same key.
The next cron sweep (within about a minute) retries it. If the customer's
email was wrong in Paddle, correct it in Paddle before requeueing.

### Manual fallback

The offline issuer remains available:

```powershell
$env:APPLYLORE_LICENSE_PRIVATE_KEY_FILE = "<path-to-license-issuer.jwk.json>"
node scripts\issue-license.mjs --sub "<paddle-transaction-id>" --days 365
```

Use your local restricted path in place of the sample value above. If the
automated row is still pending, stop it before sending a manually issued key,
otherwise the buyer may receive two valid keys for one purchase:

```powershell
npx wrangler d1 execute applylore-license --remote --command `
  "UPDATE fulfillments SET status='failed', error_code='manual_issue', license_token=NULL, lease_until=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE transaction_id='txn_...';"
```

Do not put the buyer's email in `--sub`.

## Operational notes

- The cron trigger is defined in `wrangler.toml` and is required for retries
  and recovery. Check **Workers → Triggers** and Paddle **Events →
  Notifications** logs after deployment.
- The Worker returns `401` for a missing/bad signature, `400` for a malformed
  event, `413` for oversized bodies, `500` when enqueueing fails and `200` for
  an accepted or ignored event. Paddle retries non-2xx responses; our D1 queue
  retries after a `200`.
- Do not log the buyer email, license token, API keys or raw webhook bodies.
  The service logs only event/error codes and opaque transaction IDs.
- Rotate the Paddle API key, Resend key, webhook endpoint secret and issuer key
  using `wrangler secret put`. Rotating the issuer key invalidates only future
  issuance unless the public key in the extension is also changed.
- Avoid changing `EMAIL_FROM`, `SUPPORT_EMAIL`, `SITE_URL` or the license term
  while a delivery is retrying. The stored token stays the same, and keeping
  the rendered email identical lets Resend's idempotency key work as intended.
- Before enabling this service for customers, confirm the published privacy
  policy's naming of the hosting/email processors (Cloudflare and Resend) and
  its retained delivery fields, and execute the processor agreements. Update
  the checkout/thanks wording from the manual "within one business day" target
  if immediate automated delivery is now promised.
- `pnpm fulfillment:test` runs the signature, queue, idempotency, retry,
  permanent-failure, health and license-verification tests. The tests use an
  ephemeral SQLite database and test ECDSA/HMAC keys; no real mailbox or Paddle
  account is contacted.
