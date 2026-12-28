# Job Autofill (`plugin_new`)

A local-first Chrome Manifest V3 extension that fills job application forms from
the profile stored on your device. You review every suggestion before anything
is filled, and you remain responsible for clicking Continue or Submit.

This repository is an **original clean-room implementation** written from
scratch for `stulin/plugin_new`. It does not contain code, selectors, rules,
configuration, test fixtures or branding copied from `17nbist/jobApplier`,
Simplify Copilot, or any other job-autofill extension.

## Current branch

- Development branch: `20261229`
- Version: `0.1.0`
- License: MIT (see [`LICENSE`](LICENSE))

## What works in this first increment

- Local profile editor for contact details, work authorization,
  self-identification answers, work history, education, skills and languages
- Studio-style side panel with a Scan → Review → Apply rail, live readiness
  ring, review-lane filters, Recommended/Clear shortcuts, per-section profile
  completion counts and a profile readiness meter
- Keyboard-first review: `Ctrl/Cmd + Enter` fills only the checked suggestions
- JSON profile import/export and local data clearing
- Scoped content scripts on Workday, Greenhouse, Lever and Ashby application
  domains only
- Side-panel scanning, editable suggestions, review checkboxes and per-field
  fill results
- Deterministic matching from labels, ARIA attributes, `name`, `id`,
  `autocomplete`, placeholders and contextual hints
- Workday row-scoped matching for repeating work and education entries plus
  month/year date context
- Fill support for text inputs, textareas, native selects, checkboxes, native
  radio groups and contenteditable controls, using framework-compatible native
  setters and input/change events
- Sensitive work-authorization and self-identification answers are proposed only
  from the saved profile and are never selected automatically
- Existing field values are not selected by default
- No automatic Submit / Continue clicking and no LinkedIn Easy-Apply behavior
- Automated provenance guard that fails the suite if risky upstream
  identifiers, third-party runtime imports, extra shipped assets or broadened
  permissions enter the product files

## Deliberately not implemented yet

- File upload from the extension, PDF/Word résumé import
- Custom ARIA/button comboboxes such as Workday's custom dropdown widgets
- Automatic "Add Another" repeating rows and automatic multi-step advance
- Local usage quotas and Pro licensing
- Payment, checkout or account sync
- Remote rules or any server component

The current version reports unsupported controls honestly instead of pretending
they were filled.

## Development

Requirements: Node.js 20+ and pnpm.

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

- `pnpm test`: Vitest unit tests for profile normalization, matching, scanning
  and filling.
- `pnpm build`: bundles the extension into `dist/` using esbuild.
- `pnpm test:e2e`: rebuilds `dist/`, loads it into Chromium via Playwright and
  fills an original synthetic Workday-style fixture end to end.
- `pnpm test:all`: runs typecheck, unit tests, build and E2E together.

To try the extension manually:

1. Run `pnpm build`.
2. Open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**.
3. Select this repository's `dist/` folder.
4. Open a supported application page, click the extension icon, scan, review and
   fill.

## Privacy and permissions

- Permissions: `storage` and `sidePanel` only.
- No fixed `host_permissions`; content scripts are declared for the four ATS
  domains listed in `manifest.json`.
- No analytics, telemetry, remote scripts, external fonts or third-party runtime
  libraries.
- Profile data stays in `chrome.storage.local`; no data is sent anywhere by this
  version.
- Legal/EEO answers are never guessed or generated; an empty profile value
  leaves the corresponding page field untouched.

## Architecture

```text
content script (ATS pages)
  scanner.ts -> ScannedField[] with refs
  filler.ts  <- refs + values -> framework-safe DOM writes
        |
        | chrome.runtime messages
        v
side panel
  shared/matcher.ts -> Suggestions from local profile
  review UI -> only checked fields are sent back

background.js
  opens the side panel from the toolbar action
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for module boundaries and
known extension points, [`docs/DIFFERENTIATION.md`](docs/DIFFERENTIATION.md)
for the interaction, architecture and legal-risk controls that keep this
implementation independent, and [`docs/ROADMAP.md`](docs/ROADMAP.md) for the
next increments.

## License

MIT. The original license text is in [`LICENSE`](LICENSE). Runtime notices are
in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
