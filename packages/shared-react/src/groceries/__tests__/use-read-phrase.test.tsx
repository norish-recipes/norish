// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useReadPhrase } from "../use-read-phrase";

const mutate = vi.hoisted(() => vi.fn());

vi.mock("../../trpc", () => ({ useTRPCClient: () => ({ speech: { readPhrase: { mutate } } }) }));

const read = () => renderHook(() => useReadPhrase()).result.current("milk", "en");

describe("useReadPhrase", () => {
  afterEach(() => vi.restoreAllMocks());

  it("tells a server that can't be reached from one that refused", async () => {
    mutate.mockRejectedValueOnce(
      TRPCClientError.from(new TypeError("The network connection was lost."))
    );
    await expect(read()).resolves.toBe("unreachable");
    mutate.mockRejectedValueOnce(
      TRPCClientError.from({
        error: {
          message: "No",
          code: -32603,
          data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 },
        },
      })
    );
    await expect(read()).resolves.toBeNull();
  });

  it("gives up after its time limit", async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(limit.signal);

    mutate.mockImplementationOnce(
      (_, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(TRPCClientError.from(new Error("Aborted"))))
        )
    );
    const answer = read();

    limit.abort();
    await expect(answer).resolves.toBe("timeout");
    expect(timeout).toHaveBeenCalledWith(30_000);
  });
});
