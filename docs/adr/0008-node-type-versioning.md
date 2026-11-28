# ADR-0008: Node types are immutable per version

- Status: Accepted
- Date: 2026-11-28
- Deciders: Phong
- Related: docs/specs/plugin-sdk.md, docs/specs/workflow-schema.md

## Decision

- A node type is identified by `group.action@N`. Once released, inputs, outputs, config schema meaning and default behaviour of `@N` never change (bug fixes allowed if they don't change valid outputs).
- Breaking changes → new `@N+1`. Registry keeps every version loaded. Optional `migrate(configN) → configN+1` lets Studio offer "Upgrade node".
- Workflow files store the exact version.

## Consequences

Old workflows and published API versions keep working; the registry grows, which is acceptable.
