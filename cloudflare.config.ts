import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => {
  // sphr2k/cloud deploys the default build and owns the production bindings, secrets and
  // domain. The import mode adds Access login and the import API for the integration test.
  const enableImport = mode === "import";
  const name = "flareding";
  return {
    worker: {
      name,
      compatibilityDate: "2026-11-11",
      compatibilityFlags: ["nodejs_compat", "enable_request_signal"],
      entrypoint,
      // The MCP Portal calls flareding.janwer.workers.dev/mcp.
      workersDev: true,
      previewUrls: true,
      observability: { enabled: true },
      assets: { runWorkerFirst: ["/api/*", "/auth/*", "/mcp"] },
      exports: {
        BookmarkDO: exports.durableObject({ storage: "sqlite" }),
      },
      env: {
        BOOKMARKS: bindings.durableObject({ worker: name, exportName: "BookmarkDO" }),
        // The nightly copy. The delivery repository owns the bucket and the cron trigger.
        BACKUPS: bindings.r2({ name: "flareding-backups" }),
        API_TOKEN: bindings.secret(),
        ...(enableImport
          ? {
              // Public Access application metadata, no credentials.
              MCP_ACCESS_AUD: bindings.text(
                "cc047918d0a91911fb905709df0dcd5af801a06b23d06e023d5d8a1f5f7fc599",
              ),
              MCP_ACCESS_ISSUER: bindings.text("https://janw.cloudflareaccess.com"),
              IMPORT_SECRET: bindings.secret(),
              ACCESS_AUD: bindings.secret(),
              ACCESS_TEAM_DOMAIN: bindings.secret(),
              ACCESS_ALLOWED_EMAIL: bindings.secret(),
              SESSION_SECRET: bindings.secret(),
            }
          : {}),
        ASSETS: bindings.assets(),
      },
    },
  };
});
