/** A Share Link's read is the server's answer of now: never reused by a later opening, and a
 * "not found" ends whatever the screen showed. */
import { act, renderHook, waitFor } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestWrapper } from "@norish/shared-react/platform/testing";

import { createOfflineQueryClient } from "../../offline/cache-manager";
import { resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { useSharedCopy } from "../use-shared-copy";
import { useSharedViewQuery } from "../use-shared-view-query";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const notFound = TRPCClientError.from({
  error: { message: "gone", code: -32000, data: { code: "NOT_FOUND", httpStatus: 404 } },
});
const view = { kind: "recipe", recipe: { name: "Soup" }, copy: { saved: null } };

describe("useSharedViewQuery", () => {
  let reads: number;
  let answer: () => Promise<unknown>;
  let queryClient: ReturnType<typeof createOfflineQueryClient>;

  const open = () =>
    renderHook(() => useSharedViewQuery("t"), { wrapper: createTestWrapper(queryClient) });

  beforeEach(() => {
    resetTRPCFake();
    reads = 0;
    answer = () => Promise.resolve(view);
    serveTRPC(() => (reads++, answer()));
    queryClient = createOfflineQueryClient();
  });

  it("reads the link afresh at each opening and keeps nothing once the screen closes", async () => {
    const first = open();

    await waitFor(() => expect(first.result.current.view).toEqual(view));
    first.unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(queryClient.getQueryCache().findAll({ queryKey: [["shareLinks"]] })).toHaveLength(0);

    answer = () => Promise.reject(notFound);
    const second = open();

    expect(second.result.current.view).toBeNull();
    await waitFor(() => expect(second.result.current.error).toBe(notFound));
    expect(reads).toBe(2);
  });

  it("reads afresh even while another screen still shows the link, as Save's state does", async () => {
    const page = open();

    await waitFor(() => expect(page.result.current.view).toEqual(view));
    renderHook(() => useSharedCopy({ token: "t" }), { wrapper: createTestWrapper(queryClient) });
    await waitFor(() => expect(reads).toBe(2));
  });

  it("drops what it showed once the server says the link is not found", async () => {
    const page = open();

    await waitFor(() => expect(page.result.current.view).toEqual(view));
    answer = () => Promise.reject(notFound);
    await act(() => queryClient.refetchQueries());

    await waitFor(() => expect(page.result.current.error).toBe(notFound));
    expect(page.result.current.view).toBeNull();
  });
});
