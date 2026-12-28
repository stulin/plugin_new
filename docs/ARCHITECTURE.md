# Architecture

## Runtime pieces

### Background service worker

`src/background.ts` enables opening the side panel from the toolbar action. It
owns no application data and makes no network requests.

### Content script

`src/content.ts` runs only on the declared ATS domains:

- `*.myworkdayjobs.com`, `*.myworkdaysite.com`
- `boards.greenhouse.io`, `job-boards.greenhouse.io`
- `jobs.lever.co`
- `jobs.ashbyhq.com`

It keeps scanned element references in memory for the current page generation.
A rescan clears prior references; a fill using an old ref returns `stale` instead
of touching the wrong element.

`src/content/scanner.ts` discovers inputs, selects, textareas, contenteditable
regions and native radio groups, recursively including open shadow roots. It
collects accessible labels, autocomplete tokens and automation/context hints.
For Workday it derives a repeating-row scope from
`data-automation-id="workExperience-N"` or `education-N`.

`src/content/filler.ts` writes values without submitting anything. Text inputs
use the native prototype value setter and dispatch `input`/`change` events so
React-style controlled inputs observe the change. Native selects and radio
groups choose the closest unique option. Custom comboboxes and file inputs
return an explicit unsupported result.

### Side panel

`src/sidepanel/main.ts` loads the local profile, asks the active content script
for a scan, runs the deterministic matcher and renders a review studio with a
Scan → Review → Apply rail, a readiness ring, review-lane filters and a
Recommended/Clear shortcut row. Only checked fields with non-empty values are
sent to the page. Sensitive and existing-value fields start unchecked. For
generic page labels such as "Month" or "Year", the displayed title uses the
matched profile context so repeated Workday rows stay distinguishable.

Profile editing, JSON import/export and clearing are local. Nothing in the side
panel calls an external API.

## Shared modules

- `src/shared/profile.ts`: defensive normalization and empty profile defaults.
- `src/shared/matcher.ts`: builds candidate profile entries, scores them against
  accessible field signals and enforces row scope, sensitivity and existing-value
  rules.
- `src/shared/types.ts`: message and model contracts.

## Matching model

Signals are weighted by specificity: `autocomplete` and explicit automation IDs
rank above labels/ARIA, while context hints are weaker and constrained by
repeating-row scope. Partial token overlaps require the first token of the
variant to match, which prevents unrelated fields such as "LinkedIn profile URL"
from matching GitHub variants that only share generic words like `profile URL`.

Sensitive fields are deliberately never default-selected. They require an
explicit user check even when a value exists in the profile.

## Testing strategy

- Pure matcher tests cover contact fields, date context, repeated rows,
  sensitive fields, existing values and false-positive resistance.
- jsdom tests cover scanner behavior (labels, shadow roots, hidden/disabled
  controls, radio groups, Workday context) and fillers (native events, selects,
  checkboxes, radios, contenteditable, stale refs and unsupported widgets).
- `scripts/e2e-extension.mjs` loads the built extension in Chromium and fills an
  original synthetic Workday-style page through the real side-panel message
  path, checks the narrow side-panel viewport and saves screenshots that stay
  outside version control.
- `tests/provenance.test.ts` blocks risk-bearing upstream identifiers,
  third-party runtime dependencies, non-local runtime imports, extra shipped
  assets and broadened permissions.

## Extension points

1. Add explicit adapters for custom Workday comboboxes/prompts using first-party
   DOM observations and fixtures.
2. Add controlled repeat-row creation with `Add Another` detection and
   post-rendering rescan.
3. Add local PDF/DOCX résumé import.
4. Add local usage metering and offline Pro license verification only after the
   base autofill flow is stable.
