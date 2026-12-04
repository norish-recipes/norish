import type { DataTag, QueryKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { createTestQueryClient } from "../platform/testing";
import { readUnderWay } from "./testing";
import { editCachedReads, writeOverRead } from "./write-over-read";

const KEY = ["list"] as DataTag<QueryKey, string[]>;

describe("writeOverRead", () => {
  it("keeps a read under way from landing over the write", async () => {
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(KEY, ["a"]);
    const land = readUnderWay(queryClient, KEY, ["stale"]);

    writeOverRead(queryClient, KEY, (held) => [...(held ?? []), "b"]);
    await land();

    expect(queryClient.getQueryData(KEY)).toEqual(["a", "b"]);
  });

  it("lets the first read land when nothing is held, rather than leave it loading", async () => {
    const queryClient = createTestQueryClient();
    const land = readUnderWay(queryClient, KEY, ["server"]);

    writeOverRead(queryClient, KEY, (held) => held);
    await land();

    expect(queryClient.getQueryData(KEY)).toEqual(["server"]);
  });
});

describe("editCachedReads", () => {
  it("edits each read in place, as of its read, still marked for a reread when it was", async () => {
    const queryClient = createTestQueryClient();
    const other = ["list", "other"];

    queryClient.setQueryData(KEY, ["a", "b"], { updatedAt: 1000 });
    queryClient.setQueryData(other, ["c"], { updatedAt: 2000 });
    await queryClient.invalidateQueries({ queryKey: KEY, exact: true, refetchType: "none" });

    editCachedReads<string[]>(queryClient, { queryKey: ["list"] }, (held) =>
      held.includes("a") ? held.filter((item) => item !== "a") : held
    );

    expect(queryClient.getQueryData(KEY)).toEqual(["b"]);
    expect(queryClient.getQueryState(KEY)).toMatchObject({
      dataUpdatedAt: 1000,
      isInvalidated: true,
    });
    expect(queryClient.getQueryState(other)).toMatchObject({
      dataUpdatedAt: 2000,
      isInvalidated: false,
    });
  });
});
