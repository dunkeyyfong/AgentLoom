# ADR-0010: For each / Loop bodies are child nodes with `parentId`

- Status: Accepted
- Date: 2026-11-28
- Deciders: Phong
- Related: docs/specs/workflow-schema.md §2–3 and §7, docs/specs/execution-engine.md §1 and §9, docs/specs/plugin-sdk.md §1, ROADMAP M1-01

## Context

`logic.foreach@1` and `logic.loop_until@1` run a group of nodes once per item or iteration. The engine spec talks about "sub-graphs", but `workflow-schema.md` never said how a body is stored in the workflow JSON. The compiler (M1-01) and Studio (M1-10) both need this answer. The ADR-0006 spike used a placeholder (`config.body: [ids]`).

## Options

1. **`parentId` on the child node.** The child nodes stay in the flat `nodes` list and name their container. This is how React Flow sub-flows work, so Studio draws the For each frame around its children directly. It is one optional field, and the same rule works for Loop.
2. **`config.body: [nodeIds]` on the container.** No new field. But the graph structure would hide in one node type's config, so the engine and Studio would have to read a config field for every container type.
3. **A nested workflow (`nodes` + `edges`) inside the container's config.** The body is fully isolated, but references to outer nodes and editing it on the canvas both get harder.

## Decision

Option 1, chosen by Phong on 2026-11-28.

- **Child nodes.** `NodeInstance.parentId` names the container. The child's `position` is relative to its parent.
- **Container types.** A node type becomes a container by declaring `body: { inputs, outputs }` in its metadata:
  - `body.outputs` are offered to the children (For each: `item`, `index`);
  - `body.inputs` are fed by the direct children (For each: `result`);
  - body port names must differ from the type's outer port names.
- **Edges.** An edge from a node in an outer scope into a body is allowed. An edge from a body to the outside is rejected (`GRAPH_INVALID` `edge_crosses_scope`): a value inside the body exists once per item, so it can only leave through the container's body inputs.

## Consequences

- **Schema:**
  - `NodeInstance.parentId?` and `NodeDefinitionMeta.body?` are added.
  - The new code `GRAPH_INVALID` covers dangling edges, unknown ports, too many edges on a port, a bad `parentId`, and scope violations.
  - `schemaVersion` stays `1.0`: the field is optional, documents without it stay valid, and no version has shipped yet.
- **Compiler and plan.** The compiler plans each container's body as its own sub-plan (`ExecutionPlan.subgraphs`), and containers can nest. Checkpoints per ForEach item (execution-engine §9) are kept per child node and item.
- **Studio** renders containers as React Flow parent nodes. Dragging a node into the frame sets `parentId`.
- `ui.groups` stays purely visual and has no effect on execution.
