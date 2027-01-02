# Privacy practices tab

Use this wording in the Chrome Web Store Developer Dashboard. Keep it in sync
with `docs/privacy.html`, `docs/terms.html`, the manifest and the actual
extension behaviour.

## Single purpose description

> ApplyLore helps a person complete job-application forms on supported
> applicant-tracking-system pages by matching form fields to a profile and saved
> answers that the person keeps in an encrypted vault on their own device. The
> person reviews and explicitly fills fields. The extension does not submit
> applications, click Continue, log in, solve CAPTCHAs or operate unattended.

## Permission justifications

### storage

> Saves the user's encrypted local profile and saved answers, local settings,
> consent version and optional signed Pro license status. No profile data is sent
> to the developer or any third party.

### sidePanel

> Provides the in-browser review studio where the user scans a supported
> application page, reviews and edits suggestions, activates a license or manages
> the local profile.

### Host access (content scripts)

> The extension's only script access is on the declared application-form host
> patterns: Workday (`*.myworkdayjobs.com`, `*.myworkdaysite.com`), Greenhouse
> (`boards.greenhouse.io`, `job-boards.greenhouse.io`), Lever (`jobs.lever.co`)
> and Ashby (`jobs.ashbyhq.com`). On those pages, and only after the user clicks
> Scan or Fill, the content script reads visible form labels/options and writes
> the values the user selected. It does not read unrelated pages, run on all
> sites or request `<all_urls>`.

## Data usage disclosure

Check only:

- **Personally identifiable information** — contact details, work and education
  history, skills/languages, optional work-authorization answers and saved
  screening answers that the user enters into the local encrypted vault.
- **Website content** — form labels, attributes and options read locally to
  produce the review suggestions. Page content is processed in memory and is not
  stored as page content or transmitted to ApplyLore.

Do not check health, financial/payment, authentication, personal communications,
location, web history or user activity. The current extension has no account or
login credentials, does not store payment-card data, does not store voluntary
self-identification or health information, and keeps no list of visited pages or
keystroke/click telemetry. Payment data is collected only by Paddle.com Market
Ltd, the external merchant of record, on the Paddle.js checkout page opened from
the extension; it is not collected or stored by the extension itself.

Certify all three required statements:

- I do not sell user data to third parties.
- I do not use or transfer user data for purposes that are unrelated to my item's
  single purpose.
- I do not use or transfer user data to determine creditworthiness or for
  lending purposes.

## Remote code

Select **No**. The build contains no remote scripts, remote configuration,
`eval`, dynamic code loading, remote `<script>` tags, external fonts or
third-party runtime packages. Runtime imports are local and the extension has no
network API usage. The release check fails if any of those properties change.

## Privacy policy URL

`https://stulin.github.io/plugin_new/privacy.html`

## Data handling summary for review notes

- Profile data is encrypted at rest with AES-256-GCM. The key is derived from a
  user-created passphrase with PBKDF2-HMAC-SHA256 (600,000 iterations, random
  salt). A derived session key lives in Chrome's in-memory
  `storage.session` only during the browser session.
- The extension has no developer-operated server, account, analytics,
  advertising, tracking pixel, external font or telemetry component. The
  optional purchase/licence-delivery Worker is outside the extension and
  receives only Paddle order/customer identifiers and the delivery email, never
  the vault or profile.
- The extension does not auto-select sensitive work-authorization fields,
  legal/consent/signature fields, family/citizenship/birth/identifier fields,
  self-identification fields or fields that already contain a value.
- Applying a fill sends only the values the user checks to the current active
  tab's content script. The content script validates sender, message shape,
  count and lengths, and reports stale/unsupported controls instead of claiming
  success.
- The Pro license key is verified offline with the embedded P-256 public key. No
  account or online activation is required.
