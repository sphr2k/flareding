import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { router as healthRoutes } from "./api/health.js";
import { handleBookmarkAssets } from "./api/linkding/v1/assets.js";
import { linkdingV1Routes } from "./api/linkding/v1/routes.js";
import { flaredingV1Routes } from "./api/flareding/v1/routes.js";
import { authenticateToken, authError } from "./api/auth.js";
import { handleSession, hasBrowserSession, isSameOriginMutation } from "./api/session.js";
import type { Env } from "./env.js";
import { accessMode, accessReady, handleAccessSession, handleAccessToken } from "./api/access.js";
import { handlePinboardAdmin, isImportAdminPath } from "./import/admin-api.js";
import { handleSiteIcon } from "./worker/site-icons.js";
import { handleMcp } from "./mcp/server.js";
export { BookmarkDO } from "./worker/bookmarks.js";

const handler = new OpenAPIHandler(
  { ...healthRoutes, linkding: linkdingV1Routes, flaredingV1: flaredingV1Routes },
  {
    // Existing linkding clients expect a simple {"detail": "..."} JSON error.
    errorResponseBodyEncoder: (error) => ({
      detail: error.code === "INTERNAL_SERVER_ERROR" ? "Internal server error." : error.message,
    }),
  },
);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === "/mcp") return handleMcp(request, env, ctx);
    // Must remain outside Access-bypassed /api/*.
    if (path === "/auth/access/session") return handleAccessSession(request, env);
    if (path === "/auth/access/token") return handleAccessToken(request, env);
    if (path.startsWith("/api/")) {
      if (isImportAdminPath(path)) return handlePinboardAdmin(request, env);
      if (path === "/api/session/") {
        return handleSession(request, env.API_TOKEN, {
          accessMode: accessMode(env),
          sessionSecret: accessReady(env) ? env.SESSION_SECRET : undefined,
        });
      }
      const publicSharing =
        path === "/api/bookmarks/shared/" &&
        request.method === "GET" &&
        env.LINKDING_PUBLIC_SHARING === "true" &&
        Boolean(env.LINKDING_SHARE_USERNAME) &&
        !request.headers.has("Authorization");
      if (path !== "/api/health" && !publicSharing) {
        // External integrations use the original linkding token header.
        // The web UI instead receives a short-lived, HttpOnly signed session.
        if (request.headers.has("Authorization")) {
          const auth = await authenticateToken(request, env.API_TOKEN, { allowBearer: true });
          if (auth !== "ok") return authError(auth);
        } else if (
          await hasBrowserSession(
            request,
            accessMode(env) ? (accessReady(env) ? env.SESSION_SECRET : undefined) : env.API_TOKEN,
          )
        ) {
          // SameSite=Strict + explicit Origin validation for cookie-auth mutations.
          if (!isSameOriginMutation(request))
            return Response.json({ detail: "Forbidden." }, { status: 403 });
        } else {
          const auth = await authenticateToken(request, env.API_TOKEN);
          return authError(auth === "unavailable" ? "unavailable" : "invalid");
        }
      }
      if (path.startsWith("/api/site-icons/")) {
        // Session/token authorization above applies before any DNS or fetch.
        return handleSiteIcon(request, { waitUntil: (promise) => ctx.waitUntil(promise) });
      }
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
