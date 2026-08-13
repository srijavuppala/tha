# 1. Architecture — your architecture and the key decisions plus trade-offs

The system is a single-process Node service/CLI because the assignment values the automation seam more than distributed infrastructure. It has five boundaries: target app, surface adapter, discovery planner, capability artifact, and deterministic replay.

The local target app simulates a legacy bank servicing tool. Playwright is the concrete surface driver, but it is wrapped by `PlaywrightSurface`, which exposes generic `observe`, `act`, and `screenshot` operations. The discovery loop observes visible state, asks a planner for the next action, executes it, and emits a reusable artifact. The replay engine consumes that artifact and input params without model decisions.

The trade-off is that the demo uses a browser surface, not a desktop app. I chose this because it allows a complete, inspectable vertical slice with real clicks, typing, screenshots, and live-session handoff. The adapter boundary is the important design choice: desktop support should add a different adapter, not change the artifact contract.

# 2. Artifact schema — the schema and why you shaped it that way

The artifact is versioned as `capability.v1` and contains:

- capability metadata: name, version, review status, vendor product, compatible app versions;
- typed contract: required inputs, outputs, and known outcomes;
- target metadata: surface type, entrypoint, policy reference;
- ordered steps: action type, description, locator strategy, fallback locators, robustness notes, risk, and recovery hooks;
- checkpoint: the condition replay must verify before returning outputs.

The schema is deliberately reviewable. A human can see what the capability does, what data it needs, what it returns, and why each locator is expected to survive normal UI variation. Concrete member IDs are parameters, not persisted values. The artifact is also agent-invocable: the calling agent only needs the capability name, input schema, and result contract.

# 3. Determinism & error handling — how you make replay deterministic, and how you detect and handle runtime errors and exceptional states (and, secondarily, any UI drift)

Replay executes the saved steps in order with no LLM decisions. Locators prefer accessibility labels, roles, and visible business labels. CSS is allowed as a fallback but not the primary strategy. Each step runs through policy before execution.

The result taxonomy separates:

- `success`: the checkpoint passed and declared outputs were extracted;
- `business`: expected domain outcomes like `MEMBER_NOT_FOUND`;
- `recoverable`: known interstitials or transient screens where replay can take a bounded action;
- `failure`: policy blocks, permission denial, or unexpected state.

The demo includes `MEMBER_NOT_FOUND` for member `00000` and `PERMISSION_DENIED` for member `99999`. Unexpected failures capture a screenshot. UI drift is secondary in this environment, but fallback locators and visible checkpoints make drift debuggable instead of silent.

# 4. Heterogeneity & multi-tenant — how your design extends to legacy web and desktop surfaces, and to reuse across institutions running the same app

The seam is the `Surface` adapter. A legacy web adapter can use frames, OCR, or accessibility trees internally while still exposing the same action/locator primitives. A desktop adapter would map locators to OS accessibility nodes or screenshot regions. The artifact does not require Playwright selectors as the only source of truth; it records locator intent and fallback strategies.

For multi-tenant reuse, artifacts should be stored at a vendor-product/version layer first, with tenant overrides for entrypoints, branding-specific text, frame paths, or locators. Compatibility metadata in the artifact is the starting point. At runtime, replay evidence can produce drift signals: locator fallback usage, checkpoint failures, changed visible labels, and per-tenant success rates. A tenant override should specialize the smallest possible part of the artifact rather than fork the whole flow.

# 5. Escalation & handoff — how you detect "stuck," how a human takes control of the live session, and how control is handed back

Discovery escalates when the planner cannot identify a safe next action. Replay escalates or fails when policy blocks an action or the page reaches an unclassified state. Risky servicing actions are blocked by policy and require human intervention.

The handoff demo keeps the browser context open, writes `/operator/session.json` with capability, current step, reason, current URL, and screenshot, then exposes `/operator`. The operator records notes and returns control by writing `/operator/resume.json` through the console. Automation watches for that resume signal and records the handback event. This is intentionally minimal, but the control-transfer model is real: ownership changes from automation to human and back while preserving the live browser context and evidence.

# 6. Safety — your guardrail model and its limits

Safety is enforced through `/config/policy.json`: allowed origins, allowed path prefixes, allowed action types, and risky action intents. Artifacts and replay steps carry a risk classification. Risky actions such as opening a sub-account are blocked and routed to handoff.

Logs redact member IDs, account numbers, tokens, passwords, SSNs, and card-like numbers. Artifacts store parameter names, not concrete sensitive values. The limit is that redaction is pattern-based and demo-grade. A production system should use field-level sensitivity metadata, centralized secret scanning, tenant-specific retention policy, encryption, and audit controls.

# 7. Cuts — what you deliberately left out, and what you'd build next

I left out distributed queues, a real operator co-browsing UI, artifact approval workflow, tenant override storage, a second tenant variant, and desktop automation. Those would add breadth but not change the load-bearing design.

Next I would add artifact lifecycle states (`draft → approved → deprecated`), multi-run stability scoring, a tenant override resolver, bounded single-step LLM recovery on replay failure, and a small capability catalog API so an upstream agent can discover and invoke approved artifacts by name.
