import path from "node:path";
import { runDiscovery } from "./agent.js";
import { replayArtifact } from "./replay.js";
import { startTargetApp } from "./server.js";
import { PlaywrightSurface } from "./surface.js";
import { RunLogger } from "./logger.js";
import { demonstrateRiskyHandoff } from "./handoff.js";
import { parseArgs, readJson, ROOT, slug, writeJson } from "./util.js";
import { Policy } from "./policy.js";
import { redact } from "./redaction.js";

const command = process.argv[2];
const args = parseArgs(process.argv.slice(3));

try {
  if (command === "discover") await discoverCommand(args);
  else if (command === "replay") await replayCommand(args);
  else if (command === "demo") await demoCommand(args);
  else if (command === "demo-error") await demoErrorCommand(args);
  else if (command === "demo-handoff") await demoHandoffCommand(args);
  else {
    console.log(`Usage:
  npm run discover -- --goal "look up member 12345 and read their current savings balance" --member-id 12345 --offline
  npm run replay -- --artifact artifacts/member-savings-balance.capability.json --member-id 12345
  npm run demo
  npm run demo:error
  npm run demo:handoff`);
    process.exit(command ? 1 : 0);
  }
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}

async function discoverCommand(args) {
  const app = args["no-app"] ? null : await startTargetApp({ port: Number(args.port || 4100) });
  const target = args.target || `${app?.origin || "http://127.0.0.1:4100"}/members/search`;
  const runId = args["run-id"] || `discovery-${Date.now()}`;
  const logger = new RunLogger({ evidenceDir: path.join(ROOT, "evidence"), runId, kind: "discovery" });
  const surface = await new PlaywrightSurface({
    headless: args.headless !== "false",
    slowMo: Number(args.slowMo || 0),
    logger,
    policy: new Policy()
  }).open();
  try {
    const result = await runDiscovery({
      goal: args.goal || "look up member 12345 and read their current savings balance",
      target,
      memberId: String(args["member-id"] || "12345"),
      offline: Boolean(args.offline),
      maxSteps: Number(args["max-steps"] || 12),
      surface,
      logger
    });
    const log = logger.flush("log.json");
    console.log(JSON.stringify({ ...result, artifact: undefined, log }, null, 2));
  } finally {
    await surface.close();
    await app?.close();
  }
}

async function replayCommand(args) {
  const app = args["no-app"] ? null : await startTargetApp({ port: Number(args.port || 4100) });
  const artifactPath = path.resolve(ROOT, args.artifact || "artifacts/member-savings-balance.capability.json");
  const artifact = readJson(artifactPath);
  const runId = args["run-id"] || `replay-${slug(String(args["member-id"] || "member"))}-${Date.now()}`;
  const logger = new RunLogger({ evidenceDir: path.join(ROOT, "evidence"), runId, kind: "replay" });
  const surface = await new PlaywrightSurface({
    headless: args.headless !== "false",
    slowMo: Number(args.slowMo || 0),
    logger,
    policy: new Policy()
  }).open();
  try {
    const result = await replayArtifact({
      artifact,
      params: { memberId: String(args["member-id"] || "12345") },
      surface,
      logger
    });
    const log = logger.flush("log.json");
    console.log(JSON.stringify({ ...result, log }, null, 2));
  } finally {
    await surface.close();
    await app?.close();
  }
}

async function demoCommand(args) {
  const app = await startTargetApp({ port: Number(args.port || 4100) });
  try {
    const target = `${app.origin}/members/search`;
    const discovery = await runDiscoveryInOpenApp({ target, memberId: "12345", runId: "demo-discovery", offline: true });
    const success = await replayInOpenApp({ artifactPath: discovery.artifactPath, memberId: "12345", runId: "demo-replay-success" });
    const notFound = await replayInOpenApp({ artifactPath: discovery.artifactPath, memberId: "00000", runId: "demo-replay-not-found" });
    console.log(JSON.stringify({
      artifactPath: discovery.artifactPath,
      discovery: discovery.status,
      replaySuccess: success,
      replayNotFound: notFound
    }, null, 2));
  } finally {
    await app.close();
  }
}

async function demoErrorCommand(args) {
  const app = await startTargetApp({ port: Number(args.port || 4100) });
  try {
    const artifactPath = path.join(ROOT, "artifacts", "member-savings-balance.capability.json");
    if (!exists(artifactPath)) {
      await runDiscoveryInOpenApp({ target: `${app.origin}/members/search`, memberId: "12345", runId: "demo-error-discovery", offline: true });
    }
    const denied = await replayInOpenApp({ artifactPath, memberId: "99999", runId: "demo-replay-permission-denied" });
    console.log(JSON.stringify(denied, null, 2));
  } finally {
    await app.close();
  }
}

async function demoHandoffCommand(args) {
  const app = await startTargetApp({ port: Number(args.port || 4100) });
  const runId = "demo-handoff";
  const logger = new RunLogger({ evidenceDir: path.join(ROOT, "evidence"), runId, kind: "handoff" });
  const surface = await new PlaywrightSurface({
    headless: args.manual ? false : true,
    slowMo: Number(args.slowMo || 0),
    logger,
    policy: new Policy()
  }).open();
  try {
    const result = await demonstrateRiskyHandoff({
      surface,
      logger,
      autoOperator: !args.manual
    });
    const log = logger.flush("log.json");
    writeJson(path.join(ROOT, "evidence", "demo-handoff-result.json"), redact(result));
    console.log(JSON.stringify(redact({ ...result, log }), null, 2));
  } finally {
    await surface.close();
    await app.close();
  }
}

async function runDiscoveryInOpenApp({ target, memberId, runId, offline }) {
  const logger = new RunLogger({ evidenceDir: path.join(ROOT, "evidence"), runId, kind: "discovery" });
  const surface = await new PlaywrightSurface({ headless: true, logger, policy: new Policy() }).open();
  try {
    const result = await runDiscovery({
      goal: `look up member ${memberId} and read their current savings balance`,
      target,
      memberId,
      offline,
      surface,
      logger
    });
    logger.flush("log.json");
    return result;
  } finally {
    await surface.close();
  }
}

async function replayInOpenApp({ artifactPath, memberId, runId }) {
  const logger = new RunLogger({ evidenceDir: path.join(ROOT, "evidence"), runId, kind: "replay" });
  const surface = await new PlaywrightSurface({ headless: true, logger, policy: new Policy() }).open();
  try {
    const artifact = readJson(artifactPath);
    const result = await replayArtifact({ artifact, params: { memberId }, surface, logger });
    logger.flush("log.json");
    return result;
  } finally {
    await surface.close();
  }
}

function exists(file) {
  try {
    return !!readJson(file);
  } catch {
    return false;
  }
}
