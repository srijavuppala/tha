import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { PolicyError } from "./policy.js";
import { ensureDir, nowIso, ROOT, writeJson, withTimeout } from "./util.js";

export async function requestHumanIntervention({ surface, logger, reason, capability, stepId, autoOperator = false }) {
  const operatorDir = path.join(ROOT, "operator");
  ensureDir(operatorDir);
  const resumePath = path.join(operatorDir, "resume.json");
  if (fs.existsSync(resumePath)) fs.unlinkSync(resumePath);

  const screenshot = logger.file("handoff.png");
  await surface.screenshot(screenshot);
  const request = {
    id: `int-${randomUUID().slice(0, 8)}`,
    createdAt: nowIso(),
    status: "waiting_for_operator",
    controlOwner: "human",
    capability,
    stepId,
    reason,
    liveSession: {
      url: surface.page.url(),
      note: "Automation is paused; the browser context remains open for operator control."
    },
    evidence: { screenshot }
  };
  writeJson(path.join(operatorDir, "session.json"), request);
  logger.event("handoff.requested", request);

  if (autoOperator) {
    const operatorPage = await surface.context.newPage();
    await operatorPage.goto("http://127.0.0.1:4100/operator", { waitUntil: "domcontentloaded" });
    await operatorPage.getByLabel("Operator notes").fill("Demo operator reviewed the same browser context and returned control.");
    await operatorPage.getByRole("button", { name: "Return control to automation" }).click();
    await operatorPage.close();
  } else {
    console.log("Human intervention requested.");
    console.log("Open http://127.0.0.1:4100/operator, review the live session, then click Return control to automation.");
  }

  const resume = await withTimeout(waitForResume(resumePath), 120000, "Timed out waiting for human operator resume.");
  logger.event("handoff.resumed", resume);
  return {
    status: "resumed",
    controlOwner: "automation",
    intervention: request,
    resume
  };
}

export async function demonstrateRiskyHandoff({ surface, logger, autoOperator = false }) {
  await surface.act({ type: "navigate", url: "http://127.0.0.1:4100/members/12345", risk: "safe" });
  const riskyAction = {
    type: "click",
    intent: "openSubAccount",
    risk: "risky",
    target: {
      strategy: "role",
      role: "button",
      name: "Open New Sub-Account",
      value: "Open New Sub-Account",
      fallback: [],
      robustness: "Visible servicing action button; intentionally classified risky by policy."
    }
  };

  try {
    await surface.act(riskyAction);
  } catch (error) {
    if (!(error instanceof PolicyError)) throw error;
    logger.event("policy.blocked", { code: error.code, message: error.message });
    return await requestHumanIntervention({
      surface,
      logger,
      reason: error.message,
      capability: "open_sub_account_demo",
      stepId: "risk-approval",
      autoOperator
    });
  }
  throw new Error("Risky action was not blocked by policy.");
}

async function waitForResume(resumePath) {
  while (true) {
    if (fs.existsSync(resumePath)) {
      return JSON.parse(fs.readFileSync(resumePath, "utf8"));
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
