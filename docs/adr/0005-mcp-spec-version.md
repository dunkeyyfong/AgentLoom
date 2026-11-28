# ADR-0005: Target MCP spec 2026-07-28 with backward compatibility

- Status: Accepted
- Date: 2026-11-28
- Deciders: Phong
- Related: docs/specs/mcp.md

## Context

MCP 2026-07-28 makes the protocol stateless: no initialize handshake, no `Mcp-Session-Id`, protocol version and client capabilities travel per request in `_meta`, Streamable HTTP POSTs carry `Mcp-Method` / `Mcp-Name` headers, the GET stream endpoint and SSE resumability are removed, results carry `resultType`. Many servers still speak 2025-11-25.

## Decision

- Use the official `@modelcontextprotocol/sdk` (TypeScript).
- Client: speak 2026-07-28 first; fall back to 2025-11-25 when a server rejects the version (`400 UnsupportedProtocolVersionError`) or is stdio-legacy.
- Server (`/mcp`): implement 2026-07-28; accept 2025-11-25 clients while the SDK supports it.
- Stateful needs use explicit handles returned by tools (e.g. `run_id`), never protocol sessions.

## Consequences

- MCP server runs behind a plain load balancer in headless mode.
- Test matrix includes fake servers for both versions.
