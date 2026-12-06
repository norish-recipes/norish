import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import { useCaldavMutations } from "../use-caldav-mutations";

const testConnection = vi.hoisted(() => vi.fn());

vi.mock("../use-caldav-cache", () => ({
  useCaldavCacheHelpers: () => ({
    cachedConfigVersion: () => undefined,
    applySavedConfig: vi.fn(),
    invalidateConfig: vi.fn(),
  }),
}));

vi.mock("../../trpc", () => ({
  useTRPC: () => {
    const mutation = (mutationFn: () => Promise<unknown> = async () => undefined) => ({
      mutationOptions: (options: object = {}) => ({ ...options, mutationFn }),
    });

    return {
      caldav: {
        saveConfig: mutation(),
        testConnection: mutation(testConnection),
        deleteConfig: mutation(),
        triggerSync: mutation(),
      },
    };
  },
}));

const input = { serverUrl: "https://dav.example.com", username: "ada", password: "secret" };

function render() {
  const platform = fakePlatformAdapter();
  const { result } = renderHook(() => useCaldavMutations(), {
    wrapper: createTestWrapper(createTestQueryClient(), platform),
  });

  return { platform, testConnection: result.current.testConnection };
}

describe("a CalDAV connection test", () => {
  it("toasts a demo refusal and answers nothing to show", async () => {
    testConnection.mockRejectedValueOnce({ data: { refusal: DEMO_REFUSAL, code: "FORBIDDEN" } });
    const { platform, testConnection: test } = render();

    expect(await test(input)).toBeNull();
    expect(platform.toast.show).toHaveBeenCalledExactlyOnceWith({
      severity: "danger",
      title: "common.errors.notInDemo",
    });
  });

  it("answers any other failure with its message, and no toast", async () => {
    testConnection.mockRejectedValueOnce(new Error("Unauthorized"));
    const { platform, testConnection: test } = render();

    expect(await test(input)).toEqual({ success: false, message: "Unauthorized" });
    expect(platform.toast.show).not.toHaveBeenCalled();
  });
});
