import type { BookmarkDTO } from "../../../contract/schemas.js";

/** linkding emits absolute favicon URLs. Keep storage host-independent. */
export function withAbsoluteFavicon(bookmark: BookmarkDTO, requestUrl?: string): BookmarkDTO {
  const path = bookmark.favicon_url;
  return {
    ...bookmark,
    favicon_url:
      requestUrl && path?.startsWith("/api/site-icons/")
        ? new URL(path, requestUrl).toString()
        : null,
  };
}
