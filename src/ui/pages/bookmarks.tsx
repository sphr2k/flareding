import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Pagination } from "@astryxdesign/core/Pagination";
import { Selector } from "@astryxdesign/core/Selector";
import { Spinner } from "@astryxdesign/core/Spinner";
import {
  ListBulletIcon,
  PlusIcon,
  Squares2X2Icon,
  ViewColumnsIcon,
} from "@heroicons/react/24/outline";
import { PageHeader, SearchToolbar, ViewSwitcher } from "@sphr2k/app-kit/react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { BookmarkDTO } from "../../contract/schemas.js";
import { api, refreshBookmarks } from "../api.js";
import { BookmarkForm } from "../components/bookmark-form.js";
import {
  type BookmarkActions,
  BookmarkDialog,
  CardsView,
  DetailsView,
  ListView,
  nameOf,
} from "../components/bookmark-views.js";
import { TagInput } from "../components/tags.js";

const PAGE_SIZE = 60;
const MAX_TAGS = 12;

const sorts = [
  { value: "added_desc", label: "Newest" },
  { value: "added_asc", label: "Oldest" },
  { value: "title_asc", label: "Title" },
] as const;
type Sort = (typeof sorts)[number]["value"];

const layouts = {
  cards: { label: "Cards", icon: <Squares2X2Icon width={18} />, View: CardsView },
  list: { label: "List", icon: <ListBulletIcon width={18} />, View: ListView },
  details: { label: "Details", icon: <ViewColumnsIcon width={18} />, View: DetailsView },
};
type Layout = keyof typeof layouts;
const LAYOUT_KEY = "flareding-view";
const isLayout = (value: string | null): value is Layout => value !== null && value in layouts;

/** The filters in the address of a page. */
export interface ListSearch {
  q?: string;
  tags?: string[];
  collection?: number;
  sort?: Sort;
  page?: number;
}
const positive = (value: unknown) =>
  Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : undefined;
export function parseSearch({ q, tags, collection, sort, page }: Record<string, unknown>) {
  const names = Array.isArray(tags) ? tags.filter((tag) => typeof tag === "string" && tag) : [];
  return {
    // The router reads a number in the address as one.
    q: q === undefined || q === "" ? undefined : String(q).slice(0, 1000),
    tags: names.length ? names.slice(0, MAX_TAGS) : undefined,
    collection: positive(collection),
    sort: sorts.find(({ value }) => value === sort)?.value,
    page: positive(page),
  } satisfies ListSearch;
}

export function BookmarksPage({
  view,
  title,
}: {
  view: "all" | "unread" | "archived";
  title: string;
}) {
  const filters: ListSearch = useSearch({ strict: false });
  const { q = "", tags = [], collection, sort = "added_desc", page = 1 } = filters;
  const navigate = useNavigate();
  /** Every change of a filter starts at the first page again. */
  const filter = (change: ListSearch, replace = false) =>
    void navigate({
      to: ".",
      search: { ...filters, page: undefined, ...change },
      replace,
    });
  const [text, setText] = useSearchText(q, (next) => filter({ q: next || undefined }, true));

  const [layout, setLayout] = useState<Layout>(() => {
    const stored = localStorage.getItem(LAYOUT_KEY);
    return isLayout(stored) ? stored : "cards";
  });
  const { View } = layouts[layout];

  const bundles = useQuery(api.bundles.all.queryOptions());
  const query = useQuery({
    ...api.bookmarks.search.queryOptions({
      input: {
        query: q,
        tags,
        bundle: collection,
        view,
        sort,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      },
    }),
    placeholderData: keepPreviousData,
    throwOnError: (_error, { state }) => state.data === undefined,
  });
  const { data } = query;

  // The last bookmark of the last page is gone.
  const isBehindEnd = !!data && !query.isPlaceholderData && !data.results.length && page > 1;
  useEffect(() => {
    if (isBehindEnd) filter({ page: Math.ceil(data.count / PAGE_SIZE) || undefined }, true);
  });

  const [form, setForm] = useState<{ bookmark?: BookmarkDTO }>();
  useAddShortcut(() => setForm({}));
  const [deleting, setDeleting] = useState<BookmarkDTO>();
  const update = useMutation(api.bookmarks.update.mutationOptions(refreshBookmarks));
  const archive = useMutation(api.bookmarks.archive.mutationOptions(refreshBookmarks));
  const restore = useMutation(api.bookmarks.unarchive.mutationOptions(refreshBookmarks));
  const remove = useMutation(api.bookmarks.delete.mutationOptions(refreshBookmarks));
  const [viewedId, setViewedId] = useState<number>();
  const viewed = data?.results.find(({ id }) => id === viewedId);
  const actions: BookmarkActions = {
    onView: ({ id }) => setViewedId(id),
    onPickTag: (tag) => filter({ tags: [...new Set([...tags, tag])].slice(0, MAX_TAGS) }),
    onEdit: (bookmark) => setForm({ bookmark }),
    onToggleRead: ({ id, unread }) => update.mutate({ id, unread: !unread }),
    onToggleArchive: ({ id, is_archived }) => (is_archived ? restore : archive).mutate({ id }),
    onDelete: setDeleting,
  };

  const isFiltered = !!q || tags.length > 0 || collection !== undefined;
  return (
    <>
      <PageHeader
        title={title}
        meta={data && `${data.count.toLocaleString("en-US")} ${isFiltered ? "found" : "saved"}`}
        actions={
          <Button
            label="Add bookmark"
            variant="primary"
            icon={<PlusIcon width={18} />}
            onClick={() => setForm({})}
          />
        }
      />
      <SearchToolbar shortcut label="Search" value={text} onChange={setText}>
        <div className="tag-filter">
          <TagInput
            label="Tags"
            value={tags}
            onChange={(next) => filter({ tags: next.length ? next : undefined })}
          />
        </div>
        {!!bundles.data?.results.length && (
          <Selector
            label="Collection"
            value={String(collection ?? "all")}
            onChange={(id) => filter({ collection: id === "all" ? undefined : Number(id) })}
            options={[
              { value: "all", label: "All collections" },
              ...bundles.data.results.map(({ id, name }) => ({ value: String(id), label: name })),
            ]}
          />
        )}
        <Selector
          label="Sort by"
          value={sort}
          onChange={(value) => filter({ sort: value as Sort })}
          options={[...sorts]}
        />
        <ViewSwitcher
          value={layout}
          onChange={(value) => {
            if (!isLayout(value)) return;
            localStorage.setItem(LAYOUT_KEY, value);
            setLayout(value);
          }}
          options={Object.entries(layouts).map(([value, { label, icon }]) => ({
            value,
            label,
            icon,
          }))}
        />
      </SearchToolbar>
      {!data ? (
        <Spinner label="Loading bookmarks…" />
      ) : data.results.length ? (
        <View bookmarks={data.results} actions={actions} />
      ) : (
        <EmptyState
          headingLevel={2}
          title={isFiltered ? "No matching bookmarks" : "No bookmarks here yet"}
          actions={
            isFiltered && (
              <Button
                label="Clear filters"
                variant="secondary"
                onClick={() => filter({ q: undefined, tags: undefined, collection: undefined })}
              />
            )
          }
        />
      )}
      {data && data.count > PAGE_SIZE && (
        <Pagination
          label="Pages"
          page={page}
          totalItems={data.count}
          pageSize={PAGE_SIZE}
          onChange={(next) => filter({ page: next === 1 ? undefined : next })}
        />
      )}
      {viewed && (
        <BookmarkDialog
          bookmark={viewed}
          actions={actions}
          onClose={() => setViewedId(undefined)}
        />
      )}
      {form && <BookmarkForm bookmark={form.bookmark} onClose={() => setForm(undefined)} />}
      <AlertDialog
        isOpen={!!deleting}
        onOpenChange={(isOpen) => isOpen || setDeleting(undefined)}
        title="Delete bookmark?"
        description={deleting ? `“${nameOf(deleting)}” will be deleted for good.` : ""}
        cancelLabel="Cancel"
        actionLabel="Delete"
        onAction={() => {
          if (deleting) remove.mutate({ id: deleting.id });
          setDeleting(undefined);
        }}
      />
    </>
  );
}

/** The text of the search field. It reaches the address once the person stops typing. */
function useSearchText(q: string, onSettled: (text: string) => void) {
  const [text, setText] = useState(q);
  const sent = useRef(q);
  useEffect(() => {
    // Back, forward or a cleared filter, not our own change.
    if (q !== sent.current) {
      sent.current = q;
      setText(q);
    }
  }, [q]);
  useEffect(() => {
    if (text === sent.current) return;
    const timer = setTimeout(() => {
      sent.current = text;
      onSettled(text);
    }, 300);
    return () => clearTimeout(timer);
  });
  return [text, setText] as const;
}

/** "n" adds a bookmark, except while typing or in a dialog. */
function useAddShortcut(onAdd: () => void) {
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.key !== "n" || event.metaKey || event.ctrlKey || event.altKey || event.repeat)
        return;
      if (document.querySelector(":modal")) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, [contenteditable], [role="combobox"], [role="menu"]')
      )
        return;
      event.preventDefault();
      onAdd();
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  });
}
