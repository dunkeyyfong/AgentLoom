#!/usr/bin/env node
// agentloom — AgentLoom CLI (packaging.md §1). Only `start` exists so far; see PLANNED_COMMANDS.
import { isAgentLoomError } from "@agentloom/schema";
import { loadConfig, SERVER_VERSION, startServer } from "@agentloom/server";
import { parseCli, USAGE } from "./parse-cli.js";

async function main(): Promise<number> {
  const cmd = parseCli(process.argv.slice(2));
  switch (cmd.kind) {
    case "help":
      process.stdout.write(USAGE);
      return 0;
    case "version":
      process.stdout.write(`${SERVER_VERSION}\n`);
      return 0;
    case "planned":
      process.stderr.write(
        `"agentloom ${cmd.name}" is not available yet (ROADMAP ${cmd.milestone}).\n`,
      );
      return 2;
    case "error":
      process.stderr.write(`${cmd.message}\n\n${USAGE}`);
      return 2;
    case "start": {
      const config = loadConfig(process.env, cmd);
      const server = await startServer(config);
      process.stdout.write(
        `AgentLoom is running at ${server.url}\nData folder: ${config.dataDir}\n`,
      );
      if (server.masterKeyWarning) process.stderr.write(`Warning: ${server.masterKeyWarning}\n`);
      const shutdown = (): void => {
        server.close().then(
          () => process.exit(0),
          () => process.exit(1),
        );
      };
      process.once("SIGTERM", shutdown);
      process.once("SIGINT", shutdown);
      return -1; // keep running until a signal arrives
    }
  }
}

main().then(
  (code) => {
    if (code >= 0) process.exitCode = code;
  },
  (err: unknown) => {
    // Plain message + fix, never a stack trace (AGENTS.md §4).
    if (isAgentLoomError(err)) {
      process.stderr.write(`Error: ${err.message}\n${err.hint ? `Fix: ${err.hint}\n` : ""}`);
    } else {
      process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    }
    process.exitCode = 1;
  },
);
