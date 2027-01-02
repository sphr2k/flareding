# Flareding – Agent Instructions

## API: one contract

Flareding follows the contract-first profile of
[ADR-025](https://github.com/sphr2k/architecture/blob/main/docs/adr/025-worker-applications.md)
and its [specification](https://github.com/sphr2k/architecture/blob/main/docs/specs/worker-applications.md).
The decision for this repository is [ADR-001](docs/adr/001-contract-first-and-app-kit.md).

- Every operation is defined once in `src/contract/` and implemented once in
  `src/api/router.ts`. Define the contract before the handler.
- `openapi` metadata gives an operation its REST route, `mcp.tool` makes it a
  tool. `restRouter`, `rpcRouter` and `mcpRouter` select explicitly what each
  transport serves. The type `RpcContract` is what the web UI can call.
- REST is the interface of linkding clients, pinned to linkding v1.47.0. Do not
  change its paths, statuses or fields. Operations that linkding does not have
  get no linkding route.
- Operations return the field names of linkding on all transports. Formats that
  only linkding needs live in `src/api/linkding/v1/`.
- Uploads, site icons and the Pinboard import stay outside the contract.
- Test a new operation on each transport that serves it. Preserve existing URLs
  and Durable Object storage IDs. Details: `docs/api-architecture.md`.

## UI: App Kit

The UI is built with [`@sphr2k/app-kit`](https://github.com/sphr2k/app-kit), which brings
the shell, the theme and Astryx as the only component library.

- Look for a component in the App Kit first, then in Astryx. Follow the App Kit's
  `DESIGN.md`. What several applications need belongs in the App Kit, not here.
- Use the components' props and the tokens of the theme. `src/ui/app.css` holds
  only the layout that has no component. Do not override the inside of components.
- Do not add Tailwind, shadcn/ui or a second component library.
- The UI calls the contract through `src/ui/api.ts` (oRPC and TanStack Query). It
  has no REST calls and imports only types from `src/contract/`.
- Search, tags, collection, sorting and page are in the URL. The chosen view is
  in local storage.
- The UI is in English.

## UI verification

- Validate changes with TypeScript checks, Vite+ lint/format/tests and a real Chromium browser test.
- Verify desktop and mobile layouts with **synthetic bookmarks only**; do not commit or expose private Pinboard data in tests, screenshots or logs.
- Test keyboard navigation, accessible names, focus, dark mode and overflowing/long titles.
- Do not treat typechecking alone as proof that the components are used correctly.

## Stack and infrastructure

- React 19 SPA with TanStack Router and Query, TypeScript 7, Vite+, Bun; Cloudflare Worker with SQLite Durable Object.
- Drizzle is the database schema source of truth; derive CRUD validation from Drizzle using Zod.
- oRPC v2 serves the contract as RPC, as linkding-compatible REST and as MCP tools.
- Use **`cf` CLI**, not Wrangler or Cloudflare MCP, for Cloudflare operations.
- A push to `main` publishes the Worker as a signed OCI package to GHCR. `sphr2k/cloud` deploys it by digest from `stacks/flareding` to the existing `flareding` Worker. Bindings, secrets and the domain are declared there.
- Never reimport private bookmarks or recreate the Durable Object as part of a UI change.
- Never commit API tokens, secrets, private exports or screenshots showing personal bookmarks.

## Card color

Bookmark cards may carry a gradient from the color of their favicon: 7% opacity,
fading to transparent over the surface of the card. Background color, hover and
focus states, borders and shadows stay those of the component. Favicons keep
their colors.

The favicon decides the hue, monochrome icons stay neutral, and missing icons use
the hash of the domain. Extraction uses a 16x16 canvas in the browser and a
memory cache per host.
