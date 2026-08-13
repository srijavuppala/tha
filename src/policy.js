import path from "node:path";
import { readJson, ROOT } from "./util.js";

export class Policy {
  constructor(config = readJson(path.join(ROOT, "config", "policy.json"))) {
    this.config = config;
  }

  assertTargetAllowed(targetUrl) {
    const url = new URL(targetUrl);
    if (!this.config.allowedOrigins.includes(url.origin)) {
      throw new PolicyError("TARGET_ORIGIN_DENIED", `Origin ${url.origin} is not allowlisted.`);
    }
    if (!this.config.allowedPathPrefixes.some((prefix) => url.pathname.startsWith(prefix))) {
      throw new PolicyError("TARGET_PATH_DENIED", `Path ${url.pathname} is not allowlisted.`);
    }
  }

  assertActionAllowed(action) {
    if (!this.config.allowedActions.includes(action.type)) {
      throw new PolicyError("ACTION_DENIED", `Action type ${action.type} is not allowlisted.`);
    }
    if (action.risk === "risky" || this.config.riskyActions.includes(action.intent)) {
      throw new PolicyError("RISKY_ACTION_REQUIRES_HUMAN", `Risky action ${action.intent || action.type} requires human approval.`);
    }
    if (action.type === "navigate") this.assertTargetAllowed(action.url);
  }
}

export class PolicyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PolicyError";
    this.code = code;
  }
}
