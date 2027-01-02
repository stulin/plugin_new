# Differentiation and legal-risk controls

This project was rebuilt from scratch. The goal is not merely to avoid copying
files; it is to keep independent architecture, interaction design, data models,
visual language and implementation details from drifting back toward the prior
project or any audited third-party extension. The public brand is ApplyLore.

## Product and interaction differences

| Area | Choice in ApplyLore |
|---|---|
| Interaction model | Three-stage scan → review → apply rail with a live readiness ring and review lanes |
| Review | Compact editable suggestion queue, confidence bars, Ready/Attention filters, Recommended/Clear shortcuts, Ctrl/Cmd+Enter fill and contextual date labels |
| Profile | Collapsible studio sections with completion counts, readiness meter, optional work authorization and a separate saved-answer library |
| Local data | Passphrase-locked AES-256-GCM vault with PBKDF2-SHA256 (600k iterations), per-save random IV and explicit first-run consent |
| Saved answers | User-defined matching rules for recurring screening questions; free three-answer limit, Pro unlimited |
| Pro entitlement | Offline P-256 signature verification with a public key embedded in the extension; no account, server call or buyer email in the token |
| Visual language | Dark editorial command studio: serif display type, lime/mint signal colours, custom A-check icon and original store graphics |
| Matching | Weighted signal model with first-token partial-overlap guard, strict auto-selection eligibility, row-scoped candidates and negative context guards |
| Negative guards | Family/relationship, citizenship/birth, age/DOB, government identifier, self-identification, terms/consent, signature and screening fields are not auto-matched |
| Sensitive data | Voluntary self-identification is not stored or filled; work authorization is candidate-only and never default-checked; existing values are never default-selected |
| Fill safety | Native prototype setters, event dispatch, value verification after writing, accessible ARIA/button combobox selection and verification, explicit unsupported results for constrained/non-ARIA widgets, stale-node detection |
| Tab safety | Active tab is re-resolved before scan/fill; tab switch/navigation invalidates the queue; the test-only `?tab=` hook is compiled out of production |
| Runtime | No npm runtime dependencies, no remote code, no telemetry and no network APIs in extension source; the optional purchase/licence-delivery Worker is outside the extension |
| Permissions | `storage`, `sidePanel`; no fixed host permissions; content scripts scoped to six host patterns across four ATS vendors |
| Release | Clean-build ZIP, SHA-256 manifest, runtime file allowlist, manifest allowlist and remote-code checks |

## Source isolation

- No files were copied from `17nbist/jobApplier`, `stulin/jobApplier`, Simplify
  Copilot, or the audited candidate bases.
- The old `reference/` selector library, reverse-engineering notes, Workday
  fixture, tests, UI and prompts are not imported.
- Public ATS vocabulary such as visible labels and Workday's
  `data-automation-id` conventions are used only as compatibility facts, not as
  copied source or configuration.
- The icon, UI CSS, store graphics and public policy pages are original and
  created in this repository.
- The brand was changed from the crowded descriptive working title to ApplyLore
  to reduce confusion and build a defensible identity. Formal trademark
  clearance remains an owner action.

## Automated guard

`tests/provenance.test.ts` runs with the normal test suite and fails if the
runtime source, public assets, manifest or package metadata:

- contains forbidden upstream identifiers (Simplify, the Simplify extension ID,
  `remoteConfig.json`, 17nbist, FormPilot, FormFilla, OpenJobAutofill,
  job-autofill-extension);
- adds a third-party runtime dependency;
- imports a non-local runtime module, or uses dynamic import, require, eval,
  `new Function`, fetch, XHR, WebSocket, EventSource or sendBeacon;
- ships assets other than the four original generated icons, or references
  remote scripts/assets/fonts/CSS imports;
- widens the exact manifest key allowlist or the exact permission/host patterns;
- or leaks the test-only `?tab=` hook into the production build.

`scripts/verify-dist.mjs` runs after the clean production build and additionally
checks the exact runtime file set, manifest/package version consistency, PNG icon
dimensions, absence of source maps, absence of network APIs in bundled JS and
absence of forbidden upstream identifiers in `dist/`. `pnpm release` runs it
before writing the store ZIP.

The guard is intentionally strict for the first release. Any future addition
that needs an exception must be documented in `PROVENANCE.md` and reviewed for
source/licence provenance before changing the guard.
