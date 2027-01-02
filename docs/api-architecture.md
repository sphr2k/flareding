# API architecture: one contract, several transports

Flareding follows the contract-first profile of
[ADR-025](https://github.com/sphr2k/architecture/blob/main/docs/adr/025-worker-applications.md).

| Part                                                                  | File                      |
| --------------------------------------------------------------------- | ------------------------- |
| Operations with input, output, errors and metadata                    | `src/contract/index.ts`   |
| Shared Zod schemas, derived from Drizzle where possible               | `src/contract/schemas.ts` |
| Handlers and the selection for each transport                         | `src/api/router.ts`       |
| Formats of linkding: page links, favicon URLs, search syntax, uploads | `src/api/linkding/v1/`    |
| MCP server                                                            | `src/mcp/server.ts`       |

| Transport       | Selection    | Sign-in                                    |
| --------------- | ------------ | ------------------------------------------ |
| REST at `/api/` | `restRouter` | API token or browser session               |
| MCP at `/mcp`   | `mcpRouter`  | Signed Access token of the MCP application |

Handlers call the Durable Object, which owns the data and its rules. An
operation that is missing from a selection is unreachable there.

## Rules

1. REST is pinned to linkding **v1.47.0**. See the
   [compatibility contract](linkding-api-compatibility.md).
2. `GET /api/tags/` returns tags used by active bookmarks by default.
   `include_archived=true` adds tags used only by archived bookmarks.
   `include_unused=true` independently adds tags with no bookmark associations.
   Both parameters default to `false`; filtering happens before pagination.
   This intentionally differs from upstream linkding's full tag catalog.
3. MCP tools return the same objects as REST. Lists are `{count, results}`
   without page links. A missing entry is a tool error with the code `NOT_FOUND`.

## Unified search and URL state

The operation `bookmarks.search`, served as `POST /api/bookmarks/search/` and as
the tool `search_bookmarks`, accepts `{query, tags: string[], bundle, view, limit, offset}`
and returns `{count, results}` with linkding bookmark objects.
It evaluates every tag in `tags` as an indexed SQL EXISTS predicate, combined
with AND. Free text searches title, URL, description and notes as before.
The linkding list `/api/bookmarks/` keeps its own query syntax.

The browser search editor supports `tag:foo` and `tag:"foo bar"` tokens;
native Spectrum suggestions can select names with spaces. Filters appear as
removable chips. Search state is bookmarkable as `?q=...&tag=...&tag=...`
with optional `view` and `offset` parameters, and supports popstate.
Never encode session tokens or private bookmark data in these URLs.
