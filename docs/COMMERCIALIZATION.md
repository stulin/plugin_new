# Commercial model and launch runbook

## Positioning

ApplyLore is the review-first, encrypted local vault for job applications. The
free product must stay genuinely useful: the full manual-review autofill flow
and the encrypted vault are not paywalled. The first paid benefit is the
unlimited local Answer Library (free is limited to three saved answers), with
room to add regional application packs and coach/workforce seat packs later.

Privacy is a wedge, not a moat. Competitors already claim local-only filling.
The defensible assets to build are:

- a verifiable encrypted vault with open source and reproducible release checks;
- depth on Workday and common screening questions;
- a brand and support experience that privacy-sensitive applicants trust;
- distribution through the Chrome Web Store listing, GitHub and word of mouth.

## Recommended first offer

- Free: encrypted local vault, contact/history autofill, three saved answers.
- Pro: unlimited saved answers, offline activation, no account required.
- Suggested launch test: one-time **$29 USD for a 12-month license**, with no
  auto-renewal; test a separate **$19 USD renewal** later. Do not call it
  "lifetime" unless the owner deliberately funds indefinite maintenance.
- Avoid a recurring subscription at launch. It adds renewal/cancellation and
  consumer-law complexity without proving willingness to pay.
- Never advertise "zero legal risk", "100% accurate", "works on every field" or
  any unverified "first/only" claim.

The final price is an owner decision. Show it at checkout and in the listing
exactly as charged.

## Merchant of record

Use a merchant of record (MoR) for the first international sales so that the
provider can handle sales tax/VAT, card data, invoices, chargebacks and refunds.

- **Paddle.com Market Ltd is the selected merchant of record**: 5% + $0.50 per
  checkout, merchant-of-record treatment, and support for software vendors in
  many countries. Business identity and approval are required.
- **Gumroad** is a simpler fallback but generally charges 10% + $0.50 directly
  (and more through Discover), which is expensive at a $29 price.
- **Lemon Squeezy** should not be selected for a new launch: new sign-ups were
  closed on 16 November 2026 and processing is scheduled to end on 31 March
  2027.
- Plain Stripe is not a merchant of record; the operator would remain
  responsible for VAT/sales tax and merchant obligations.

Paddle does not provide the offline signed keys used by ApplyLore. The first
fulfilment can be manual: seller receives the Paddle sale notification, issues a
signed token with the offline issuer script, and emails it to the buyer. Later,
automate that step with a small fulfilment service controlled by the operator.
Any such service and the checkout provider are data processors/controllers and
must be added to the privacy policy and processor agreements before launch.

## Building with a real checkout link

The Buy Pro button is only shown when a checkout URL is injected at build time.
The checkout URL must be `https://`; a private support email may also be
injected and appears on the Pro screen as a `mailto:` link.

```powershell
$env:APPLYLORE_CHECKOUT_URL = "https://your-checkout-url.example/pro"
$env:APPLYLORE_SUPPORT_EMAIL = "support@your-domain.example"
pnpm release
```

The extension opens our own Paddle.js checkout page. The URL is embedded at
build time; the extension does not load third-party checkout scripts. Clicking
the button opens the external page with `noopener,noreferrer`, and that page
initializes Paddle.js with the live client-side token and opens Checkout for
the configured price ID.

If the variables are empty, the build succeeds for development and the Buy
button/support line are hidden. That build is not a monetised store candidate.
Do not submit it as one.

## Current live configuration

- Merchant of record: **Paddle.com Market Ltd**
- Product: `ApplyLore Pro`
- Price: **USD 29.00**, one-time, 12-month license, no auto-renewal
- Live Price ID: `pri_01mbam5xqh26hjyzeje8d2k5af`
- Checkout page: `https://stulin.github.io/plugin_new/checkout.html`
- Success page: `https://stulin.github.io/plugin_new/thanks.html`
- Support / privacy mailbox: `5linruihao@gmail.com`
- Extension build config: `config/commerce.live.json`
- Paddle.js page source: `docs/checkout.html` + `docs/checkout.js`

Build and verify the final live package with:

```bash
pnpm release:live
```

This command reads `config/commerce.live.json`, injects the checkout URL and
support email into the extension, runs the release checks and verifies that both
values reached the built bundle. It does not use the sample values.

The checkout page itself needs Paddle to approve the domain and a matching
default payment link. The owner must add the site under **Paddle → My account →
Settings → Website approval** and set **Checkout → Checkout settings → Default
payment link** to the checkout page once the domain is approved.

### License fulfilment at launch

Paddle does not generate ApplyLore's offline license keys. For the first launch,
the seller must monitor Paddle transactions, issue the signed token with
`scripts/issue-license.mjs`, and email it to the address used at checkout,
normally within one business day. The checkout success page states this delivery
target. Before scaling, implement a `transaction.completed` webhook/email
fulfilment service and update the privacy/processor documentation.

## Development and test samples

While the operator has not yet created a merchant account, use the reserved
test values below for UI and automated-test coverage:

| Build input | Sample value |
|---|---|
| Checkout URL | `https://checkout.example.com/applylore-pro` |
| Private support email | `support@example.com` |

Build the sample UI with:

```bash
pnpm build:sample
```

The E2E suite builds with `AUTOFILL_TEST_HOOKS=1` and the sample commerce values,
checks that the Buy Pro button is visible, checks the support `mailto:` link and
opens the external checkout page. These values are deliberately non-routable
reserved names. The production builder rejects `example.com`/`example.test`
commerce values unless the sample mode is explicitly active, and
`scripts/verify-dist.mjs` rejects a store release containing
`checkout.example.com` or `support@example.com`. `pnpm release` forces the
production path and rebuilds clean. Never submit a `build:sample` directory or
ZIP.

The live release uses the values in `config/commerce.live.json`, not these
samples. The sample build remains useful for local UI tests only.

## Issuing offline license keys

Generate the issuer key pair once with an ECDSA P-256 key. Only the public
`x`/`y` key belongs in `src/shared/license.ts`
(`PRODUCTION_PUBLIC_KEY`). Keep the private JWK outside the repository, in a
password manager or restricted secrets directory, and never paste it into an
issue, commit or extension file.

The current workstation has the issuer material under
`G:\dsp_workSpace\_secrets\plugin_new-license\`; the private file is intentionally
not in `plugin_new`. Back it up securely. If it is lost, existing keys remain
valid but new keys require a public-key rotation and extension update.

Example on Windows:

```powershell
$node = "C:\Users\lrh\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$env:APPLYLORE_LICENSE_PRIVATE_KEY_FILE = "G:\dsp_workSpace\_secrets\plugin_new-license\license-issuer.jwk.json"
& $node scripts\issue-license.mjs --sub "order-2026-0001" --days 365
```

The command prints one signed token to stdout and a non-secret summary to
stderr. Store the mapping from order ID to purchaser outside the extension.
Do not put the buyer's email in `--sub`; use an opaque order/license ID.

Useful variants:

- `--lifetime` issues a token with no expiry (use only with a deliberate
  lifetime commercial promise and funded maintenance);
- `--now <unix-seconds>` is for deterministic test fixtures, not normal sales;
- a license with `exp` expires in the extension and Pro features fall back to
  the free three-answer limit until a new token is activated.

The token is `AL1.<base64url payload>.<base64url signature>`. The payload contains
only plan, opaque license ID, issued/expiry timestamps and a random identifier.
No buyer email or profile data is embedded in the key.

## Order and support flow at launch

1. Customer buys Pro through the external MoR checkout.
2. Seller records opaque order ID, product term and purchaser email in the MoR
   dashboard (do not copy payment-card details).
3. Seller issues the signed token with `scripts/issue-license.mjs`.
4. Seller emails the token and short activation instructions.
5. Customer opens Pro tab, pastes the token and activates it offline.
6. Refund/privacy/support requests go through the seller's private channel;
   the public GitHub tracker is only for non-personal issue reports.

The Chrome Web Store Developer Agreement expects paid-product support within
three business days (and 24 hours for urgent Google concerns). The public
GitHub tracker is not a private support mailbox; a dedicated seller email/help
desk is recommended before the first paid sale.

## Store listing language and payment disclosures

Keep these facts visible in the listing, checkout and terms:

- the core extension is free, while Pro is an optional paid license;
- the price, currency, taxes and license term are shown before purchase;
- Google is not the seller; the MoR is identified at checkout;
- Pro licenses do not renew automatically;
- a 30-day refund promise and statutory consumer rights are stated;
- the extension does not receive or store card data, and the MoR/privacy notice
  explains its transaction data.

## First 90-day launch sequence

1. Finish owner actions in `docs/legal/COMPLIANCE_REVIEW.md`: formal trademark
   knockout/clearance, business entity/tax setup, EU/UK representative decision,
   private support email, merchant account and refund mailbox.
2. Run `pnpm test:all`, `pnpm release`, and verify the SHA-256 manifest.
3. Upload the ZIP to Chrome Web Store, complete privacy fields from
   `store/privacy-practices.md`, submit and wait for review.
4. Publish the landing page/privacy URLs (GitHub Pages in this repo) and verify
   them from a logged-out browser.
5. Set the real MoR checkout URL and rebuild/release before advertising Pro.
6. Seed with a small number of privacy-sensitive job seekers, collect support
   issues and measure Pro conversion; do not buy reviews or use misleading
   install prompts.
7. Only after real-candidate testing and legal sign-off, advertise platform
   compatibility in paid acquisition.

## Metrics that matter

- activation: install → vault created → first successful fill;
- review quality: suggestions filled vs manually corrected;
- help burden: unresolved fields and support requests per 100 fills;
- Pro conversion per active user and refund rate;
- privacy incidents: must remain zero; report and remediate if not.
