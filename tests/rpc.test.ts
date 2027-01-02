import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createRpcClient } from "@sphr2k/app-kit/client";
import { createRpcHandler } from "@sphr2k/app-kit/server";
import { createTestAccess } from "@sphr2k/app-kit/testing";
import { rpcRouter } from "../src/api/router.js";
import type { RpcContract } from "../src/contract/index.js";
import type { Env } from "../src/env.js";

const origin = "https://bookmarks.example";
const access = await createTestAccess();
const token = await access.createToken();
const handleRpc = createRpcHandler<Env>(rpcRouter);

beforeEach(() => void vi.stubGlobal("fetch", async () => Response.json(access.certs.body)));

function setup({ signedIn = true } = {}) {
  const listBookmarks = vi.fn(async (_options: object) => ({ count: 0, results: [] }));
  const listTags = vi.fn(async (_options: object) => ({
    count: 1,
    results: [{ id: 1, name: "kubernetes", date_added: "2026-11-16T00:00:00.000Z" }],
  }));
  const env = {
    ...access.env,
    API_TOKEN: "synthetic-token",
    BOOKMARKS: { getByName: () => ({ listBookmarks, listTags }) },
  } as unknown as Env;
  const client = createRpcClient<RpcContract>({
    fetch: (path, init) => {
      const headers = new Headers(init.headers);
      headers.set("Origin", origin);
      if (signedIn) headers.set("Cf-Access-Jwt-Assertion", token);
      return handleRpc(new Request(origin + path, { ...init, headers }), env, {});
    },
  });
  return { client, listBookmarks, listTags };
}

describe("RPC of the web UI", () => {
  it("rejects callers without a sign-in through Access", async () => {
    const { client, listBookmarks } = setup({ signedIn: false });
    await expect(client.apiToken()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(client.bookmarks.search({})).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(listBookmarks).not.toHaveBeenCalled();
  });

  it("returns the API token and tag suggestions", async () => {
    const { client, listTags } = setup();
    expect(await client.apiToken()).toEqual({ token: "synthetic-token" });
    expect(await client.tags.suggest({ query: "kuber" })).toEqual(["kubernetes"]);
    expect(listTags).toHaveBeenCalledWith(expect.objectContaining({ q: "kuber", fuzzy: true }));
  });

  it("searches with tags, view and sorting", async () => {
    const { client, listBookmarks } = setup();
    await client.bookmarks.search({
      query: "docs",
      tags: ["two words"],
      view: "unread",
      sort: "title_asc",
    });
    expect(listBookmarks).toHaveBeenCalledWith(
      expect.objectContaining({
        q: "docs",
        tagsAll: ["two words"],
        unread: true,
        archived: false,
        sort: "title_asc",
      }),
    );
  });
});
