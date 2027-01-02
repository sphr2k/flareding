import { oc } from "@orpc/contract";
import { mcp } from "@orpc/mcp";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import {
  bookmarkCreate,
  bookmarkDto,
  bookmarkPageInput,
  bookmarkPatch,
  bookmarkSearch,
  bundleCreate,
  bundleDto,
  bundlePatch,
  id,
  pageInput,
  pageOutput,
  tagCreate,
  tagDto,
  tagPageInput,
  tagPageOutput,
} from "./schemas.js";

/**
 * Every operation of Flareding, once. `openapi` gives an operation its linkding route, `mcp.tool` makes it a tool.
 * src/api/router.ts selects what each transport serves. The web UI imports only the types.
 */
const count = z.number().int().nonnegative();
const byId = z.object({ id });
const tagName = z.string().trim().min(1).max(120);
const dryRun = z.boolean().default(false);

const safe = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const destructive = { ...safe, destructiveHint: true };
const readOnly = { ...safe, readOnlyHint: true };

const missing = { NOT_FOUND: { message: "Not found." } };
const taken = { CONFLICT: { message: "A bookmark with this URL already exists." } };

const bookmarks = {
  list: oc
    .meta(openapi({ method: "GET", path: "/bookmarks/" }))
    .input(bookmarkPageInput)
    .output(pageOutput(bookmarkDto)),

  archived: oc
    .meta(openapi({ method: "GET", path: "/bookmarks/archived/" }))
    .input(bookmarkPageInput)
    .output(pageOutput(bookmarkDto)),

  shared: oc
    .meta(openapi({ method: "GET", path: "/bookmarks/shared/" }))
    .input(bookmarkPageInput.extend({ user: z.string().optional() }))
    .output(pageOutput(bookmarkDto)),

  check: oc
    .meta(openapi({ method: "GET", path: "/bookmarks/check/" }))
    .input(z.object({ url: bookmarkCreate.shape.url, ignore_cache: z.string().optional() }))
    .output(
      z.object({
        bookmark: bookmarkDto.nullable(),
        metadata: z.object({
          url: z.string(),
          title: z.string().nullable(),
          description: z.string().nullable(),
          preview_image: z.string().nullable(),
        }),
        auto_tags: z.array(z.string()),
      }),
    ),

  search: oc
    .errors(missing)
    .meta(
      mcp.tool({
        name: "search_bookmarks",
        title: "Find bookmarks",
        description:
          "Search saved bookmarks by title, URL, description or notes. Every tag in `tags` has to match, and `bundle` limits the search to a collection. `view` is all (not archived), unread or archived.",
        annotations: readOnly,
      }),
    )
    .input(bookmarkSearch)
    .output(z.object({ count, results: z.array(bookmarkDto) })),

  get: oc
    .errors(missing)
    .meta(openapi({ method: "GET", path: "/bookmarks/{id}/" }))
    .meta(
      mcp.tool({
        name: "get_bookmark",
        title: "Get bookmark",
        description: "Retrieve one saved bookmark by numeric ID, including tags and notes.",
        annotations: readOnly,
      }),
    )
    .input(byId)
    .output(bookmarkDto),

  create: oc
    .meta(openapi({ method: "POST", path: "/bookmarks/", successStatus: 201 }))
    .meta(
      mcp.tool({
        name: "create_bookmark",
        title: "Save bookmark",
        description:
          "Create a bookmark, or update the existing bookmark when its URL is already saved. A missing title or description is read from the website. Optional tag_names replaces the tag set on an existing bookmark.",
        annotations: { ...safe, openWorldHint: true },
      }),
    )
    .input(bookmarkCreate)
    .output(bookmarkDto),

  update: oc
    .errors({ ...missing, ...taken })
    .meta(openapi({ method: "PATCH", path: "/bookmarks/{id}/" }))
    .meta(
      mcp.tool({
        name: "update_bookmark",
        title: "Update bookmark",
        description: "Patch the specified bookmark. Supplied tag_names replaces its tag set.",
        annotations: safe,
      }),
    )
    .input(byId.extend(bookmarkPatch.shape))
    .output(bookmarkDto),

  replace: oc
    .errors({ ...missing, ...taken, BAD_REQUEST: { message: "URL is required for PUT" } })
    .meta(openapi({ method: "PUT", path: "/bookmarks/{id}/" }))
    .input(byId.extend(bookmarkPatch.shape))
    .output(bookmarkDto),

  archive: oc
    .errors(missing)
    .meta(openapi({ method: "POST", path: "/bookmarks/{id}/archive/", successStatus: 204 }))
    .input(byId)
    .output(z.void()),

  unarchive: oc
    .errors(missing)
    .meta(openapi({ method: "POST", path: "/bookmarks/{id}/unarchive/", successStatus: 204 }))
    .input(byId)
    .output(z.void()),

  archiveMany: oc
    .meta(
      mcp.tool({
        name: "archive_bookmarks",
        title: "Archive or restore bookmarks",
        description:
          "Archive or restore up to 500 bookmarks by ID. Each ID is processed on its own, in order. updated=false means not found unless an error is supplied.",
        annotations: safe,
      }),
    )
    .input(z.object({ ids: z.array(id).min(1).max(500), archived: z.boolean() }))
    .output(
      z.object({
        results: z.array(z.object({ id, updated: z.boolean(), error: z.string().optional() })),
      }),
    ),

  delete: oc
    .errors(missing)
    .meta(openapi({ method: "DELETE", path: "/bookmarks/{id}/", successStatus: 204 }))
    .meta(
      mcp.tool({
        name: "delete_bookmark",
        title: "Permanently delete bookmark",
        description:
          "Permanently delete the specified bookmark and its tag associations. This cannot be undone.",
        annotations: destructive,
      }),
    )
    .input(byId)
    .output(z.void()),
};

const bundles = {
  list: oc
    .meta(openapi({ method: "GET", path: "/bundles/" }))
    .input(pageInput)
    .output(pageOutput(bundleDto)),

  all: oc
    .meta(
      mcp.tool({
        name: "list_bundles",
        title: "List bookmark collections",
        description:
          "List all saved collections (linkding bundles) in order. A collection is a saved tag filter, independent of unread and archive status.",
        annotations: readOnly,
      }),
    )
    .output(z.object({ results: z.array(bundleDto) })),

  get: oc
    .errors(missing)
    .meta(openapi({ method: "GET", path: "/bundles/{id}/" }))
    .input(byId)
    .output(bundleDto),

  create: oc
    .meta(openapi({ method: "POST", path: "/bundles/", successStatus: 201 }))
    .input(bundleCreate)
    .output(bundleDto),

  save: oc
    .meta(
      mcp.tool({
        name: "upsert_bundle",
        title: "Create or update a bookmark collection",
        description:
          "Create a collection, or update the one with the same name (case-insensitive) and keep its order. any_tags, all_tags and excluded_tags use space-separated tag names. Quote tags containing spaces. Bookmarks, tags, unread flags and archive state stay as they are.",
        annotations: safe,
      }),
    )
    .input(bundleCreate)
    .output(z.object({ bundle: bundleDto, created: z.boolean() })),

  update: oc
    .errors(missing)
    .meta(openapi({ method: "PATCH", path: "/bundles/{id}/" }))
    .input(byId.extend(bundlePatch.shape))
    .output(bundleDto),

  replace: oc
    .errors(missing)
    .meta(openapi({ method: "PUT", path: "/bundles/{id}/" }))
    .input(byId.extend(bundleCreate.shape))
    .output(bundleDto),

  delete: oc
    .errors(missing)
    .meta(openapi({ method: "DELETE", path: "/bundles/{id}/", successStatus: 204 }))
    .input(byId)
    .output(z.void()),
};

const tags = {
  list: oc
    .meta(openapi({ method: "GET", path: "/tags/" }))
    .input(tagPageInput)
    .output(tagPageOutput),

  usage: oc
    .meta(
      mcp.tool({
        name: "list_tags",
        title: "List bookmark tags with usage counts",
        description:
          "List tags used by active bookmarks. include_archived=true adds archived and unused tags. bookmark_count counts active bookmarks by default, or all of them with include_archived. Filtering and pagination apply after counts.",
        annotations: readOnly,
      }),
    )
    .input(
      z.object({
        query: z.string().trim().max(120).optional(),
        min_count: count.optional(),
        max_count: count.optional(),
        include_archived: z.boolean().default(false),
        sort: z.enum(["name", "count", "date_added"]).default("name"),
        order: z.enum(["asc", "desc"]).default("asc"),
        limit: z.number().int().min(1).max(500).default(20),
        offset: count.default(0),
      }),
    )
    .output(z.object({ count, results: z.array(tagDto.extend({ bookmark_count: count })) })),

  /** For an input that completes tags. Tolerates typing errors. */
  suggest: oc.input(z.object({ query: z.string().trim().max(120) })).output(z.array(z.string())),

  get: oc
    .errors(missing)
    .meta(openapi({ method: "GET", path: "/tags/{id}/" }))
    .input(byId)
    .output(tagDto),

  create: oc
    .meta(openapi({ method: "POST", path: "/tags/", successStatus: 201 }))
    .input(tagCreate)
    .output(tagDto),

  merge: oc
    .meta(
      mcp.tool({
        name: "merge_tags",
        title: "Merge or rename tags in batches",
        description:
          "Merge up to 500 source-to-target mappings in one call. Rename is a one-source merge; target is created when absent. Case-only renames canonicalize existing spelling variants. Each mapping commits atomically and a failed mapping does not roll back others. dry_run previews the full batch sequentially without writes. Bookmark date_modified never changes.",
        annotations: destructive,
      }),
    )
    .input(
      z.object({
        merges: z
          .array(z.object({ sources: z.array(z.string()), target: z.string() }).strict())
          .max(500),
        dry_run: dryRun,
      }),
    )
    .output(
      z.object({
        dry_run: z.boolean(),
        results: z.array(
          z.object({
            target: z.string(),
            target_created: z.boolean(),
            sources_merged: z.array(z.string()),
            sources_not_found: z.array(z.string()),
            bookmarks_affected: count,
            error: z.string().optional(),
          }),
        ),
      }),
    ),

  delete: oc
    .errors(missing)
    .meta(openapi({ method: "DELETE", path: "/tags/{id}/", successStatus: 204 }))
    .input(byId)
    .output(z.void()),

  deleteMany: oc
    .meta(
      mcp.tool({
        name: "delete_tags",
        title: "Delete unused or unwanted tags in batches",
        description:
          "Delete up to 500 named tags and their bookmark associations, preserving bookmarks and date_modified. dry_run previews deletions without writing; deleted=true then means 'would delete'. Names are matched exactly.",
        annotations: destructive,
      }),
    )
    .input(z.object({ names: z.array(tagName).max(500), dry_run: dryRun }))
    .output(
      z.object({
        dry_run: z.boolean(),
        results: z.array(
          z.object({
            name: z.string(),
            deleted: z.boolean(),
            bookmarks_affected: count,
            not_found: z.boolean(),
          }),
        ),
      }),
    ),
};

export const contract = {
  /** Diagnostic. Exposes no bookmark or token contents. */
  health: oc
    .meta(openapi({ method: "GET", path: "/health" }))
    .output(z.object({ status: z.literal("ok"), database: z.literal("sqlite-do") })),
  root: oc.meta(openapi({ method: "GET", path: "/" })).output(z.object({})),
  profile: oc
    .meta(openapi({ method: "GET", path: "/user/profile/" }))
    .output(z.record(z.string(), z.unknown())),
  /** The token of linkding clients, for the settings of the web UI. */
  apiToken: oc
    .errors({ NOT_FOUND: { message: "This instance has no API token." } })
    .output(z.object({ token: z.string() })),
  bookmarks,
  bundles,
  tags,
};

/** What the web UI can call at /rpc. */
export type RpcContract = {
  apiToken: typeof contract.apiToken;
  bookmarks: Pick<
    typeof bookmarks,
    "search" | "create" | "update" | "archive" | "unarchive" | "delete"
  >;
  bundles: Pick<typeof bundles, "all">;
  tags: Pick<typeof tags, "suggest">;
};
