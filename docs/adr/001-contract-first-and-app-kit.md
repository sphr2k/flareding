# ADR-001: One oRPC contract and the App Kit

Status: accepted

## Context

Flareding serves three kinds of callers: its web UI, linkding clients such as browser extensions, and MCP clients. REST and MCP each have their own definitions and handlers for the same operations. The web UI uses Adobe React Spectrum 2 and its own session login, while the other applications share the [App Kit](https://github.com/sphr2k/app-kit).

Linkding clients have to keep working, so their paths, fields and statuses are fixed.

## Decision

Flareding follows the contract-first profile of [ADR-025](https://github.com/sphr2k/architecture/blob/main/docs/adr/025-worker-applications.md) and the common shell of [ADR-027](https://github.com/sphr2k/architecture/blob/main/docs/adr/027-common-shell.md).

- **One contract, one router.** Every operation is defined and implemented once. Each transport serves an explicit selection:

  | Transport | Caller                                                | Sign-in                   |
  | --------- | ----------------------------------------------------- | ------------------------- |
  | `/rpc`    | Web UI, through the oRPC `RPCLink` and TanStack Query | Cloudflare Access         |
  | `/api`    | Linkding clients, through OpenAPI routes              | API token                 |
  | `/mcp`    | MCP clients, through `@orpc/mcp`                      | Cloudflare Access for MCP |

- **Linkding is a set of routes, not a separate adapter.** All transports return the field names of linkding. Only formats that linkding alone needs, such as pagination links, stay in `src/api/linkding/v1/`.
- **The web UI uses the App Kit** with TanStack Router. It offers cards, a list and a detail view, and remembers the choice. Spectrum goes away. A component that is missing in the App Kit is added there.
- **Cloudflare Access is the only sign-in of the web UI.** The session cookie and the token login go away. API tokens stay.

The data model and the Durable Object do not change.

## Alternatives

- **A contract for the UI and a separate linkding adapter.** The UI could use field names of its own, but every operation would exist twice and differ from the other applications.
- **Keeping Spectrum.** This saves the rewrite, but Flareding would maintain its own shell, theme and sign-in.

## Consequences

- MCP tools change once: results are the same objects as in REST, and some inputs have new names.
- The web UI requires a new sign-in after the change and works only behind Access.
- Linkding field names reach the UI and MCP. A change to them is a change to the linkding interface.
- Updates of the App Kit, Astryx and oRPC have to fit together, because the App Kit pins their versions.
