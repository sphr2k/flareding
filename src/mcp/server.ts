import { McpServer } from "@modelcontextprotocol/server";
import { McpRegistrar } from "@orpc/mcp";
import { createMcpHandler } from "agents/mcp/server";
import { mcpRouter } from "../api/router.js";
import type { Env } from "../env.js";
import { authorizeMcp } from "./access.js";

const tools = new McpRegistrar(mcpRouter);

/** Publishes the tools of the contract. Calls run through the same handlers as REST. */
export async function handleMcp(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  keySource?: Parameters<typeof authorizeMcp>[2],
): Promise<Response> {
  const unauthorized = await authorizeMcp(request, env, keySource);
  if (unauthorized) return unauthorized;
  const handler = createMcpHandler(
    async () => {
      const server = new McpServer({
        name: "flareding",
        title: "Flareding Bookmarks",
        version: "2.0.0",
        description:
          "Personal bookmarks and tags. Search uses case-insensitive text matching, not full-text ranking.",
      });
      await tools.register(server, { context: { env, requestUrl: request.url } });
      return server;
    },
    { corsOptions: false },
  );
  const response = await handler(request, env, ctx);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
