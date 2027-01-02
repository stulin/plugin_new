# Legal, Privacy and Chrome Web Store Compliance Review

**Project:** `stulin/plugin_new` (public brand **ApplyLore**; original working title "Job Autofill")
**Branch:** `20261229`
**Review date:** 29 December 2026
**Review type:** Internal product-compliance assessment for a pre-release Chrome
Manifest V3 extension
**Current candidate:** 1.1.0 (adds accessible ARIA/button combobox support,
the live Paddle.js checkout page, live Paddle price, a private support mailbox
and a tested optional licence-fulfilment Worker; Paddle domain approval and the
default payment link are complete, while Paddle account onboarding and
deployment of the fulfilment service remain owner actions)

> **Important limitation.** This is a diligent internal compliance and risk
> assessment, not a legal opinion, and it does not create an attorney-client
> relationship. It is based on the code and documents in this repository and
> on public official sources available on the review date. Laws, platform
> policies, tax rules and the commercial model can change. A qualified lawyer
> in the operator's jurisdiction and in the target markets should review the
> final brand, terms, privacy policy, merchant structure and any employment or
> consumer-law question before commercial launch.

## 1. Scope and product facts

The assessment covers:

- copyright, database, licence and provenance risk in the extension package;
- brand and trademark risk;
- Chrome Web Store developer-program, listing and privacy requirements;
- GDPR/UK GDPR, CCPA/CPRA and PIPEDA issues arising from local-only autofill;
- website/ATS automation terms and the boundary between user-assisted filling
  and prohibited automated access;
- payment, consumer-rights and tax structure for a paid Pro tier;
- security and privacy risks that affect users or store review.

The product facts assumed for this review are:

1. The extension runs only on Career-site application pages on the six declared
   Workday, Greenhouse, Lever and Ashby host patterns.
2. The user manually saves a profile; scanning and filling happen only after
   explicit user actions. The extension does not click Submit/Continue, does
   not bypass CAPTCHA or login, and does not mass-apply.
3. Profile data is kept in `chrome.storage.local` on the user's device. The
   current code contains no backend, analytics, telemetry, remote scripts,
   runtime dependencies, AI/LLM calls or data sale.
4. No login credentials, government identifiers, payment-card data or résumé
   files are currently requested or stored.
5. The current manifest requests `storage` and `sidePanel`, with no fixed
   `host_permissions`; content scripts are scoped to the declared ATS hosts.
6. The extension is distributed free through the Chrome Web Store. A paid Pro
   tier is planned but no merchant account or checkout URL exists yet.
7. The operator's legal identity, country of establishment and target launch
   countries are not yet recorded in the repository. The analysis below is
   conditional on that missing information.

## 2. Executive conclusion

**Initial review status: NOT READY. Remediation status in v1.0.0: technically
submission-ready, subject to the owner/counsel gates below.**

The clean-room provenance and narrow-permission choices are favourable, and
no remote-code, telemetry or credential-handling issue was found. The initial
review identified blocking issues in field-matching safety, tab targeting,
consent and data minimisation, packaging, public privacy disclosures and paid
tier design. The v1.0.0 candidate addresses these in code and release tooling;
owner/counsel actions for brand clearance, merchant/company setup, a private
support channel and any EU/UK representative remain necessary before launch.

| Area | Current risk | Main reason | Required direction |
|---|---|---|---|
| Copyright / provenance | Low–Medium | Original repo and icon, but provenance claims must stay enforceable | Keep provenance guard expanded; preserve clean-room record |
| Brand / trademark | Medium residual | Rebranded to ApplyLore; preliminary web search found no identical extension, but no formal clearance | Complete formal USPTO/EUIPO/UKIPO/Canadian knockout/full clearance and domain checks |
| ATS terms / automation | Medium | Some ATS/customer terms restrict automated access; compatibility may change | Keep user-triggered, review-first, no submit/Continue, no CAPTCHA bypass, no scraping; add limitations and no-affiliation wording |
| Chrome Web Store | Low–Medium | Public policy/terms, listing pack, assets and ZIP prepared; store account actions remain | Submit with the account holder and keep disclosures in sync |
| Privacy / GDPR | Medium | Self-identification storage removed; consent gate and AES-GCM vault implemented; owner/counsel must still review representative, merchant and support arrangements | Product/dashboard disclosures, processor terms and representative decisions |
| Security | Low | Initial matcher mis-assignment, tab targeting, message validation and fill-reporting findings were fixed and regression-tested | Keep provenance/release guards and periodic review |
| Payments / consumer | Medium | Paddle.com Market Ltd selected as MoR; website approval for `stulin.github.io` passed and the default payment link is set. Live Checkout currently returns `transaction_checkout_not_enabled`, which Paddle attributes to incomplete account onboarding. A tested D1/Worker fulfilment service is in the repository but not deployed. | Finish Paddle account onboarding/verification and payout setup; confirm legal-entity details and processor terms; deploy the service and run a real checkout test |
| Tax / international | Open | Operator residence and target markets unknown | Obtain accountant advice; choose MoR and registrations before selling |
| Accessibility | Low–Medium | Some ARIA/focus issues | Improve semantics, focus recovery and keyboard operation |

## 3. Copyright, licence and provenance

### 3.1 Findings

- The product was written from scratch after the prior `jobApplier` and
  `form-pilot` paths were rejected. The current repository has an original
  TypeScript implementation, original UI, generated icon and original synthetic
  Workday-style fixture.
- `tests/provenance.test.ts` already blocks obvious upstream identifiers,
  runtime dependencies and non-local imports. This is useful evidence of a
  clean-room process, but it is not a complete similarity or non-infringement
  search.
- Runtime code has no third-party JavaScript, fonts or images. Development
  tools are not shipped.
- The repository is MIT licensed. MIT permits copying, modification and
  redistribution, including commercial forks, provided copyright and licence
  notices are preserved. This is a **business-model** constraint on the paid
  Pro tier, not a block on selling the product. A customer can legally fork
  the MIT code and remove a client-side paywall. The paid offer therefore must
  be sold on convenience, brand, support, updates and legitimate licence
  administration, not on a promise that the source is secret.
- No contributor licence agreement or separate proprietary licence exists. Do
  not describe the Pro entitlement as making the source code proprietary.

### 3.2 Required controls

1. Expand the guard to assert an exact manifest allowlist and to scan the built
   `dist/` package, not only the source tree.
2. Require every new runtime dependency, copied selector set, fixture or asset
   to have a recorded source and licence.
3. Keep a dated release manifest/hash for every submitted ZIP.
4. Do not import the old `reference/` JSON or any Simplify/17nbist code or
   configuration. Treat unknown selectors as compatibility facts only when
   independently observed or documented.
5. For a future paid tier, either accept the MIT fork risk openly or obtain
   informed owner/legal direction on a separate proprietary Pro component or
   licence. Do not relicense existing MIT commits retroactively.

## 4. Brand, trademark and third-party references

### 4.1 The original working name and the rebrand

The original working name "Job Autofill" was descriptive of the service and is already used by multiple
live Chrome extensions with materially similar job-application autofill
descriptions. A preliminary web search on the review date found several
identical or near-identical listings. This creates a realistic risk of:

- source confusion or an objection from a prior user of a similar mark;
- weak or unprotectable rights in a merely descriptive phrase;
- difficulty acquiring a memorable domain and building a defensible business;
- Chrome Web Store listing ambiguity.

The v1.0.0 candidate therefore uses the coined brand **ApplyLore**. A preliminary
web search found no identical extension or product under that name, but a
preliminary search is not trademark clearance. The original descriptive title
must not be used as the final store brand.

### 4.2 Recommended direction

Choose a short, distinctive, coined brand and use a clear functional subtitle
in the listing, for example `[Brand] — Local job application autofill`.
Before launch:

1. Run a knockout and full trademark search in the USPTO, EUIPO, UKIPO and
   Canadian databases for the exact brand and close variants in software and
   recruitment classes.
2. Check domain and social handles.
3. Do not use Workday, Greenhouse, Lever, Ashby or any other third-party logo
   without permission; use word marks only for truthful compatibility.
4. Include a clear "not affiliated with or endorsed by" statement for ATS
   providers and employers.
5. Do not claim "works with every field", "100% success", "#1", "best" or
   other unsubstantiated superlatives.

### 4.3 Compatibility references

All named ATS products and employers remain the trademarks of their owners.
The extension's six host patterns are compatibility facts. Store copy and
screenshots must describe detected pages accurately and must not use third-party
logos, trade dress or implied endorsement.

## 5. Chrome Web Store requirements

Official sources reviewed: Chromium's Chrome Web Store Program Policies, Limited
Use policy, Extension Quality Guidelines and FAQ, User Data FAQ, listing /
privacy / publishing pages, and the Developer Agreement (links in section 10).

### 5.1 Findings that affect submission

- The store requires a public privacy-policy URL, a single-purpose description,
  permission justifications, a complete data-usage disclosure and appropriate
  screenshots/icon. The current repository does not yet contain a published URL
  or a complete dashboard-ready pack.
- Local-only processing still counts as handling user data for disclosure
  purposes. The Chrome guidance says a privacy policy is required even when data
  remains on-device, and says in-product prominent disclosure plus affirmative
  user consent is required before handling user data.
- The current UI does not present an install-time/in-product consent gate before
  a profile is saved or a page is scanned. This must be added.
- The manifest should declare `minimum_chrome_version: "114"` for the Side Panel
  API and guard the API call synchronously.
- The current source and docs claim more than the six host patterns deliver in
  places ("four ATS domains" is four vendors but six host patterns). Store copy
  must use the exact wording and exact list.
- Do not use remote code, eval, hidden scripts, keyword-stuffed metadata or
  misleading screenshots. The shipped package must be the unmodified build from
  a reviewable source commit.
- The extension handles data categories "Personally identifiable information"
  and (for reading page forms) "Website content"; the exact dashboard fields
  must be reconciled with the final privacy policy. Do not declare categories
  that the code does not handle, and do not omit ones it does.
- The developer account must be registered, 2-Step Verification enabled, and
  payment/support contact information kept current. These are owner actions and
  cannot be completed by this repository.

### 5.2 Listing and permission statements

Use this single-purpose statement:

> ApplyLore helps a person complete job-application forms on supported
> applicant-tracking-system pages by matching form fields to a profile the
> person saved in their own browser. The person reviews and fills fields
> explicitly; the extension does not submit applications or operate
> unattended.

Permission justifications should be specific:

- `storage`: saves the user's profile and local settings on their device.
- `sidePanel`: provides the in-browser review and fill interface.
- ATS content-script hosts: reads form labels/options and writes selected values
  only on the declared application host patterns, after a user action.

Do not state that data is "never handled"; state precisely that it is stored
locally and is not transmitted to the developer or third parties. The privacy
policy must include the Limited Use affirmative statement required by the policy.

## 6. Privacy and data-protection assessment

### 6.1 What is personal data

The initial profile contained names, contact details, address, employer and
education history, and self-identification/family-status-style fields. Under
GDPR/UK GDPR, information relating to an identifiable person is personal data;
some self-identification fields (for example racial/ethnic origin, disability
and sexual orientation) can be special-category data. The v1.0.0 implementation
removed all voluntary self-identification fields; the remaining profile holds
contact, employment/education history, optional work authorization and saved
answers. Labour-market data about a candidate is still personal data under the
GDPR. Local storage or a no-cloud architecture does not remove transparency and
data-minimisation duties.

### 6.2 Data-protection findings and decisions

The v1.0.0 implementation applies the product changes below. Owner/counsel
actions remain where the text refers to policies, providers or jurisdiction.

1. **Self-identification was removed from the product.** Do not persist or offer to
   fill gender, race/ethnicity, veteran, disability or LGBTQ+ answers. These are
   optional on many forms but create disproportionate special-category,
   discrimination and store-disclosure risk. Keep those page fields manual and
   visible to the user. Work authorization/sponsorship may remain as an
   explicitly sensitive, never-default-selected field if the owner wants that
   utility; it should remain optional and clearly explained.
2. **Obtain prior consent.** Before reading form fields or storing a profile,
   show a prominent, plain-language disclosure in the extension UI and require a
   clear affirmative action. Store a consent version, allow withdrawal by
   clearing data/uninstalling, and re-prompt if the policy changes.
3. **Data minimisation.** Keep only fields needed for autofill. Do not add
   résumé files, browsing history, tracking or analytics without a new review.
4. **No sale, sharing or advertising.** No data is currently transmitted. Future
   merchant/licence features must be documented separately and must not be used
   to send profile contents.
5. **Security at rest.** `chrome.storage.local` is not encrypted by default and
   may be readable by other software running as the same OS user. The Chrome
   user-data FAQ calls for secure handling and mentions encryption of stored
   data. The v1.0.0 product implements an AES-256-GCM vault with a user-held
   passphrase and PBKDF2-SHA256 key derivation. Obfuscation or a key stored next
   to ciphertext is not adequate encryption; this remains a security requirement
   for future changes.
6. **Transparency about local limitations.** Explain that the profile is not an
   online account, no recovery service exists, and the user must export/back up
   anything they need before clearing browser data. Do not promise "zero legal
   risk" or "100% private" in marketing.
7. **Children.** Do not direct the extension at children and state that it is
   for job seekers of working age. No child-directed data is intentionally
   handled.
8. **AI.** There is no AI/LLM decision-making in the current product. If AI is
   added, re-review the EU AI Act, automated-decision-making, profiling and
   international-transfer questions.

### 6.3 GDPR / UK GDPR position

- The operator is likely a controller for any processing it determines. Even
  local-only processing needs a lawful basis, transparency, data minimisation,
  storage limitation, integrity/confidentiality and user rights.
- Relying on consent for local processing is appropriate only if the consent is
  freely given, specific, informed, unambiguous and withdrawable. The product
  must work without optional sensitive data, and sensitive fields must never be
  preselected.
- Export and "Clear" must genuinely support access/portability and erasure.
  Users cannot be asked to send their profile to the developer for routine
  rights requests because the developer never holds it.
- If the operator targets EU/UK users from outside those regions, an EU
  representative (GDPR Article 27) and a UK representative may be required
  depending on the operator's establishment and activity. This is an
  owner/counsel decision before paid EU/UK marketing.
- A data-processing agreement is needed with any merchant, support or hosting
  provider that processes personal data for the operator. A merchant of record
  normally acts as an independent controller for checkout data; the privacy
  policy must say so.

### 6.4 CCPA/CPRA, PIPEDA and other consumer privacy laws

- If CCPA/CPRA thresholds are met, the policy must give the required notice at
  collection, describe categories of personal information, purposes, disclosure
  and retention, and honour applicable rights. The current design does not
  sell or share personal information and does not use it for cross-context
  behavioural advertising. Preserve that fact in code and contracts.
- Canada's PIPEDA applies to commercial activity and requires meaningful
  consent, limited collection/use/retention and access/correction. Keep the
  accountless, self-service model and publish a contact route.
- Other US state laws, Quebec Law 25 and sector-specific rules may apply as the
  customer base grows. Re-run a jurisdictional review before paid marketing in
  each new market.

## 7. Payments, sales terms and consumer protection

1. Chrome Web Store payments for new paid items are deprecated; the Developer
   Agreement says Google does not process, authenticate, record or pay taxes
   for developer-charged Products. The extension must not describe Google as
   the seller. A third-party checkout is permitted if it is clear the extension
   is an access point to the developer's paid service.
2. Use a merchant of record for international sales unless the owner has a
   legal entity and tax infrastructure to act as seller directly. MoR handles
   card data, VAT/sales tax, invoices and chargeback operations. The seller
   identity, terms, refund policy and support route must be conspicuous in the
   checkout and extension.
3. A one-time fixed-term or perpetual Pro licence is materially simpler than a
   recurring subscription: no auto-renewal/cancellation dark-pattern rules,
   fewer post-sale obligations and easier offline verification. The current
   implementation supports signed fixed-term or lifetime tokens and does not
   auto-renew. Do not add subscriptions without new consumer-law review.
4. Publish terms of sale before checkout, state the price/currency/taxes,
   delivery (licence code/activation), refund and support policy, and identify
   the seller (not Google). Keep the CWS Developer Agreement's paid-product
   support standard in mind: respond within three business days, and within
   24 hours for urgent concerns raised by Google.
5. For EU/UK digital purchases, consumer withdrawal rights and the digital-
   content exception require careful checkout consent/acknowledgement wording.
   Have the MoR's clickwrap reviewed by counsel; do not hide or waive mandatory
   rights.
6. Never collect or log card data in the extension, support messages or
   analytics. If a payment link is opened, it is a separate site transaction
   and must be disclosed in the privacy policy.
7. Tax and business registration for the operator's own income remain the
   owner's/accountant's responsibility; a MoR does not eliminate income-tax
   filing duties.

## 8. ATS / website terms and automation boundary

The extension is user-triggered and review-first. It does not log in, solve
CAPTCHAs, scrape listings, crawl sites, submit forms or operate unattended. This
is the strongest defensible position for a user-assistance tool. However:

- Workday's Acceptable Use Policy and Greenhouse's user agreement contain
  restrictions on unauthorised scraping/automated access in their applicable
  contexts. Employer career sites and ATS providers may change terms and DOM.
- The product must never be marketed as bulk auto-apply, botting, bypassing
  application limits or getting "past" a site's controls.
- Keep content-script access limited to the declared hosts; do not add
  `<all_urls>`. Do not automate login, account creation, application review,
  attestations, terms acceptance, CAPTCHA or submission.
- Consider adding an in-product reminder that the user must be authorised to
  use the site and must review every filled value; do not imply endorsement by
  Workday, Greenhouse, Lever, Ashby or any employer.
- A written opinion on each ATS's terms is outside this internal review. Before
  making platform-specific compatibility claims in paid advertising, obtain
  counsel sign-off and re-check the current terms.

## 9. Security and product-safety audit (blocking items)

The independent code audit found the following before release:

- **H1 — false legal/family matches.** `"Country of Citizenship"` and
  `"Country of Birth"` can match residential country; `"Spouse First Name"` or
  `"Father's First Name"` can match first name; `"Previous Last Name"` can
  match last name. These may be auto-selected because they were not marked
  sensitive. Fix with negative context terms and stricter auto-selection, and
  add tests.
- **H2 — no privacy policy/consent and plaintext storage.** Add the store-ready
  policy, in-product consent, and either genuine at-rest encryption or a
  documented accepted risk with owner/counsel sign-off.
- **H3 — wrong-tab targeting.** The panel binds a tab ID once and can act on a
  previously active application after the user changes tabs. Resolve and
  revalidate the tab for every scan/fill, invalidate results on tab changes,
  and remove the unrestricted `?tab=` development shortcut from the shipped
  panel.
- **M1 — radio stale-reference safety.**
- **M2 — unvalidated runtime messages and possible hung "Filling..." state.**
- **M3 — unbounded/overwriting import and unconfirmed export of sensitive data.**
- **M4 — false "filled" reports for constrained inputs and contenteditable.**
- **M5 — missing minimum Chrome version and unguarded Side Panel API.**
- **L1–L3 — hidden/honeypot ancestor detection, overbroad provenance claims and
  accessibility/focus issues.**

The v1.0.0 candidate closes the High and Medium findings with the fixes and
regression tests tracked in section 11. The summary below is the historical
audit list; re-run the full suite and review any future change that touches
these modules. Owner/counsel approval of the remaining gates in section 11 is
still required before paid submission.

## 10. Sources

All links were accessed 29 December 2026.

### Chrome Web Store / Chrome

- Chrome Web Store Program Policies (last updated 2025-05-22):
  https://developer.chrome.com/docs/webstore/program-policies/policies
- Limited Use:
  https://developer.chrome.com/docs/webstore/program-policies/limited-use
- Extensions Quality Guidelines and FAQ:
  https://developer.chrome.com/docs/webstore/program-policies/quality-guidelines
  https://developer.chrome.com/docs/webstore/program-policies/quality-guidelines-faq
- User Data FAQ (local-only disclosure, consent, encryption, minimum permissions):
  https://developer.chrome.com/docs/webstore/program-policies/user-data-faq
- Privacy fields:
  https://developer.chrome.com/docs/webstore/cws-dashboard-privacy
- Store listing and graphic requirements:
  https://developer.chrome.com/docs/webstore/cws-dashboard-listing
  https://developer.chrome.com/docs/webstore/best-listing
- Publishing and account registration:
  https://developer.chrome.com/docs/webstore/publish
  https://developer.chrome.com/docs/webstore/register
- Developer Agreement:
  https://developer.chrome.com/docs/webstore/program-policies/terms
- Accepting Payment From Users:
  https://developer.chrome.com/docs/webstore/program-policies/accepting-payment
- Chrome Web Store payments deprecation:
  https://developer.chrome.com/docs/webstore/cws-payments-deprecation
- Content Security Policy / extension security:
  https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy
- Side Panel API:
  https://developer.chrome.com/docs/extensions/reference/api/sidePanel

### Privacy / consumer law

- GDPR (Regulation (EU) 2016/679), including Article 27 representatives:
  https://eur-lex.europa.eu/eli/reg/2016/679/oj
- UK ICO, data-protection principles:
  https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/data-protection-principles/
- California Attorney General, CCPA:
  https://oag.ca.gov/privacy/ccpa
- Office of the Privacy Commissioner of Canada, PIPEDA:
  https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/
- EU Consumer Rights Directive 2011/83/EU (distance contracts, digital content,
  withdrawal rights):
  https://eur-lex.europa.eu/eli/dir/2011/83/oj
- Chrome Web Store consumer refunds:
  https://support.google.com/chrome_webstore/answer/1060830

### Third-party terms (examples, not a legal conclusion)

- Workday Acceptable Use Policy:
  https://www.workday.com/content/dam/web/en-us/documents/legal/acceptable-use-policy.pdf
- Greenhouse MyGreenhouse User Agreement:
  https://my.greenhouse.io/users/agreement
- Ashby Customer Terms of Service:
  https://www.ashbyhq.com/resources/terms

## 11. Release remediation checklist

- [x] Choose and apply the distinctive brand **ApplyLore** in the product,
      manifest, store copy, assets and policies. The original "Job Autofill"
      wording remains only as a functional descriptor.
- [ ] Complete formal trademark clearance and domain/handle checks for
      ApplyLore before paid launch.
- [x] Remove self-identification storage and UI; update types, schema,
      migration, tests, privacy copy and store data disclosures.
- [x] Add first-run privacy disclosure and explicit consent before profile
      storage/scanning; add consent version and withdrawal path.
- [x] Implement AES-256-GCM + PBKDF2 local encryption at rest with a user-held
      passphrase and an in-memory session key.
- [x] Fix H1 false matches and add legal/family/citizenship/age/SSN/terms/
      signature negative tests. Never auto-select fields with relationship or
      legal context.
- [x] Fix H3 stale tab targeting, compile `?tab=` only in the test build, and
      revalidate active tab before every scan/fill.
- [x] Validate and cap content-script messages; ensure every async response.
- [x] Fix radio-group stale checks and group scoping.
- [x] Add import size, type, schema, row and string limits; require confirmation
      before replacing data; confirm before exporting sensitive fields.
- [x] Verify write results and return unsupported for month/date/number-style
      controls and complex editors; add unit tests.
- [x] Add `minimum_chrome_version: "114"` and safe API guards.
- [x] Expand provenance guard and add built-dist checks.
- [x] Improve accessibility/focus/ARIA, keyboard tab navigation and contextual
      remove-button labels; add a 380px layout E2E check.
- [x] Publish the privacy policy and sale terms on GitHub Pages and verify the
      public URLs (verified 29 December 2026):
      `https://stulin.github.io/plugin_new/privacy.html` and
      `https://stulin.github.io/plugin_new/terms.html`. The in-product links
      point to these URLs.
- [x] Complete store listing, screenshots, promo tile, icon, permission
      justifications and data-practice declarations.
- [x] Choose Paddle.com Market Ltd as MoR, configure the live `ApplyLore Pro`
      price (USD 29, one-time, 12-month, no auto-renewal), live client-side token
      in the Paddle.js page, checkout URL and private support mailbox.
- [x] Publish and link the sale terms, 30-day refund policy and private support
      email from the public website.
- [x] Complete Paddle's website approval for `stulin.github.io` and set the
      default payment link to
      `https://stulin.github.io/plugin_new/checkout.html`.
- [ ] Complete Paddle account onboarding/verification. A live Checkout test on
      2 January 2027 returned `400 transaction_checkout_not_enabled`; Paddle's
      error documentation says checkouts remain disabled until account
      onboarding is complete. Payout setup and any remaining identity/business
      verification steps also remain owner actions.
- [x] Diagnose Paddle's "website cannot be verified" rejection: the project
      Pages site returned 200 under `/plugin_new/` but the root
      `https://stulin.github.io/` returned 404. Publish a real ApplyLore landing
      page at the root from the public `stulin/stulin.github.io` repository; the
      root, canonical page, pricing/policy links and images are live and return
      200.
- [x] Build the live-commerce extension ZIP with the real checkout URL and
      support email; `pnpm release:live` verifies both values entered the bundle.
- [x] Implement and test the optional `transaction.completed` fulfilment Worker:
      raw-body HMAC verification, exact price match, transaction-keyed
      idempotency, D1 queue, background/cron processing, capped retries,
      P-256 license reuse across retries, Resend idempotency key, no buyer email
      in D1 and stale-lease recovery (12 tests, including a real SQLite D1
      adapter and offline license verification).
- [ ] Deploy the fulfilment service with Cloudflare D1/Worker, a Resend-verified
      sender domain, a `customer.read` Paddle API key and the Paddle
      notification destination; confirm the Cloudflare/Resend processors in the
      published privacy policy and execute processor terms; run a real
      low-value checkout test.
- [ ] Keep the manual `scripts/issue-license.mjs` + Gmail process as fallback
      until the automated path is live and verified.
- [ ] Confirm the operator's legal-entity name/address and trader disclosures
      requested by Paddle/Chrome Web Store.
- [x] Use reserved test values (`https://checkout.example.com/applylore-pro`
      and `support@example.com`) for development/E2E coverage. Production
      release checks reject those values.
- [ ] Appoint EU/UK representatives or restrict distribution as counsel advises.
- [x] Verify final ZIP from clean build; archive SHA-256 `307ef58b...cabf8a5`
      and publish the release at
      https://github.com/stulin/plugin_new/releases/tag/v1.0.0 (source commit
      `c7e5859`). The uploaded ZIP was downloaded and its SHA-256 matched.
- [x] Publish the live-commerce 1.1.0 candidate at
      https://github.com/stulin/plugin_new/releases/tag/v1.1.0 with ZIP SHA-256
      `2066b7ba...d4ed4ad4`. The uploaded ZIP was downloaded and its SHA-256
      matched. A later clean rebuild with `config/release.json`'s pinned
      timestamp reproduced the same hash; the ZIP contents also matched the
      uploaded asset.
- [ ] Obtain owner/counsel sign-off for brand, terms, privacy policy, EU/UK
      representatives, tax and merchant structure before paid launch.
- [ ] Keep buyer order mapping and license issuance outside the extension.

**Sign-off status:** Internal review complete; external legal review and store
account submission remain owner actions. No "zero risk" representation is made.
