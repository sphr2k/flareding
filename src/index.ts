import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { createRpcHandler, isRpc, isSignedIn } from "@sphr2k/app-kit/server";
import { handleBookmarkAssets } from "./api/linkding/v1/assets.js";
import { restRouter, rpcRouter } from "./api/router.js";
import { authenticateToken, authError } from "./api/auth.js";
import type { Env } from "./env.js";
import { handlePinboardAdmin, isImportAdminPath } from "./import/admin-api.js";
import { handleSiteIcon } from "./worker/site-icons.js";
import { handleMcp } from "./mcp/server.js";
export { BookmarkDO } from "./worker/bookmarks.js";

const handler = new OpenAPIHandler(restRouter, {
  // Existing linkding clients expect a simple {"detail": "..."} JSON error.
  errorResponseBodyEncoder: (error) => ({
    detail: error.code === "INTERNAL_SERVER_ERROR" ? "Internal server error." : error.message,
  }),
});

const handleRpc = createRpcHandler<Env>(rpcRouter);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const siteIcon = () =>
      handleSiteIcon(request, { waitUntil: (promise) => ctx.waitUntil(promise) });
    if (isRpc(url)) return handleRpc(request, env, ctx);
    if (path === "/mcp") return handleMcp(request, env, ctx);
    // For the web UI. Access lets every request to /api/* through.
    if (path.startsWith("/icons/")) {
      return (await isSignedIn(request, env, ctx))
        ? siteIcon()
        : new Response("Not signed in", { status: 401 });
    }
    if (path.startsWith("/api/")) {
      if (isImportAdminPath(path)) return handlePinboardAdmin(request, env);
      const publicSharing =
        path === "/api/bookmarks/shared/" &&
        request.method === "GET" &&
        env.LINKDING_PUBLIC_SHARING === "true" &&
        Boolean(env.LINKDING_SHARE_USERNAME) &&
        !request.headers.has("Authorization");
      if (path !== "/api/health" && !publicSharing) {
        const auth = await authenticateToken(request, env.API_TOKEN, { allowBearer: true });
        if (auth !== "ok") return authError(auth);
      }
      // After the token check, because an unknown host causes DNS queries and fetches.
      if (path.startsWith("/api/site-icons/")) return siteIcon();
      const assetResponse = await handleBookmarkAssets(request, env);
      if (assetResponse) return assetResponse;
      const { matched, response } = await handler.handle(request, {
        prefix: "/api",
        context: { env, requestUrl: request.url },
      });
      if (matched) {
        // Prevent intermediaries from caching authenticated personal data.
        const headers = new Headers(response.headers);
        headers.set("Cache-Control", "private, no-store");
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      }
      return Response.json({ detail: "Not found" }, { status: 404 });
    }
    // API is routed through the Worker; Vite-built SPA is served as assets.
    return env.ASSETS.fetch(request);
  },
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    await env.BOOKMARKS.getByName("default").backup(new Date(controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
