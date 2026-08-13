# Computer-Use Automation System

Focused take-home implementation for interface.ai: a real browser-based computer-use flow that records an LLM-discovered run as a typed capability artifact, then replays it deterministically with policy, logging, error handling, and human handoff.

The concrete target is a local "CoreServ" member-servicing demo app. It is intentionally legacy-flavored: table layout, no test IDs, sparse semantics, and runtime outcomes for not-found, permission denied, transient host delay, session warning, and risky servicing actions.

## Setup

Prereqs:

- Node.js 20+
- A local Chromium-family browser, or Playwright's bundled browser

Install dependencies in a fresh clone:

```bash
npm install
```

If Playwright cannot find a browser:

```bash
npx playwright install chromium
```

This repo can run without live LLM services:

- `--offline` uses the deterministic demo planner.
- If `OPENAI_API_KEY` is set, discovery uses the OpenAI planner.
- Optional: set `OPENAI_MODEL`; default is `gpt-4.1-mini`.

No real credentials or real PII are used. The demo member IDs are synthetic.

## Demo path

Run discovery and save the capability artifact:

```bash
npm run discover -- --goal "look up member 12345 and read their current savings balance" --member-id 12345 --offline
```

Replay the saved artifact deterministically:

```bash
npm run replay -- --artifact artifacts/member-savings-balance.capability.json --member-id 12345
```

Expected replay result:

```json
{
  "status": "success",
  "outcomeCode": "OK",
  "outputs": {
    "savingsBalance": "$2,451.22"
  }
}
```

Run the full bundled demo:

```bash
npm run demo
```

This produces:

- `/artifacts/member-savings-balance.capability.json`
- `/evidence/demo-discovery-log.json`
- `/evidence/demo-replay-success-log.json`
- `/evidence/demo-replay-not-found-log.json`

Run an exceptional-state replay:

```bash
npm run demo:error
```

This uses member `99999` and returns `PERMISSION_DENIED` as a hard failure.

Run the human handoff demo:

```bash
npm run demo:handoff
```

By default this uses a mock operator to keep CI/local runs non-interactive. To manually inspect the live browser session:

```bash
npm run demo:handoff -- --manual
```

Then open `http://127.0.0.1:4100/operator`, review the session context, and return control.

## What to inspect

- Source: `/src`
- Policy: `/config/policy.json`
- Artifact schema: `/src/schema.js`
- Saved artifact: `/artifacts/member-savings-balance.capability.json`
- Evidence: `/evidence`
- Operator handoff files: `/operator/session.json`, `/operator/resume.json`
- Design write-up: `/REPORT.md`
- Phase checklist: `/TODO.md`

## Notes on live LLM discovery

The discovery loop is real: it observes the page, chooses an action, performs it, observes again, and stops when done or blocked. With `OPENAI_API_KEY`, the planner asks the model for the next JSON action. The committed evidence was generated with the offline planner so reviewers can reproduce it without secrets. The artifact is the production contract; raw planner transcripts are not persisted.
