import { z } from "zod";

export const LocatorSchema = z.object({
  strategy: z.enum(["role", "label", "text", "css", "xpath", "tableCellNearText"]),
  value: z.string(),
  role: z.string().optional(),
  name: z.string().optional(),
  nearText: z.string().optional(),
  fallback: z.array(z.lazy(() => LocatorSchema)).default([]),
  robustness: z.string()
});

export const StepSchema = z.object({
  id: z.string(),
  type: z.enum(["navigate", "click", "fill", "press", "extract", "assert"]),
  description: z.string(),
  target: LocatorSchema.optional(),
  url: z.string().optional(),
  valueFromParam: z.string().optional(),
  outputKey: z.string().optional(),
  extract: z.object({
    kind: z.enum(["text", "regex", "savingsBalanceFromTable"]),
    pattern: z.string().optional()
  }).optional(),
  expect: z.object({
    kind: z.enum(["urlIncludes", "textIncludes", "notTextIncludes"]),
    value: z.string()
  }).optional(),
  recovery: z.array(z.object({
    whenTextIncludes: z.string(),
    action: z.enum(["clickText", "retryStep", "businessOutcome", "fail"]),
    value: z.string().optional(),
    outcomeCode: z.string().optional()
  })).default([]),
  risk: z.enum(["safe", "reversible", "risky"]).default("safe"),
  intent: z.string().optional()
});

export const CapabilityArtifactSchema = z.object({
  schemaVersion: z.literal("capability.v1"),
  capability: z.object({
    name: z.string(),
    version: z.string(),
    status: z.enum(["draft", "approved"]),
    summary: z.string(),
    vendorProduct: z.string(),
    tenantScope: z.object({
      kind: z.enum(["vendor-base", "tenant-override"]),
      tenantId: z.string().optional(),
      compatibleAppVersions: z.array(z.string())
    })
  }),
  contract: z.object({
    inputs: z.record(z.object({
      type: z.enum(["string", "number", "boolean"]),
      required: z.boolean(),
      sensitive: z.boolean().default(false),
      description: z.string()
    })),
    outputs: z.record(z.object({
      type: z.enum(["string", "number", "boolean", "object"]),
      sensitive: z.boolean().default(false),
      description: z.string()
    })),
    outcomes: z.array(z.object({
      code: z.string(),
      kind: z.enum(["success", "business", "recoverable", "failure"]),
      description: z.string()
    }))
  }),
  target: z.object({
    surface: z.enum(["web", "legacy-web", "desktop"]),
    entrypoint: z.string(),
    allowlistPolicyRef: z.string()
  }),
  steps: z.array(StepSchema),
  checkpoint: z.object({
    description: z.string(),
    expect: z.object({
      kind: z.enum(["urlIncludes", "textIncludes"]),
      value: z.string()
    })
  }),
  reviewNotes: z.array(z.string()),
  createdAt: z.string()
});

export function validateArtifact(artifact) {
  return CapabilityArtifactSchema.parse(artifact);
}
