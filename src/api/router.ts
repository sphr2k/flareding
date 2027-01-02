import { implement, type RouterFromClient } from "@orpc/server";
import { contract, type RpcContract } from "../contract/index.js";
import type { BookmarkDTO } from "../contract/schemas.js";
import type { Env } from "../env.js";
import { loadWebsiteMetadata } from "../worker/site-icons.js";
import { withAbsoluteFavicon } from "./linkding/v1/favicon-url.js";
import { paginationLinks } from "./linkding/v1/pagination.js";

/** REST and MCP give out absolute addresses, so they pass `requestUrl`. The web UI does not need them. */
export type ApiContext = { env: Env; requestUrl?: string };

const os = implement(contract).$context<ApiContext>();
const account = ({ env }: ApiContext) => env.BOOKMARKS.getByName("default");

const withFavicons = <T extends { results: BookmarkDTO[] }>(
  { requestUrl }: ApiContext,
  page: T,
): T => ({
  ...page,
  results: page.results.map((bookmark) => withAbsoluteFavicon(bookmark, requestUrl)),
});
const withLinks = <T extends { count: number }>(
  { requestUrl }: ApiContext,
  page: T,
  { limit, offset }: { limit: number; offset: number },
) => {
  if (!requestUrl) throw new Error("Links to other pages need the address of the request");
  return { ...page, ...paginationLinks(requestUrl, page.count, limit, offset) };
};

const health = os.health.handler(async ({ context }) => {
  if (!(await account(context).health())) throw new Error("Storage is not ready");
  return { status: "ok", database: "sqlite-do" };
});

const root = os.root.handler(() => ({}));

const profile = os.profile.handler(({ context: { env } }) => ({
  theme: "auto",
  bookmark_date_display: "relative",
  bookmark_link_target: "_blank",
  web_archive_integration: "disabled",
  tag_search: "strict",
  enable_sharing: Boolean(env.LINKDING_SHARE_USERNAME),
  enable_public_sharing:
    Boolean(env.LINKDING_SHARE_USERNAME) && env.LINKDING_PUBLIC_SHARING === "true",
  enable_favicons: true,
  display_url: false,
  permanent_notes: false,
  search_preferences: {},
  // Do not advertise a linkding release whose full API we do not implement.
  version: "0.0.0",
}));

const apiToken = os.apiToken.handler(({ context: { env }, errors }) => {
  if (!env.API_TOKEN) throw errors.NOT_FOUND();
  return { token: env.API_TOKEN };
});

const bookmarks = {
  list: os.bookmarks.list.handler(async ({ context, input }) => {
    const page = await account(context).listBookmarks({
      ...input,
      linkdingSearch: true,
      modifiedSince: input.modified_since,
      addedSince: input.added_since,
    });
    return withLinks(context, withFavicons(context, page), input);
  }),

  archived: os.bookmarks.archived.handler(async ({ context, input }) => {
    const page = await account(context).listBookmarks({
      ...input,
      linkdingSearch: true,
      archived: true,
      modifiedSince: input.modified_since,
      addedSince: input.added_since,
    });
    return withLinks(context, withFavicons(context, page), input);
  }),

  shared: os.bookmarks.shared.handler(async ({ context, input }) => {
    // Single-account service: sharing stays disabled until an owner is explicitly configured.
    const owner = context.env.LINKDING_SHARE_USERNAME;
    if (!owner || input.user !== owner)
      return { count: 0, results: [], next: null, previous: null };
    const page = await account(context).listBookmarks({
      ...input,
      shared: true,
      sharedCollection: true,
      linkdingSearch: true,
      modifiedSince: input.modified_since,
      addedSince: input.added_since,
    });
    return withLinks(context, withFavicons(context, page), input);
  }),

  check: os.bookmarks.check.handler(async ({ context, input }) => {
    const [existing, metadata] = await Promise.all([
      account(context).getBookmarkByUrl(input.url),
      loadWebsiteMetadata(input.url, input.ignore_cache === "true"),
    ]);
    return {
      bookmark: existing && withAbsoluteFavicon(existing, context.requestUrl),
      metadata,
      auto_tags: [],
    };
  }),

  search: os.bookmarks.search.handler(async ({ context, input, errors }) => {
    const store = account(context);
    if (input.bundle !== undefined && !(await store.getBundle(input.bundle)))
      throw errors.NOT_FOUND({ message: "Bundle not found" });
    const page = await store.listBookmarks({
      bundle: input.bundle,
      limit: input.limit,
      offset: input.offset,
      q: input.query,
      tagsAll: [...new Set(input.tags)],
      archived: input.view === "archived",
      sort: input.sort,
      unread: input.view === "unread" ? true : undefined,
    });
    return withFavicons(context, page);
  }),

  get: os.bookmarks.get.handler(async ({ context, input, errors }) => {
    const bookmark = await account(context).getBookmark(input.id);
    if (!bookmark) throw errors.NOT_FOUND();
    return withAbsoluteFavicon(bookmark, context.requestUrl);
  }),

  create: os.bookmarks.create.handler(async ({ context, input }) => {
    const keepEmpty =
      context.requestUrl && new URL(context.requestUrl).searchParams.has("disable_scraping");
    if (!keepEmpty && (!input.title || !input.description)) {
      const metadata = await loadWebsiteMetadata(input.url);
      input = {
        ...input,
        title: input.title || metadata.title || input.title,
        description: input.description || metadata.description || input.description,
      };
    }
    return withAbsoluteFavicon(await account(context).saveBookmark(input), context.requestUrl);
  }),

  update: os.bookmarks.update.handler(async ({ context, input: { id, ...patch }, errors }) => {
    const bookmark = await account(context).patchBookmark(id, patch);
    if (!bookmark) throw errors.NOT_FOUND();
    if ("conflict" in bookmark) throw errors.CONFLICT();
    return withAbsoluteFavicon(bookmark, context.requestUrl);
  }),

  replace: os.bookmarks.replace.handler(async ({ context, input: { id, ...patch }, errors }) => {
    if (!patch.url) throw errors.BAD_REQUEST();
    const bookmark = await account(context).patchBookmark(id, patch);
    if (!bookmark) throw errors.NOT_FOUND();
    if ("conflict" in bookmark) throw errors.CONFLICT();
    return withAbsoluteFavicon(bookmark, context.requestUrl);
  }),

  archive: os.bookmarks.archive.handler(async ({ context, input, errors }) => {
    if (!(await account(context).setArchived(input.id, true))) throw errors.NOT_FOUND();
  }),

  unarchive: os.bookmarks.unarchive.handler(async ({ context, input, errors }) => {
    if (!(await account(context).setArchived(input.id, false))) throw errors.NOT_FOUND();
  }),

  archiveMany: os.bookmarks.archiveMany.handler(async ({ context, input }) => ({
    results: await account(context).setArchivedBatch(input.ids, input.archived),
  })),

  delete: os.bookmarks.delete.handler(async ({ context, input, errors }) => {
    if (!(await account(context).deleteBookmark(input.id))) throw errors.NOT_FOUND();
  }),
};

const bundles = {
  list: os.bundles.list.handler(async ({ context, input }) =>
    withLinks(context, await account(context).listBundles(input.limit, input.offset), input),
  ),

  all: os.bundles.all.handler(async ({ context }) => ({
    results: (await account(context).listBundles(1000, 0)).results,
  })),

  get: os.bundles.get.handler(async ({ context, input, errors }) => {
    const bundle = await account(context).getBundle(input.id);
    if (!bundle) throw errors.NOT_FOUND();
    return bundle;
  }),

  create: os.bundles.create.handler(({ context, input }) => account(context).createBundle(input)),

  save: os.bundles.save.handler(async ({ context, input }) => {
    const store = account(context);
    const existing = (await store.listBundles(1000, 0)).results.find(
      ({ name }) => name.toLowerCase() === input.name.toLowerCase(),
    );
    const updated = existing && (await store.updateBundle(existing.id, input));
    return updated
      ? { bundle: updated, created: false }
      : { bundle: await store.createBundle(input), created: true };
  }),

  update: os.bundles.update.handler(async ({ context, input: { id, ...patch }, errors }) => {
    const bundle = await account(context).updateBundle(id, patch);
    if (!bundle) throw errors.NOT_FOUND();
    return bundle;
  }),

  replace: os.bundles.replace.handler(async ({ context, input: { id, ...bundle }, errors }) => {
    const replaced = await account(context).updateBundle(id, bundle);
    if (!replaced) throw errors.NOT_FOUND();
    return replaced;
  }),

  delete: os.bundles.delete.handler(async ({ context, input, errors }) => {
    if (!(await account(context).deleteBundle(input.id))) throw errors.NOT_FOUND();
  }),
};

const tags = {
  list: os.tags.list.handler(async ({ context, input }) => {
    const page = await account(context).listTags({
      ...input,
      includeArchived: input.include_archived,
      includeUnused: input.include_unused,
    });
    return withLinks(context, page, input);
  }),

  usage: os.tags.usage.handler(({ context, input }) =>
    account(context).listMcpTags({
      q: input.query,
      minCount: input.min_count,
      maxCount: input.max_count,
      includeArchived: input.include_archived,
      sort: input.sort,
      order: input.order,
      limit: input.limit,
      offset: input.offset,
    }),
  ),

  suggest: os.tags.suggest.handler(async ({ context, input }) => {
    const page = await account(context).listTags({
      q: input.query,
      fuzzy: true,
      includeArchived: false,
      includeUnused: false,
      limit: 20,
      offset: 0,
    });
    return page.results.map(({ name }) => name);
  }),

  get: os.tags.get.handler(async ({ context, input, errors }) => {
    const tag = await account(context).getTag(input.id);
    if (!tag) throw errors.NOT_FOUND();
    return tag;
  }),

  create: os.tags.create.handler(({ context, input }) => account(context).createTag(input.name)),

  merge: os.tags.merge.handler(async ({ context, input: { merges, dry_run } }) => ({
    dry_run,
    results: await account(context).mergeMcpTags(merges, dry_run),
  })),

  delete: os.tags.delete.handler(async ({ context, input, errors }) => {
    if (!(await account(context).deleteTag(input.id))) throw errors.NOT_FOUND();
  }),

  deleteMany: os.tags.deleteMany.handler(async ({ context, input: { names, dry_run } }) => ({
    dry_run,
    results: await account(context).deleteMcpTags(names, dry_run),
  })),
};

/** REST below /api, for linkding clients. Callers sign in with the API token. */
export const restRouter = {
  health,
  root,
  profile,
  bookmarks: {
    list: bookmarks.list,
    archived: bookmarks.archived,
    shared: bookmarks.shared,
    check: bookmarks.check,
    get: bookmarks.get,
    create: bookmarks.create,
    update: bookmarks.update,
    replace: bookmarks.replace,
    archive: bookmarks.archive,
    unarchive: bookmarks.unarchive,
    delete: bookmarks.delete,
  },
  bundles: {
    list: bundles.list,
    get: bundles.get,
    create: bundles.create,
    update: bundles.update,
    replace: bundles.replace,
    delete: bundles.delete,
  },
  tags: { list: tags.list, get: tags.get, create: tags.create, delete: tags.delete },
};

/** RPC at /rpc, for the web UI behind Cloudflare Access. */
export const rpcRouter: RouterFromClient<RpcContract, ApiContext> = {
  apiToken,
  bookmarks: {
    search: bookmarks.search,
    create: bookmarks.create,
    update: bookmarks.update,
    archive: bookmarks.archive,
    unarchive: bookmarks.unarchive,
    delete: bookmarks.delete,
  },
  bundles: { all: bundles.all },
  tags: { suggest: tags.suggest },
};

/** Tools at /mcp. */
export const mcpRouter = {
  bookmarks: {
    search: bookmarks.search,
    get: bookmarks.get,
    create: bookmarks.create,
    update: bookmarks.update,
    archiveMany: bookmarks.archiveMany,
    delete: bookmarks.delete,
  },
  bundles: { all: bundles.all, save: bundles.save },
  tags: { usage: tags.usage, merge: tags.merge, deleteMany: tags.deleteMany },
};
