# Architecture

## Runtime pieces

### Background service worker

`src/background.ts` enables opening the side panel from the toolbar action. It
owns no application data and makes no network requests. It guards older Chrome
builds where `chrome.sidePanel.setPanelBehavior` may be missing or throw
synchronously. The manifest requires Chrome 114 (the Side Panel API floor).

### Content script

`src/content.ts` runs only on the six declared host patterns:

- `*.myworkdayjobs.com`, `*.myworkdaysite.com`
- `boards.greenhouse.io`, `job-boards.greenhouse.io`
- `jobs.lever.co`
- `jobs.ashbyhq.com`

It keeps scanned element references in memory for the current page generation.
A rescan clears prior references; a fill using an old ref returns `stale` instead
of touching the wrong element. Runtime messages are accepted only from the same
extension ID, and fill payloads are validated by `content/protocol.ts` (bounded
array, non-empty string refs and bounded string values). Async fill handling
always responds with a stable result and never reflects raw exception text.

`src/content/scanner.ts` discovers inputs, selects, textareas, contenteditable
regions, native radio groups and ARIA/button combobox triggers, recursively
including open shadow roots. It
collects accessible labels, autocomplete tokens and automation/context hints. It
walks ancestors for hidden/aria-hidden/opacity/display/visibility state and
checks geometry to avoid invisible honeypots. Radio groups are keyed by root,
form identity and name so separate forms/shadow roots do not collide. For
Workday it derives a repeating-row scope from
`data-automation-id="workExperience-N"` or `education-N`.

`src/content/filler.ts` writes values without submitting anything. Text inputs
use the native prototype value setter and dispatch `input`/`change` events so
React-style controlled inputs observe the change, then verify the value was
accepted. Native selects and radio groups choose the closest unique option.
Constrained date/month/number-style pickers and rich editors that cannot be
written safely return an explicit unsupported result. Detached or changed radio
groups are reported stale. Accessible comboboxes are opened through their
trigger, `aria-controls`/`aria-owns` listboxes are inspected for visible enabled
options, the best unique option is activated and the resulting trigger/input
value is verified; no-option and unverifiable outcomes never claim success.

### Side panel

`src/sidepanel/main.ts` is the review studio. It:

1. shows an in-product local-processing notice and requires affirmative consent
   before creating the encrypted vault;
2. resolves the active tab before every scan/fill, revalidates it for fill and
   invalidates the queue on tab switch/navigation (the `?tab=` override exists
   only in the test-hook build compiled by `scripts/e2e-extension.mjs`);
3. asks the content script for a scan, runs the deterministic matcher and
   renders a review studio with a Scan → Review → Apply rail, readiness ring,
   review-lane filters and Recommended/Clear shortcuts;
4. sends only checked fields with non-empty values to the current page;
5. keeps sensitive and existing-value fields unchecked and blocks protected
   relationship/legal/identity contexts;
6. stores the profile and saved answers in an encrypted vault;
7. verifies an optional signed Pro license offline and enforces the free
   three-saved-answer limit.

Profile editing, JSON import/export and clearing are local. JSON import is capped
at 256 KB, requires schema version 2 and a `.json` file, validates shape, caps
rows/lengths, strips control/bidi characters and asks before replacing the
current vault. Plaintext export warns the user, omits work-authorization answers
and never writes an unencrypted backup automatically.

## Shared modules

- `src/shared/profile.ts`: defensive normalization, bounded arrays/text and
  empty profile defaults. Voluntary self-identification is intentionally absent.
- `src/shared/matcher.ts`: builds standard and saved-answer candidates, scores
  field signals, enforces row scope, sensitivity, negative context guards and
  auto-selection eligibility. Saved answers are subordinate to standard profile
  candidates on equal scores; work-authorization and pay-related custom answers
  stay review-required; protected fields never match.
- `src/shared/vault.ts`: PBKDF2-SHA256 + AES-256-GCM local vault. Creates,
  unlocks, reopens with a session key and reseals with a fresh IV; validates
  record shape before decryption.
- `src/shared/license.ts`: verifies ECDSA P-256 signed license tokens with the
  embedded public key; handles expiry/invalid states without network access.
- `src/shared/types.ts`: message and model contracts.
- `src/content/protocol.ts`: bounds and validates fill requests.

## Matching model

Signals are weighted by specificity: `autocomplete` and explicit automation IDs
rank above labels/ARIA, while context hints are weaker and constrained by
repeating-row scope. Partial token overlaps require the first token of the
variant to match. Auto-selection requires high confidence, a clear margin, no
existing value, no sensitivity and an explicit/whole-label or row-scoped signal.
Fields with relationship, citizenship/birth, date-of-birth, government-ID,
self-identification, terms/consent/signature or screening contexts are blocked
before candidate ranking. Saved answers are a distinct candidate channel and are
counted toward the free three-answer limit.

Sensitive work authorization is deliberately never default-selected. It
requires an explicit user check even when a value exists in the profile.

## Testing strategy

- Pure matcher tests cover contact fields, date context, repeated rows,
  sensitive fields, existing values, false-positive resistance, family/legal
  negative contexts, saved answers and free-limit behaviour.
- Node WebCrypto tests cover vault encryption/unlocking/resealing and P-256
  license verification/expiry/tamper resistance.
- jsdom tests cover scanner behaviour (labels, hidden ancestors, shadow roots,
  radio-group form scoping, Workday context), fillers (native events, selects,
  checkboxes, radios, accessible comboboxes/typeaheads, contenteditable,
  constrained/rejected fields, stale refs and radio groups) and content
  protocol validation.
- `scripts/e2e-extension.mjs` loads a test-hook build in Chromium and runs the
  real first-run vault setup, profile import, scan, saved-answer fill through
  an accessible combobox, native field fill, sensitive-field protection,
  sample-commerce CTA checks, stale/unsupported checks and no-submit assertion
  through the actual side-panel message path at a 380px viewport.
- `tests/provenance.test.ts` and `scripts/verify-dist.mjs` enforce the source
  and clean-release gates described in `DIFFERENTIATION.md`.

## Release flow

`pnpm release` runs a clean production build, `verify-dist` and
`scripts/package-release.mjs`. The package script writes a ZIP with a timestamp
pinned by `config/release.json` (and checks that its version matches
`package.json`) plus a SHA-256 manifest, containing only the runtime dist files.
`SOURCE_DATE_EPOCH` can override the timestamp for independent reproduction.
Test-hook code and `?tab=` support are compiled out by the default build. The environment
variable `APPLYLORE_CHECKOUT_URL` opts in to showing the external Buy Pro button;
it is not a runtime network call. `APPLYLORE_SUPPORT_EMAIL` optionally adds a
`mailto:` support line on the Pro screen. `pnpm build:sample` uses reserved
`checkout.example.com` and `support@example.com` values only for development;
the release checker rejects those strings and the production builder rejects
sample commerce settings outside the test mode.

## Storefront and checkout

`docs/checkout.html` and `docs/checkout.js` are hosted by GitHub Pages, outside
the extension package. The page loads Paddle.js from Paddle's official CDN,
initializes it with the public live client-side token, and opens an overlay
checkout for the public live price ID. The extension only opens this page in a
new tab with `noopener,noreferrer`; it does not bundle Paddle.js or make a
network request. `docs/thanks.html`, `docs/refund.html` and the policy pages
support the post-purchase and Paddle-verification flow. `config/commerce.live.json`
contains the public checkout URL and support email used by `pnpm release:live`;
the live client-side token and price ID live in the public checkout script.

The brand landing page at `https://stulin.github.io/` is served from the separate
public repository `stulin/stulin.github.io`. GitHub Pages project sites only
occupy their repository path (`/plugin_new/`), so the root required for Paddle
website verification needs this separate user-site repository. The root page is
static, links to the pricing, checkout and policy pages under `/plugin_new/`,
and has its own copy of the icon, screenshots and stylesheet.

## License-fulfilment service

`services/fulfillment/` is an optional Cloudflare Worker and D1 service outside
the extension package, built with
`pnpm fulfillment:build`. It is not part of the Chrome ZIP and has no access to
the vault. A Paddle `transaction.completed` webhook is accepted only after HMAC
verification of the raw body and only when the transaction contains the live
price ID. The webhook inserts a transaction-keyed D1 row and returns
immediately; Paddle gives an endpoint five seconds to respond.

The same Worker processes the row in a background task and through a
once-per-minute cron trigger. Processing fetches the buyer address from
Paddle's customer API, signs the same offline P-256 license format used by the
extension, emails it through Resend, and records the result. Retries use the
stored token and a transaction-derived Resend idempotency key; transient
failures use capped exponential backoff. The D1 row contains opaque Paddle IDs,
delivery metadata and (until the email is accepted) the temporary license key,
but not the buyer email. Manual issuance with `scripts/issue-license.mjs`
remains the fallback.

See [`services/fulfillment/README.md`](../services/fulfillment/README.md) for
the deployment, secret, Paddle-notification, verification and requeue runbook.
The service is implemented and tested in the repository but is not active
until the owner deploys it with their own Cloudflare, Resend and Paddle
credentials.

## Extension points

1. Broaden accessible combobox coverage with first-party observations of
   bespoke non-ARIA/typeahead widgets; keep the conservative unsupported result.
2. Add controlled repeat-row creation with explicit Add Another detection and
   post-rendering rescan.
3. Add local PDF/DOCX résumé import and native file attachment.
4. Add offline regional rule packs only after live ATS validation and a legal
   review of each market.
