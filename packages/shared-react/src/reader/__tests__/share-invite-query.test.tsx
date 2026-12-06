/** An invite's read is the server's answer of now: a later opening asks again, so a used invite
 * says so before Accept. */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestWrapper } from "@norish/shared-react/platform/testing";

import { createOfflineQueryClient } from "../../offline/cache-manager";
import { resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { useShareInviteQuery } from "../use-household-shares";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

describe("useShareInviteQuery", () => {
  let answers: string[];
  let queryClient: ReturnType<typeof createOfflineQueryClient>;

  const open = () =>
    renderHook(() => useShareInviteQuery("t"), { wrapper: createTestWrapper(queryClient) });

  beforeEach(() => {
    resetTRPCFake();
    answers = ["pending", "used"];
    serveTRPC(() => Promise.resolve({ status: answers.shift() }));
    queryClient = createOfflineQueryClient();
  });

  it("reads the invite afresh at each opening and keeps nothing once the screen closes", async () => {
    const first = open();

    await waitFor(() => expect(first.result.current.data).toEqual({ status: "pending" }));
    first.unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(queryClient.getQueryCache().findAll({ queryKey: [["householdShares"]] })).toHaveLength(
      0
    );

    const second = open();

    expect(second.result.current.data).toBeUndefined();
    await waitFor(() => expect(second.result.current.data).toEqual({ status: "used" }));
  });
});
