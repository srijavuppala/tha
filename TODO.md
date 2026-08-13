# TODO / phased build plan

## Phase 0 — Scope choice

- [x] Use a local proxy target instead of a public site to avoid ToS, credentials, and PII risk.
- [x] Implement one deep vertical slice: member lookup and savings balance extraction.
- [x] Keep desktop/multi-tenant support as designed seams, not full implementation.

## Phase 1 — Project skeleton

- [x] Node/ESM project.
- [x] Required directories: `/artifacts`, `/evidence`, `/config`, `/operator`, `/src`.
- [x] CLI commands for discovery, replay, demo, error demo, and handoff demo.

## Phase 2 — Target application

- [x] Local legacy-style web app with table layout, no test IDs, and sparse semantics.
- [x] Happy path: search member `12345`, reach detail page, read savings balance.
- [x] Business outcome: member `00000` returns `MEMBER_NOT_FOUND`.
- [x] Hard failure: member `99999` returns `PERMISSION_DENIED`.
- [x] Risky action: "Open New Sub-Account" is blocked by policy and routed to handoff.

## Phase 3 — Surface abstraction

- [x] `PlaywrightSurface` adapter for browser observe/act/screenshot.
- [x] Observe URL, title, visible text, and a control inventory.
- [x] Keep DOM-specific locator execution behind the adapter boundary.

## Phase 4 — Discovery

- [x] Goal-driven observe → decide → act loop.
- [x] Live LLM path when `OPENAI_API_KEY` is present.
- [x] Offline deterministic planner for repeatable evaluation without secrets.
- [x] Successful discovery emits a typed capability artifact, not a transcript.

## Phase 5 — Artifact schema

- [x] Versioned artifact schema.
- [x] Typed inputs/outputs.
- [x] Ordered steps with locator strategy and robustness notes.
- [x] Declared success checkpoint.
- [x] Explicit result/outcome taxonomy.
- [x] Vendor-base tenant scope for future reuse/overrides.

## Phase 6 — Deterministic replay

- [x] Replay without model decisions.
- [x] Validate inputs.
- [x] Enforce policy before actions.
- [x] Extract declared outputs.
- [x] Return structured success/business/failure result.
- [x] Capture screenshot on unexpected failure.

## Phase 7 — Runtime errors

- [x] Detect not-found as a business outcome.
- [x] Detect permission denied as a hard failure.
- [x] Include bounded recovery hooks for known interstitials/transient screens.

## Phase 8 — Safety

- [x] Configurable origin/path/action allowlist.
- [x] Risk classification on actions.
- [x] Block risky action and require handoff.
- [x] Redact sensitive values in logs.
- [x] Avoid persisting concrete member IDs in artifacts.

## Phase 9 — Human handoff

- [x] Detect policy-blocked risky action.
- [x] Pause automation.
- [x] Keep the browser context alive.
- [x] Write intervention request with reason/current URL/screenshot.
- [x] Expose `/operator` console.
- [x] Record operator notes and resume control.

## Phase 10 — Evidence and write-up

- [x] Example artifact in `/artifacts` and `/evidence`.
- [x] Discovery log.
- [x] Replay success log.
- [x] Replay business outcome log.
- [x] Replay failure log.
- [x] Handoff log and screenshot.
- [x] README with setup/demo commands.
- [x] REPORT with required seven headings.

## If more time were available

- [ ] Add approval workflow: draft → reviewed → approved.
- [ ] Add multi-run stability score.
- [ ] Add tenant override resolution and drift reports.
- [ ] Add a second target variant to demonstrate cross-tenant reuse.
- [ ] Add bounded LLM recovery for one failed replay step.
- [ ] Add API/catalog endpoint for agent-facing capability invocation.
