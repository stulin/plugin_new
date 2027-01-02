# Chrome Web Store listing packet

This packet is written for the Chrome Web Store Developer Dashboard. Use the
manifest name and the build from `pnpm release`; do not edit the uploaded ZIP.

## Store listing fields

**Name (from manifest):** `ApplyLore — Local Job Autofill`

**Summary (under 132 characters):**

> Private job-application autofill with an encrypted local vault, review-first filling and no auto-submit.

**Category:** Productivity

**Language:** English (United States)

**Pricing:** Free core; optional ApplyLore Pro 12-month license for USD 29.00, one-time, no auto-renewal.

**Homepage URL:** `https://stulin.github.io/`

**Privacy policy URL:** `https://stulin.github.io/plugin_new/privacy.html`

**Support URL:** `https://github.com/stulin/plugin_new/issues`

## Detailed description

ApplyLore fills job-application forms from a profile you keep in an encrypted
local vault on your own device. It is for careful applicants who want fewer
repeated keystrokes without handing their career history to another cloud
service or letting a bot submit applications.

WHAT MAKES IT DIFFERENT

• Encrypted local vault. Your profile and saved answers are encrypted with
  AES-256-GCM using a passphrase you choose. The passphrase is never stored or
  sent anywhere.
• Review-first studio. Scan a supported application page, inspect editable
  suggestions with their source and confidence, and choose what to fill.
• Saved answers. Define your own responses to recurring screening questions.
  The free plan includes three; a Pro license removes the limit.
• Accessible comboboxes. Fills supported ARIA/button dropdowns and typeaheads
  from a local option list, then verifies the selected value.
• You stay in control. ApplyLore never clicks Continue, never submits an
  application, never logs in, never solves a CAPTCHA and never runs unattended.
• Narrow permissions. The extension requests storage and sidePanel, and reads
  application pages only on declared Workday, Greenhouse, Lever and Ashby host
  patterns. It has no analytics, advertising, remote code or developer server.

HOW IT WORKS

1. Create a passphrase for your encrypted local vault.
2. Add your contact, work and education details, plus any screening answers you
   want to reuse.
3. Open a supported application page and click Scan this page.
4. Review and edit each suggestion, untick anything you do not want, then click
   Fill selected. You remain responsible for reviewing the page and clicking
   Continue or Submit yourself.

FREE AND PRO

The encrypted vault, review-first autofill and up to three saved answers are
free. ApplyLore Pro is USD 29 for a 12-month license and unlocks unlimited saved
answers. Pro is sold separately through our checkout at
https://stulin.github.io/plugin_new/checkout.html, which is operated by
Paddle.com Market Ltd, the merchant of record. Google is not the seller. The
price, currency, applicable taxes and license term are shown at checkout. Pro
licenses do not renew automatically.

PRIVACY

Your profile and form answers stay on your device. The extension does not send
them to ApplyLore or to third parties. It does not store voluntary
self-identification answers such as gender, race, veteran status, disability or
LGBTQ+ status. Work authorization is optional, treated as sensitive and never
selected automatically. Read the Privacy Policy for the full description,
including the limited data handled by the checkout and support providers.

COMPATIBILITY

The current release adds content scripts on application pages at Workday
(myworkdayjobs.com and myworkdaysite.com), Greenhouse (boards.greenhouse.io and
job-boards.greenhouse.io), Lever (jobs.lever.co) and Ashby
(jobs.ashbyhq.com). Application pages change frequently. Accessible
ARIA/button comboboxes and typeahead lists are supported. Bespoke non-ARIA
dropdowns, file uploads, CAPTCHA challenges, login and password fields,
multi-step Continue buttons and Add Another rows remain manual. ApplyLore is not affiliated
with, sponsored by or endorsed by Workday, Greenhouse, Lever, Ashby or any
employer.

SUPPORT

Support and issue reporting are available at
https://github.com/stulin/plugin_new/issues or by email at
5linruihao@gmail.com. Do not post personal application data, your vault
passphrase or your license key in a public issue.

## Graphic assets

- Store icon: `store/assets/store-icon-128.png` (128×128)
- Screenshot 1: `store/assets/screenshot-1.png` (1280×800)
- Screenshot 2: `store/assets/screenshot-2.png` (1280×800)
- Screenshot 3: `store/assets/screenshot-3.png` (1280×800)
- Small promo tile: `store/assets/promo-small-440x280.png` (440×280)
- Marquee promo tile: `store/assets/promo-marquee-1400x560.png` (1400×560)

The screenshots use only the original synthetic demo fixture and fictional
profile data. They reflect the actual extension UI captured from a real
Chromium session; they are not generated mockups of a different product.

## Test instructions for reviewers

No login or paid purchase is required for the core flow.

1. Install the extension and click the ApplyLore toolbar icon.
2. Create any local vault passphrase of 10+ characters, confirm it and accept the
   local-processing notice.
3. On the Profile tab, add a name, email and one work or education entry, or use
   “Import JSON” with `tests/fixtures/profile-export.json` from the source
   repository. Save.
4. Open any public application form on `boards.greenhouse.io`, `jobs.lever.co`,
   `jobs.ashbyhq.com`, or a Workday application site.
5. Click Scan this page, review the suggestions, then click Fill selected.
6. Confirm that no Continue or Submit was clicked and that high-confidence,
   non-sensitive fields were proposed, while work-authorization,
   self-identification, legal/consent and already-filled fields were not
   auto-selected.

The synthetic automated fixture used by the project's CI is at
`tests/fixtures/workday.html`; it is not a copy of any third-party page.

## Distribution recommendation

The extension is not directed at children and contains no mature content.
Recommended initial visibility is public. Before selling to the UK or EEA,
complete the representative/consumer-law check in
`docs/legal/COMPLIANCE_REVIEW.md`; the owner may choose to start with the
United States, Canada, Australia and New Zealand while that review is completed.

## Submission checklist (owner account required)

- [ ] Register the Chrome Web Store developer account and complete 2-Step
      Verification.
- [ ] Upload `release/applylore-<version>-chrome.zip` from a clean `pnpm release`
      build.
- [ ] Complete the Privacy practices tab using `store/privacy-practices.md`.
- [ ] Paste the description, summary, URLs, category and screenshots above.
- [ ] Choose distribution countries and complete the trader/merchant
      declarations.
- [x] Configure the live Paddle price, client-side token, Paddle.js checkout
      page, support email and live release build (`pnpm release:live`).
- [x] Complete Paddle website approval for `stulin.github.io` and set the default
      payment link to the checkout page.
- [ ] Complete Paddle account onboarding/verification and payout setup; live
      Checkout currently returns `transaction_checkout_not_enabled`.
- [ ] Review and accept the final brand/trademark, privacy and sale-term
      sign-off in `docs/legal/COMPLIANCE_REVIEW.md`.
- [ ] Submit for review and monitor the developer email.
