// Enforces the package dependency direction in docs/ARCHITECTURE.md §2.
// "allowed" lists the workspace packages each package MAY import directly.
// `schema` is importable by every TS package (packages/schema/AGENTS.md: "shared by every package").
// Changing an arrow here = changing ARCHITECTURE.md §2 in the same PR.

/** @type {Record<string, string[]>} */
const allowed = {
  "packages/schema": [],
  "packages/expr": ["schema"],
  "packages/db": ["schema"],
  "packages/engine": ["schema", "expr", "db"],
  "packages/providers": ["schema"],
  "packages/cli-agents": ["schema", "providers"],
  "packages/mcp": ["schema"],
  "packages/sdk": ["schema", "engine"],
  "packages/nodes-core": ["schema", "sdk", "providers", "mcp"],
  "packages/nodes-media": ["schema", "sdk", "providers", "mcp"],
  "packages/nodes-image": ["schema", "sdk", "providers", "mcp"],
  "packages/core": [
    "schema",
    "db",
    "sdk",
    "engine",
    "providers",
    "cli-agents",
    "mcp",
    "nodes-core",
    "nodes-media",
    "nodes-image",
  ],
  "packages/client": ["schema"],
  "packages/react": ["schema", "client"],
  // apps/server mounts the /mcp route factory from packages/mcp (apps/server/AGENTS.md).
  "apps/server": ["schema", "core", "mcp"],
  "apps/cli": ["schema", "core", "server"],
  // Studio talks to the server over HTTP/WS only.
  "apps/web": ["schema", "expr", "client", "react"],
  "apps/docs": [], // static docs site: no workspace imports
};

const toPath = (name) => (name === "server" ? "apps/server" : `packages/${name}`);
const escapeRe = (s) => s.replace(/[/\\^$.*+?()[\]{}|-]/g, "\\$&");

const layerRules = Object.entries(allowed).map(([from, deps]) => {
  const ok = [from, ...deps.map(toPath)].map((p) => `${escapeRe(p)}/`).join("|");
  return {
    name: `layer:${from}`,
    comment: `${from} may only import: ${deps.join(", ") || "(nothing but zod)"} — docs/ARCHITECTURE.md §2`,
    severity: "error",
    from: { path: `^${escapeRe(from)}/` },
    to: { path: "^(packages|apps)/", pathNot: `^(${ok})` },
  };
});

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "not-to-unresolvable",
      severity: "error",
      from: {},
      // astro:* are virtual modules provided by Astro at build time (apps/docs).
      to: { couldNotResolve: true, pathNot: "^astro:" },
    },
    {
      name: "schema-only-zod",
      comment: "packages/schema: only runtime dependency is zod, and it must run in the browser",
      severity: "error",
      from: {
        path: "^packages/schema/",
        pathNot: "(^packages/[^/]+/tests/|/vitest\\.config\\.ts$)",
      },
      to: {
        dependencyTypes: ["npm", "npm-dev", "npm-optional", "npm-peer", "core"],
        dependencyTypesNot: ["type-only"],
        pathNot: "node_modules/zod/",
      },
    },
    {
      name: "expr-browser-safe",
      comment: "packages/expr runs in Studio too (extractRefs): no Node built-ins outside tests",
      severity: "error",
      from: { path: "^packages/expr/", pathNot: "(^packages/[^/]+/tests/|/vitest\\.config\\.ts$)" },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "no-mastra",
      comment: "ADR-0006 (Accepted): own engine, no Mastra code in the product",
      severity: "error",
      from: {},
      to: { path: "(^|/)node_modules/@mastra/" },
    },
    ...layerRules,
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)(dist|\\.astro)/" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.depcruise.json" },
    combinedDependencies: true,
    enhancedResolveOptions: {
      // Resolve workspace packages to their TS sources, not built dist/.
      conditionNames: ["@agentloom/source", "import", "types", "default"],
      exportsFields: ["exports"],
      mainFields: ["module", "main", "types"],
      extensions: [".ts", ".tsx", ".js", ".mjs", ".cjs", ".d.ts"],
    },
  },
};
