# Differentiation and legal-risk controls

This project was rebuilt from scratch. The goal is not merely to avoid copying
files; it is to keep independent architecture, interaction design, data models,
visual language and implementation details from drifting back toward the prior
project or any audited third-party extension.

## Product and interaction differences

| Area | Choice in `plugin_new` |
|---|---|
| Interaction model | Three-stage scan → review → apply rail with a live readiness ring and review lanes |
| Review | Compact editable suggestion queue, confidence bars, Ready/Attention filters, Recommended/Clear shortcuts, Ctrl/Cmd+Enter fill |
| Profile | Collapsible studio-style sections with per-section completion counts and an overall readiness meter |
| Visual language | Dark editorial command studio: warm serif display type, lime/mint signal colors, editorial spacing and custom original icon |
| Matching | Explicit weighted signal model (autocomplete, automation IDs, accessible names, context) with first-token partial-overlap guard and row-scoped candidates |
| Fill | Native prototype setters + `input`/`change`, explicit unsupported results for custom widgets, stale-reference detection |
| Sensitive data | Legal/EEO values are candidate-only and never default-checked; existing values are never default-selected |
| Runtime | No npm runtime dependencies, no service, no remote code, no telemetry |
| Permissions | `storage`, `sidePanel`; no fixed host permissions; content scripts scoped to four ATS domains |

## Source isolation

- No files were copied from `17nbist/jobApplier`, `stulin/jobApplier`, Simplify
  Copilot, or the audited candidate bases.
- The old `reference/` selector library, reverse-engineering notes, Workday
  fixture, tests, UI and prompts are not imported.
- Public ATS vocabulary such as visible labels and Workday's
  `data-automation-id` conventions are used only as compatibility facts, not as
  copied source or configuration.
- The icon and all UI CSS are original and generated in this repository.

## Automated guard

`tests/provenance.test.ts` runs with the normal test suite and fails if product
source, scripts, manifest or package metadata:

- contains forbidden upstream identifiers (Simplify, Simplify extension ID,
  `remoteConfig.json`, 17nbist, FormPilot, FormFilla, OpenJobAutofill,
  job-autofill-extension);
- adds a third-party runtime dependency;
- imports a non-local runtime module;
- ships assets other than the four original generated icons;
- widens permissions to `<all_urls>` or adds fixed host permissions.

The guard is intentionally strict for the first release. Any future addition
that needs an exception must be documented in `PROVENANCE.md` and reviewed for
source/license provenance before changing the guard.
