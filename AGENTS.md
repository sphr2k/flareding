# Flareding – Agent Instructions

## API boundaries: Linkding compatibility vs. additive Flareding overlays

- The **Linkding v1** API contracts/routes live exclusively in
  `src/api/linkding/v1/` and preserve the upstream-style `/api/bookmarks/`,
  `/api/tags/`, etc. Public compatibility is pinned to linkding v1.47.0.
- A Flareding feature **must not change Linkding request/response schemas or
  semantics**. Keep compatibility behavior untouched and add new behavior under
  `src/api/flareding/v1/` with explicit versioned `/api/flareding/v1/*`
  routes, Zod schemas and typed frontend clients. Never add vendor-specific
  query parameters to a Linkding endpoint to implement a Flareding feature.
- The versioned overlay may reuse Linkding DTOs and shared database services,
  but not modify upstream DTOs. Changes to an existing overlay remain additive;
  incompatible changes need a new Flareding API version.
- MCP is a separate, typed Flareding-owned tool surface; its options should be
  consistent with the overlay (`include_archived` wire vs. `includeArchived`
  internal boolean). Auth/session infrastructure is separate from both REST
  contracts. Details: `docs/api-architecture.md`.
- Add compatibility conformance tests and overlay-specific behavior tests
  whenever adding a new endpoint or filter. Preserve all existing URLs and DO
  storage IDs; migrations are not part of an API overlay refactor.

## UI: Adobe React Spectrum 2 first

Flareding uses **Adobe React Spectrum 2** (`@react-spectrum/s2`) as its **sole UI component and design system**.

**Mandatory implementation order:**

1. Look up the relevant **official Adobe React Spectrum 2 documentation**, including recommended UX patterns, component anatomy, slots and responsive behavior.
2. Compose the UI using the **documented Spectrum 2 components and supported props** (including layouts, variants, sizes, density and collection APIs).
3. Use **Spectrum 2 design tokens and its `style()` macro** for component composition and layout adjustments.
4. Use custom CSS **only for the outer application shell** when there is no appropriate Spectrum 2 layout primitive.

**Do not**:

- Reimplement cards, toolbars, dialogs, menus, list items, selection behavior, focus management or other controls with custom HTML/CSS when Spectrum 2 provides them.
- Override internal Spectrum component selectors, DOM structure, CSS grid tracks, spacing or typography to work around a component used incorrectly.
- Add Tailwind, shadcn/ui or a second component/design system.
- Invent ad hoc spacing, colors or typography when Spectrum tokens exist.
- Build a faux compound input by wrapping a Spectrum ComboBox and TagGroup
  inside a bordered flex-wrap shell. Keep each native field visually intact,
  and render selected tag filters in a separate Spectrum TagGroup below it.
- Intercept native ComboBox ArrowDown, Enter, or Escape behavior from a parent
  container. Leave option navigation and selection to Spectrum/React Aria.

**Preferred examples:** `CardView`/`Card` for bookmarks, `ListView` with documented `Image`/`Text` slots, `SearchField`, `Tabs`, `SegmentedControl`, `ActionMenu`, `DialogTrigger`/`Dialog` and native Spectrum collection/selection patterns.

Choose the appropriate **documented variant or layout** rather than patching internals. For example, cards of different content heights can use `CardView layout="waterfall"`. Responsive experiences should use the supported component capabilities and semantic layout, not handcrafted imitation components.

If Spectrum 2 genuinely lacks a needed capability, explain and document the exception **before** implementing custom UI. Keep any exception minimal and aligned with Spectrum accessibility and tokens.

## UI verification

- Validate changes with TypeScript checks, Vite+ lint/format/tests and a real Chromium browser test.
- Verify desktop and mobile layouts with **synthetic bookmarks only**; do not commit or expose private Pinboard data in tests, screenshots or logs.
- Test keyboard navigation, accessible names, focus, dark mode and overflowing/long titles.
- Do not treat typechecking alone as proof that the chosen Spectrum component anatomy is correct.

## Stack and infrastructure

- React 19 SPA, TypeScript 7, Vite+, Bun; Cloudflare Worker with SQLite Durable Object.
- Drizzle is the database schema source of truth; derive CRUD validation from Drizzle using Zod.
- oRPC v2 serves the linkding-compatible REST API.
- Use **`cf` CLI**, not Wrangler or Cloudflare MCP, for Cloudflare operations.
- A push to `main` publishes the Worker as a signed OCI package to GHCR. `sphr2k/cloud` deploys it by digest from `stacks/flareding` to the existing `flareding-staging` Worker. Bindings, secrets and the domain are declared there.
- Never reimport private bookmarks or recreate the Durable Object as part of a UI change.
- Never commit API tokens, session secrets, private exports or screenshots showing personal bookmarks.

## Approved Card color exception

Bookmark cards may use a favicon-derived background-image gradient through
`Card.UNSAFE_style`, because Spectrum 2 has no gradient API. Keep the accent at
7% opacity, fading to transparent over the native Spectrum surface. Do not
replace the native background color, hover/focus states, borders or shadows.
Favicons retain their original colors; monogram fallbacks use low-saturation surfaces from the same domain palette.

Favicon accent takes precedence over domain hash: chromatic icons provide the hue,
monochrome icons remain neutral, and missing/failed icons use the domain hash.
Extraction uses a 16x16 client canvas and a per-host memory cache only.
