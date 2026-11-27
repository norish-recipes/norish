import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { useSharedCopy } from "@norish/shared-react/recipes";

import { failCall, keyOf, resetTRPCFake } from "../../trpc/testing";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const view = (kind: "recipe" | "cookbook", id: string | null) => ({ kind, copy: { id } });

describe("useSharedCopy", () => {
  let queryClient: ReturnType<typeof createTestQueryClient>;
  let adapter: ReturnType<typeof fakePlatformAdapter>;

  const render = (cached: unknown) => {
    queryClient.setQueryData(keyOf("shareLinks.getShared", { token: "t" }), cached);

    return renderHook(() => useSharedCopy("t"), {
      wrapper: createTestWrapper(queryClient, adapter),
    }).result;
  };

  beforeEach(() => {
    resetTRPCFake();
    queryClient = createTestQueryClient();
    adapter = fakePlatformAdapter();
  });

  it("says only that the cookbook was not saved when a save fails", async () => {
    const result = render(view("cookbook", null));

    act(() => result.current.save());
    await failCall("shareLinks.save");

    await waitFor(() =>
      expect(adapter.toast.show).toHaveBeenCalledWith({
        severity: "danger",
        title: "recipes.savedCopy.cookbookNotSaved",
      })
    );
    expect(adapter.showError).not.toHaveBeenCalled();
  });
});
