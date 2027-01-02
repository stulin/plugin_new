# ApplyLore (`plugin_new`)

ApplyLore is a local-first Chrome Manifest V3 extension that fills job
application forms from an encrypted vault on the user's device. It is built for
careful applicants: every fill is user-initiated, high-confidence standard
matches are suggestions, sensitive/uncertain/existing values start unchecked,
and the extension never clicks Continue or Submit.

This repository is an **original clean-room implementation** written from
scratch for `stulin/plugin_new`. It contains no code, selectors, rules,
configuration, fixtures or branding copied from `17nbist/jobApplier`, Simplify
Copilot or any other job-autofill extension.

## Status

- Development branch: `20261229`
- Version: `1.1.0` (store candidate with the live Paddle checkout page and
  private support email integrated)
- License: MIT (see [`LICENSE`](LICENSE))
- Current release candidate: [ApplyLore v1.1.0](https://github.com/stulin/plugin_new/releases/tag/v1.1.0)
  · ZIP SHA-256 `2066b7ba6ed7ba6754e452418fe9cbd330e878f5a5292a96a602ee7bd4ed4ad4`
- Public landing page: [stulin.github.io](https://stulin.github.io/)
  (source: [stulin/stulin.github.io](https://github.com/stulin/stulin.github.io))
- Paddle: website approval passed and the default payment link is set; live
  Checkout remains disabled until account onboarding/verification is complete.
- Store packet: [`store/listing.md`](store/listing.md)
- Compliance review: [`docs/legal/COMPLIANCE_REVIEW.md`](docs/legal/COMPLIANCE_REVIEW.md)
- Commercial runbook: [`docs/COMMERCIALIZATION.md`](docs/COMMERCIALIZATION.md)
- License fulfilment service: [`services/fulfillment/README.md`](services/fulfillment/README.md)

The code, release package and store graphics are locally verifiable. Account
holder actions still required before publication are listed in the compliance
review and the store submission checklist.

## What is different

- **Encrypted local vault, not a cloud profile.** The user creates a passphrase;
  the profile and saved answers are encrypted with AES-256-GCM using a key
  derived with PBKDF2-HMAC-SHA256 (600,000 iterations, random salt). The
  passphrase is never stored. A derived session key is kept only in Chrome's
  in-memory `storage.session` during the browser session.
- **Review studio, not auto-apply.** Scan → Review → Apply rail, live readiness
  ring, review lanes, confidence bars, editable values, `Ctrl/Cmd + Enter` fill
  and contextual Workday date titles.
- **Saved answers.** Users can define their own recurring screening answers.
  Free includes three; an optional offline-verified Pro license removes the
  limit. Pro verification uses an embedded P-256 public key and does not require
  an account or network connection.
- **Narrow, inspectable extension architecture.** No account, analytics,
  telemetry, remote code, external fonts, AI/API calls or runtime npm packages.
  Profile data never leaves the extension; the separately deployed optional
  license-fulfilment Worker only handles a paid order's transaction/customer
  identifiers and delivery email. No automatic Submit/Continue and no
  CAPTCHA/login bypass.
- **Automated provenance and release guards.** Source tests and the release
  checker reject risky upstream identifiers, extra permissions, broadened host
  matches, third-party runtime imports, network APIs, remote assets and
  test-only build hooks in the production package.

## What works

- Local profile editor for contact details, work authorization, work history,
  education, skills, languages and saved answers
- First-run local-processing notice with explicit consent, then vault creation;
  returning users unlock with their passphrase
- Profile JSON import/validation and export (plaintext export warns and omits
  work-authorization answers), plus local clearing/reset
- Scoped content scripts on six host patterns across Workday, Greenhouse,
  Lever and Ashby application pages
- Side-panel scanning, editable suggestions, review checkboxes and per-field
  fill reports
- Deterministic weighted matching from labels, ARIA attributes, `name`, `id`,
  `autocomplete`, placeholders and contextual hints
- Workday row-scoped matching for repeating work and education entries plus
  month/year date context
- Fill support for text inputs, textareas, native selects, checkboxes, native
  radio groups, accessible ARIA/button comboboxes and simple contenteditable
  controls; unsupported/constrained controls and page-rejected values are
  reported honestly
- Active-tab revalidation before scan/fill; switching or navigating tabs
  invalidates the review queue
- Sensitive work-authorization fields are suggested only from the saved profile
  and never auto-selected; voluntary self-identification (gender, race,
  veteran, disability, LGBTQ+) is not stored or offered
- Relationship, citizenship/birth, government-identifier, consent, signature,
  terms, self-identification and existing-value fields are excluded from
  automatic matching
- No automatic Submit/Continue and no LinkedIn Easy-Apply behaviour

## Deliberately not implemented yet

- File upload from the extension; PDF/Word résumé import and file attachment
- Bespoke non-ARIA custom dropdown widgets and complex typeahead frameworks
- Automatic "Add Another" repeating rows and automatic multi-step advance
- Multiple profiles or profile sync
- Remote rules, analytics or any developer server

The current version reports unsupported controls instead of pretending they
were filled. Treat the platform compatibility claims as limited to the tested
synthetic fixture and user-observed pages until authorised live validation is
recorded.

## Development

Requirements: Node.js 24+ (the fulfilment tests use the built-in `node:sqlite`
module) and pnpm on `PATH`.

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm test:all
pnpm release
```

- `pnpm test`: Vitest unit tests for profile normalization, vault encryption,
  licenses, matching, scanning, protocol validation, filling and Paddle
  fulfillment.
- `pnpm test:e2e`: builds a test-hook variant, loads `dist/` into Chromium via
  Playwright and exercises vault creation, import, scan, saved answers, fill,
  accessible combobox selection, sensitive-field protection, sample commerce
  CTAs and no-submit behaviour against an original synthetic Workday-style
  fixture. It also captures store-source screenshots.
- `pnpm test:all`: typecheck + unit tests + fulfilment bundle + E2E.
- `pnpm release`: clean production build (no test hooks), release checks and a
  store ZIP under `release/` with a SHA-256 file and manifest. The ZIP source
  timestamp is pinned in `config/release.json`; rebuilding the same version
  produces the same bytes and hash.
- `pnpm release:live`: the final live-commerce build using
  `config/commerce.live.json`; embeds the checkout page URL and private support
  email and verifies that both reached the bundle.
- `pnpm fulfillment:test`: tests the optional license-delivery Worker against an
  ephemeral SQLite database.
- `pnpm fulfillment:build`: bundles the optional Worker to the gitignored
  `services/fulfillment/dist/worker.js`.
- `pnpm verify:dist`: checks the built runtime file set, manifest, permissions
  and absence of remote/network code. Run it after `pnpm build`.

To try the extension manually:

1. Run `pnpm build`.
2. Open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**.
3. Select this repository's `dist/` folder.
4. Create a vault passphrase, fill/import a profile, open a supported
   application page, scan, review and fill.

### Monetised build

The live checkout settings are stored in `config/commerce.live.json`. The live
Paddle client-side token and price ID are in `docs/checkout.js`; both are
frontend identifiers designed to be public. The final release is:

```bash
pnpm release:live
```

The extension never loads third-party checkout scripts; it opens the URL in a
separate page (`https://stulin.github.io/plugin_new/checkout.html`), which loads
Paddle.js. The checkout page is not part of the Chrome extension package. See
[`docs/COMMERCIALIZATION.md`](docs/COMMERCIALIZATION.md) for Paddle/MoR notes,
the price/license configuration and the offline license issuer.

The v1.1.0 release timestamp is pinned in `config/release.json`, matching the
published ZIP's `2066b7ba…d4ed4ad4` SHA-256. Update that version/epoch pair when
cutting a new extension release so `pnpm release:live` remains reproducible.

For UI/development testing without a merchant account, use:

```bash
pnpm build:sample
```

This injects the reserved test values `https://checkout.example.com/applylore-pro`
and `support@example.com`. The sample build is for local tests only; the
production/release checks reject those values, and `pnpm release`/`pnpm
release:live` rebuild clean packages without sample commerce settings.

### Store graphics

After `pnpm test:e2e` has produced the raw UI captures in `tests/artifacts/`:

```bash
python scripts/generate_store_assets.py
```

This writes the 1280×800 screenshots, 440×280 promo tile and 1400×560 marquee
to [`store/assets/`](store/assets/). The source captures use only the synthetic
fixture and fictional profile data.

## Privacy and permissions

- Permissions: `storage` and `sidePanel` only; minimum Chrome 114.
- No fixed `host_permissions`; content scripts are declared for the six host
  patterns listed in `manifest.json` (Workday, Greenhouse, Lever, Ashby).
- No analytics, telemetry, remote scripts, external fonts, third-party runtime
  libraries or network APIs in the extension.
- Profile data is encrypted locally; no profile data is sent anywhere by this
  version. Checkout/payment data is handled only on the external merchant page.
- Voluntary self-identification is never stored or filled. Work authorization
  is optional, sensitive and never auto-selected.
- See [`docs/privacy.html`](docs/privacy.html) and [`docs/terms.html`](docs/terms.html)
  for the public policies intended for the GitHub Pages URLs.

## Architecture

```text
content script (declared ATS pages)
  scanner.ts -> ScannedField[] with refs
  filler.ts  <- refs + values -> framework-safe DOM writes
        |
        | chrome.runtime messages (validated/capped; sender checked)
        v
side panel
  shared/matcher.ts -> Suggestions from local profile + saved answers
  review UI -> only checked fields are sent back
  shared/vault.ts -> AES-GCM local vault
  shared/license.ts -> offline P-256 entitlement verification

background.js
  opens the side panel from the toolbar action
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for module boundaries and
known extension points, [`docs/DIFFERENTIATION.md`](docs/DIFFERENTIATION.md)
for the differentiation record, and [`docs/ROADMAP.md`](docs/ROADMAP.md) for
the next increments.

## Legal and risk note

This repository includes an internal compliance assessment, not a lawyer's legal
opinion. Before a commercial launch, the owner should obtain formal trademark
clearance for **ApplyLore**, counsel review of the privacy policy and sale terms,
merchant-of-record/company/tax setup and any required EU/UK/EEA representative.
No "zero legal risk" claim is made.

## License

MIT. The original license text is in [`LICENSE`](LICENSE). Runtime notices are
in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
