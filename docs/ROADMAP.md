# Roadmap

## Phase 1 — clean-room foundation (implemented)

- original MIT-licensed extension code
- minimal permissions and six declared ATS host patterns
- local profile model and editor
- deterministic scan/match/preview/fill flow
- Workday row and date-context support
- encrypted local vault with explicit first-run consent
- dark review studio with workflow rail, readiness ring, review lanes, quick
  selection, keyboard fill and collapsible profile sections
- saved-answer library and offline-verified Pro entitlement
- automated provenance guard, release checker and store ZIP
- local unit tests and real extension E2E

Status: implemented on `20261229`; store submission candidate.

## Phase 2 — deeper ATS production coverage

- accessible ARIA/button/typeahead combobox support (implemented in the
  development candidate with scanner, filler, unit and real-Chromium coverage)
- Add Another handling and controlled step transitions with explicit user action
- controlled-input rerender recovery and duplicate-report prevention
- authorised real-candidate validation on each named ATS
- additional fixtures from first-party observations
- user-visible diagnostics for unresolved widgets

Status: accessible combobox support implemented; non-ARIA bespoke widgets,
Add Another and step transitions remain deliberately manual until first-party
live observations are available.

## Phase 3 — documents and profile depth

- local PDF/DOCX résumé import and review
- résumé attachment through native file inputs with explicit user action
- multiple role/region profiles or regional answer packs
- encrypted backup portability (with a free plaintext export path retained)

## Phase 4 — commercial and distribution layer

- offline Pro key issuance tooling and activation UI (implemented)
- Paddle MoR checkout page, $29/12-month price, refund policy, support mailbox
  and listing packet (implemented; website approval and default payment link
  are complete, while Paddle account onboarding/verification remains an owner
  operation)
- local interaction metrics without telemetry (optional, privacy review needed)
- coach/university seat packs or regional rule packs after demand validation
- payment-provider fulfilment automation with update/retry/idempotency tests
  (implemented in `services/fulfillment`; Cloudflare/Resend deployment and
  privacy/processor updates remain owner operations)

## Release gates

- typecheck, unit tests, E2E and `pnpm release` pass
- packaged extension includes MIT licence and third-party notices
- no `<all_urls>` host permission, no remote code, no analytics
- no automatic submit or mass-apply behaviour
- public privacy policy and sale terms reachable at the listing URLs
- final brand/trademark and legal review signed off by the owner/counsel
- authorised real-site validation before claiming full production ATS coverage
