# Roadmap

## Phase 1 — clean-room foundation (this branch)

- original MIT-licensed extension code
- minimal permissions and scoped ATS content scripts
- local profile model and editor
- deterministic scan/match/preview/fill flow
- Workday row and date-context support
- dark editorial review studio with workflow rail, readiness ring, review
  lanes, quick selection and keyboard fill
- collapsible profile sections with completion counts and an overall readiness
  meter
- automated originality/provenance guard and a written differentiation record
- local unit tests and real extension E2E

Status: implemented in `20261229`.

## Phase 2 — Workday production depth

- custom button/dropdown/typeahead support
- Add Another handling and step transitions
- controlled-input rerender recovery and duplicate-report prevention
- authorized real-candidate Workday DOM validation
- more ATS fixtures from first-party observations

## Phase 3 — documents and profile

- local PDF/DOCX résumé import and review
- original resume file upload via DataTransfer
- profile backup compatibility and export summaries

## Phase 4 — commercial layer

- local monthly free quota with application deduplication
- dry-run mode
- offline P-256 Pro license issuance/verification and settings UI
- payment provider decision and integration
- privacy policy, terms, store assets and licensing review

## Release gates

- typecheck, unit tests, build and E2E pass
- packaged extension includes MIT license and third-party notices
- no `<all_urls>` host permission, no remote code, no analytics
- no automatic submit or mass-apply behavior
- authorized real-site validation before claiming production readiness
