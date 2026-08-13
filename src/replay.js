import { Policy, PolicyError } from "./policy.js";
import { validateArtifact } from "./schema.js";

export async function replayArtifact({ artifact, params, surface, logger }) {
  const parsed = validateArtifact(artifact);
  validateInputs(parsed, params);
  const policy = new Policy();
  const outputs = {};
  const recoveries = [];

  logger.event("replay.start", {
    capability: parsed.capability.name,
    version: parsed.capability.version,
    params
  });

  try {
    let index = 0;
    const retryCounts = new Map();
    while (index < parsed.steps.length) {
      const step = parsed.steps[index];
      logger.event("replay.step.start", { stepId: step.id, description: step.description });

      const preRecovery = await classifyRecovery({ step, surface, logger });
      if (preRecovery?.terminal) return finish(preRecovery.result, logger);
      if (preRecovery?.resume) {
        recoveries.push(preRecovery.event);
      }

      try {
        const value = await surface.act(step, params);
        if (step.type === "extract" && step.outputKey) outputs[step.outputKey] = value;
      } catch (error) {
        const recovery = await classifyRecovery({ step, surface, logger, error });
        if (recovery?.terminal) return finish(recovery.result, logger);
        if (recovery?.retryStepId) {
          const count = retryCounts.get(recovery.retryStepId) || 0;
          if (count >= 1) throw error;
          retryCounts.set(recovery.retryStepId, count + 1);
          const targetIndex = parsed.steps.findIndex((candidate) => candidate.id === recovery.retryStepId);
          if (targetIndex >= 0) {
            recoveries.push(recovery.event);
            index = targetIndex;
            continue;
          }
        }
        if (recovery?.resume) recoveries.push(recovery.event);
        else throw error;
      }

      logger.event("replay.step.success", { stepId: step.id });
      index += 1;
    }

    await surface.assert(parsed.checkpoint.expect);
    return finish({
      status: "success",
      outcomeCode: "OK",
      outputs,
      recoveries
    }, logger);
  } catch (error) {
    const screenshot = logger.file("failure.png");
    await surface.screenshot(screenshot).catch(() => {});
    const result = {
      status: "failure",
      outcomeCode: error instanceof PolicyError ? "POLICY_BLOCKED" : "UNEXPECTED_STATE",
      error: {
        name: error.name,
        message: error.message
      },
      screenshot
    };
    return finish(result, logger);
  }
}

async function classifyRecovery({ step, surface, logger, error }) {
  const text = await surface.page.locator("body").innerText({ timeout: 1000 }).catch(() => "");
  for (const recovery of step.recovery || []) {
    if (!text.includes(recovery.whenTextIncludes)) continue;
    const event = {
      stepId: step.id,
      outcomeCode: recovery.outcomeCode,
      observed: recovery.whenTextIncludes,
      action: recovery.action
    };
    logger.event("replay.recovery.detected", { ...event, triggeringError: error?.message });
    if (recovery.action === "businessOutcome") {
      return {
        terminal: true,
        result: {
          status: "business",
          outcomeCode: recovery.outcomeCode,
          message: recovery.whenTextIncludes
        }
      };
    }
    if (recovery.action === "fail") {
      return {
        terminal: true,
        result: {
          status: "failure",
          outcomeCode: recovery.outcomeCode,
          error: {
            stepId: step.id,
            expected: step.expect,
            observed: recovery.whenTextIncludes
          }
        }
      };
    }
    if (recovery.action === "clickText") {
      await surface.page.getByText(recovery.value).click({ timeout: 3000 });
      return { resume: true, event };
    }
    if (recovery.action === "retryStep") {
      return { retryStepId: recovery.value, event };
    }
  }
  return null;
}

function validateInputs(artifact, params) {
  for (const [name, input] of Object.entries(artifact.contract.inputs)) {
    if (input.required && (params[name] == null || params[name] === "")) {
      throw new Error(`Missing required input ${name}`);
    }
    if (input.type === "string" && typeof params[name] !== "string") {
      throw new Error(`Input ${name} must be a string`);
    }
  }
}

function finish(result, logger) {
  logger.event("replay.finish", result);
  return result;
}
