import { parseArgs } from "node:util";

/** Commands from packaging.md §1 that later milestones implement. */
export const PLANNED_COMMANDS: Readonly<Record<string, string>> = {
  dev: "M5-02",
  run: "M2-15",
  mcp: "M2-10",
  serve: "M5-09",
  engines: "M3-02",
  export: "M5-03",
  doctor: "M2-01",
};

export type CliCommand =
  | { kind: "start"; port?: string; host?: string; dataDir?: string }
  | { kind: "help" }
  | { kind: "version" }
  | { kind: "planned"; name: string; milestone: string }
  | { kind: "error"; message: string };

export const USAGE = `Usage: agentloom <command> [options]

Commands:
  start     Start AgentLoom (Studio + API) on http://127.0.0.1:4777

Options for start:
  --port <n>          Port (default 4777, env AGENTLOOM_PORT)
  --host <addr>       Address to listen on (default 127.0.0.1, env AGENTLOOM_HOST)
  --data-dir <path>   Data folder (default ~/.agentloom, env AGENTLOOM_DATA_DIR)

  -h, --help          Show this help
  -v, --version       Show the version
`;

/** Parses `agentloom …` arguments (without `node` and the script path). Never throws. */
export function parseCli(argv: readonly string[]): CliCommand {
  const [name, ...rest] = argv;
  if (name === undefined || name === "-h" || name === "--help" || name === "help") {
    return { kind: "help" };
  }
  if (name === "-v" || name === "--version") return { kind: "version" };
  const milestone = PLANNED_COMMANDS[name];
  if (milestone !== undefined) return { kind: "planned", name, milestone };
  if (name !== "start") return { kind: "error", message: `Unknown command "${name}"` };
  try {
    const { values } = parseArgs({
      args: [...rest],
      options: {
        port: { type: "string" },
        host: { type: "string" },
        "data-dir": { type: "string" },
        help: { type: "boolean", short: "h" },
      },
      strict: true,
      allowPositionals: false,
    });
    if (values.help) return { kind: "help" };
    return {
      kind: "start",
      ...(values.port === undefined ? {} : { port: values.port }),
      ...(values.host === undefined ? {} : { host: values.host }),
      ...(values["data-dir"] === undefined ? {} : { dataDir: values["data-dir"] }),
    };
  } catch (err) {
    return { kind: "error", message: err instanceof Error ? err.message : String(err) };
  }
}
