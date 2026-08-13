import path from "node:path";
import { Policy } from "./policy.js";
import { validateArtifact } from "./schema.js";
import { nowIso, ROOT, writeJson } from "./util.js";

export async function runDiscovery({ goal, target, memberId, surface, logger, offline = false, maxSteps = 12 }) {
  const policy = new Policy();
  policy.assertTargetAllowed(target);
  const model = offline || !process.env.OPENAI_API_KEY ? new DemoPlanner({ target, memberId }) : new OpenAIPlanner({ target, memberId });
  const recorded = [];
  const outputs = {};

  logger.event("discovery.start", {
    goal,
    target,
    planner: model.name,
    note: model.name === "demo-planner" ? "Offline deterministic planner used; set OPENAI_API_KEY to use live LLM planning." : "Live LLM planner used."
  });

  for (let stepIndex = 0; stepIndex < maxSteps; stepIndex += 1) {
    const observation = await surface.observe();
    const decision = await model.decide({ goal, observation, recorded, outputs });
    logger.event("planner.decision", decision);

    if (decision.type === "done") {
      const artifact = buildSavingsBalanceArtifact({ target });
      validateArtifact(artifact);
      const artifactPath = path.join(ROOT, "artifacts", "member-savings-balance.capability.json");
      writeJson(artifactPath, artifact);
      logger.event("discovery.done", { artifactPath, outputs });
      return { status: "success", artifact, artifactPath, outputs };
    }

    if (decision.type === "escalate") {
      return {
        status: "needs_human",
        reason: decision.reason,
        recorded
      };
    }

    const action = normalizeDecision(decision);
    const result = await surface.act(action, { memberId });
    recorded.push(stripRuntimeValues(action));
    if (action.type === "extract" && action.outputKey) outputs[action.outputKey] = result;
  }

  return {
    status: "failure",
    code: "MAX_STEPS",
    message: `Discovery did not complete within ${maxSteps} steps.`,
    recorded
  };
}

class DemoPlanner {
  constructor({ target }) {
    this.name = "demo-planner";
    this.target = target;
  }

  async decide({ observation, outputs }) {
    if (outputs.savingsBalance) {
      return {
        type: "done",
        reasoning: "The requested balance has been extracted."
      };
    }
    if (observation.url === "about:blank") {
      return {
        type: "navigate",
        url: this.target,
        reasoning: "Start at the allowlisted target entrypoint."
      };
    }
    if (observation.text.includes("Member Inquiry")) {
      const hasValue = observation.controls.some((control) => control.role === "textbox" && control.text);
      if (!hasValue) {
        return {
          type: "fill",
          target: memberNumberLocator(),
          valueFromParam: "memberId",
          reasoning: "The search screen has a Member Number textbox; fill the parameterized member ID."
        };
      }
      return {
        type: "click",
        target: findMemberLocator(),
        reasoning: "Submit the member search form."
      };
    }
    if (observation.text.includes("No member found")) {
      return {
        type: "done",
        reasoning: "Discovery reached a known business outcome screen. For the successful artifact demo use a known member."
      };
    }
    if (observation.text.includes("Permission denied")) {
      return {
        type: "escalate",
        reason: "Permission denied is not recoverable by automation."
      };
    }
    if (observation.text.includes("Account Summary") && observation.text.includes("Savings")) {
      return {
        type: "extract",
        outputKey: "savingsBalance",
        extract: { kind: "savingsBalanceFromTable" },
        target: {
          strategy: "tableCellNearText",
          value: "Savings",
          nearText: "Savings",
          robustness: "Find the account row by visible business label rather than tenant-specific table structure."
        },
        reasoning: "The detail screen contains an account summary table; extract the savings row balance."
      };
    }
    return {
      type: "escalate",
      reason: "Planner could not identify a safe next action from the observed screen."
    };
  }
}

class OpenAIPlanner {
  constructor({ target }) {
    this.name = "openai";
    this.target = target;
  }

  async decide({ goal, observation, outputs }) {
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const prompt = `You are controlling a legacy servicing UI. Return one JSON action only.
Allowed actions:
{"type":"navigate","url":"...","reasoning":"..."}
{"type":"fill","target":${JSON.stringify(memberNumberLocator())},"valueFromParam":"memberId","reasoning":"..."}
{"type":"click","target":${JSON.stringify(findMemberLocator())},"reasoning":"..."}
{"type":"extract","outputKey":"savingsBalance","extract":{"kind":"savingsBalanceFromTable"},"target":{"strategy":"tableCellNearText","value":"Savings","nearText":"Savings","robustness":"visible business label"},"reasoning":"..."}
{"type":"done","reasoning":"..."}
{"type":"escalate","reason":"..."}

Goal: ${goal}
Observation: ${JSON.stringify(observation).slice(0, 12000)}
Known outputs: ${JSON.stringify(outputs)}
Target entrypoint: ${this.target}`;

    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      input: prompt,
      temperature: 0
    });
    const text = response.output_text || response.output?.[0]?.content?.[0]?.text || "";
    const json = text.match(/\{[\s\S]*\}/)?.[0] || text;
    return JSON.parse(json);
  }
}

function normalizeDecision(decision) {
  const base = {
    ...decision,
    risk: decision.risk || "safe",
    intent: decision.intent
  };
  delete base.reasoning;
  return base;
}

function stripRuntimeValues(action) {
  const copy = { ...action };
  if (copy.value) delete copy.value;
  return copy;
}

function memberNumberLocator() {
  return {
    strategy: "label",
    value: "Member Number",
    fallback: [
      {
        strategy: "css",
        value: "input[name='memberId']",
        robustness: "Name attribute is acceptable fallback for the local legacy app, but not the primary strategy."
      }
    ],
    robustness: "Accessible label matches the visible operator label and survives table layout changes."
  };
}

function findMemberLocator() {
  return {
    strategy: "role",
    role: "button",
    name: "Find Member",
    value: "Find Member",
    fallback: [
      {
        strategy: "text",
        value: "Find Member",
        robustness: "Visible button text fallback for non-semantic legacy markup."
      }
    ],
    robustness: "Button role and accessible name are stable across DOM layout changes."
  };
}

export function buildSavingsBalanceArtifact({ target }) {
  return {
    schemaVersion: "capability.v1",
    capability: {
      name: "lookup_member_savings_balance",
      version: "1.0.0",
      status: "draft",
      summary: "Look up a member by member number and return the current savings balance.",
      vendorProduct: "CoreServ-demo",
      tenantScope: {
        kind: "vendor-base",
        compatibleAppVersions: ["8.x-demo"]
      }
    },
    contract: {
      inputs: {
        memberId: {
          type: "string",
          required: true,
          sensitive: true,
          description: "Institution member number supplied by the calling agent."
        }
      },
      outputs: {
        savingsBalance: {
          type: "string",
          sensitive: false,
          description: "Visible current balance for the Savings account row."
        }
      },
      outcomes: [
        { code: "OK", kind: "success", description: "Member detail reached and savings balance extracted." },
        { code: "MEMBER_NOT_FOUND", kind: "business", description: "The member number does not exist in this tenant/app instance." },
        { code: "SESSION_INTERSTITIAL_DISMISSED", kind: "recoverable", description: "A known session warning was dismissed and replay continued." },
        { code: "PERMISSION_DENIED", kind: "failure", description: "The operator/app account lacks permission to view this member." },
        { code: "POLICY_BLOCKED", kind: "failure", description: "The requested action or target was outside configured guardrails." },
        { code: "UNEXPECTED_STATE", kind: "failure", description: "Replay observed a screen it could not classify or recover from." }
      ]
    },
    target: {
      surface: "legacy-web",
      entrypoint: target,
      allowlistPolicyRef: "config/policy.json"
    },
    steps: [
      {
        id: "s1",
        type: "navigate",
        description: "Open the member inquiry entrypoint.",
        url: target,
        risk: "safe",
        recovery: []
      },
      {
        id: "s2",
        type: "fill",
        description: "Enter the caller-supplied member number.",
        target: memberNumberLocator(),
        valueFromParam: "memberId",
        risk: "safe",
        recovery: []
      },
      {
        id: "s3",
        type: "click",
        description: "Submit the member search.",
        target: findMemberLocator(),
        risk: "safe",
        recovery: [
          {
            whenTextIncludes: "Temporary host delay cleared",
            action: "retryStep",
            value: "s2",
            outcomeCode: "SESSION_INTERSTITIAL_DISMISSED"
          }
        ]
      },
      {
        id: "s4",
        type: "assert",
        description: "Classify the result screen before extraction.",
        expect: { kind: "notTextIncludes", value: "Permission denied" },
        risk: "safe",
        recovery: [
          { whenTextIncludes: "No member found", action: "businessOutcome", outcomeCode: "MEMBER_NOT_FOUND" },
          { whenTextIncludes: "Permission denied", action: "fail", outcomeCode: "PERMISSION_DENIED" },
          { whenTextIncludes: "Session timeout warning", action: "clickText", value: "Continue session", outcomeCode: "SESSION_INTERSTITIAL_DISMISSED" }
        ]
      },
      {
        id: "s5",
        type: "assert",
        description: "Verify that the account summary is visible.",
        expect: { kind: "textIncludes", value: "Account Summary" },
        risk: "safe",
        recovery: []
      },
      {
        id: "s6",
        type: "extract",
        description: "Extract the savings balance from the Savings account row.",
        outputKey: "savingsBalance",
        extract: { kind: "savingsBalanceFromTable" },
        target: {
          strategy: "tableCellNearText",
          value: "Savings",
          nearText: "Savings",
          fallback: [],
          robustness: "Targets the row by visible business label and extracts the balance cell, avoiding brittle tenant-specific IDs."
        },
        risk: "safe",
        recovery: []
      }
    ],
    checkpoint: {
      description: "The member detail Account Summary is visible before output extraction.",
      expect: { kind: "textIncludes", value: "Account Summary" }
    },
    reviewNotes: [
      "No concrete member IDs or credentials are persisted in the artifact.",
      "Primary locators prefer accessible label/role and visible business labels; CSS is fallback only.",
      "Artifact is vendor-base so tenant-specific overrides can replace locators without changing the contract."
    ],
    createdAt: nowIso()
  };
}
