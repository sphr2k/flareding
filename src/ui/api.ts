import { createRpcClient } from "@sphr2k/app-kit/client";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { MutationFunctionContext } from "@tanstack/react-query";
import type { RpcContract } from "../contract/index.js";

export const client = createRpcClient<RpcContract>();

/** Options for queries and mutations of every operation that the web UI can call. */
export const api = createTanstackQueryUtils(client);

/** For mutations of bookmarks. Ends once the lists are up to date. */
export const refreshBookmarks = {
  onSuccess: (
    _data: unknown,
    _input: unknown,
    _result: unknown,
    { client }: MutationFunctionContext,
  ) => client.invalidateQueries({ queryKey: api.bookmarks.key() }),
};
