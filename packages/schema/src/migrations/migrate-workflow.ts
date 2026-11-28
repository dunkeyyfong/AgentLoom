import { AgentLoomError } from "../agentloom-error.js";
import { CURRENT_SCHEMA_VERSION } from "../workflow.js";

type RawDoc = Record<string, unknown>;
type Migration = { to: string; up(doc: RawDoc): RawDoc };

/**
 * `fromVersion → migration`. Empty while 1.0 is the only version. When `schemaVersion` changes, add
 * an entry here (workflow-schema §8) and a fixture of the old version under `tests/fixtures/workflows`.
 */
export const WORKFLOW_MIGRATIONS: Readonly<Record<string, Migration>> = {};

/** Upgrades a raw workflow document to `CURRENT_SCHEMA_VERSION`. Does not validate the result. */
export function migrateWorkflow(
  doc: unknown,
  migrations: Readonly<Record<string, Migration>> = WORKFLOW_MIGRATIONS,
): unknown {
  if (typeof doc !== "object" || doc === null || Array.isArray(doc)) return doc;
  let current = { ...doc } as RawDoc; // object, non-null, non-array checked above
  for (let guard = 0; guard < 100; guard++) {
    const version = current.schemaVersion;
    if (version === CURRENT_SCHEMA_VERSION || version === undefined) return current;
    const step = typeof version === "string" ? migrations[version] : undefined;
    if (!step) {
      throw new AgentLoomError({
        code: "WORKFLOW_SCHEMA_UNSUPPORTED",
        message: `Unsupported workflow schemaVersion ${JSON.stringify(version)}`,
        hint: `This app reads schemaVersion ${CURRENT_SCHEMA_VERSION}. Update AgentLoom to open newer files.`,
        details: { schemaVersion: String(version), supported: CURRENT_SCHEMA_VERSION },
      });
    }
    current = { ...step.up(current), schemaVersion: step.to };
  }
  throw new AgentLoomError({
    code: "WORKFLOW_SCHEMA_UNSUPPORTED",
    message: "Workflow migration did not converge",
  });
}
