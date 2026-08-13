import path from "node:path";
import { ensureDir, nowIso, writeJson } from "./util.js";
import { redact } from "./redaction.js";

export class RunLogger {
  constructor({ evidenceDir, runId, kind }) {
    this.evidenceDir = evidenceDir;
    this.runId = runId;
    this.kind = kind;
    this.events = [];
    ensureDir(evidenceDir);
  }

  event(type, data = {}) {
    const entry = {
      ts: nowIso(),
      runId: this.runId,
      kind: this.kind,
      type,
      data: redact(data)
    };
    this.events.push(entry);
    return entry;
  }

  file(name) {
    return path.join(this.evidenceDir, `${this.runId}-${name}`);
  }

  flush(name = "log.json") {
    const file = this.file(name);
    writeJson(file, this.events);
    return file;
  }
}
