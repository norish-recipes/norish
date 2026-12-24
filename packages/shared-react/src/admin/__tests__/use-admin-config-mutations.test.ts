import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AIConfigInput } from "@norish/config/zod/server-config";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";

import { answerCall, failCall, keyOf, resetTRPCFake, sentCall } from "../../trpc/testing";
import { useAIConfigMutations, useAuthProviderMutations } from "../use-admin-config-mutations";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const CONFIG: AIConfigInput = {
  enabled: true,
  provider: "openai",
  model: "gpt",
  temperature: 1,
  maxTokens: 1000,
};
const CONFIGS = keyOf("admin.getAllConfigs");

afterEach(resetTRPCFake);

describe("useAIConfigMutations", () => {
  it("reads the keys' warnings again, as transcription may reuse the AI key", async () => {
    const queryClient = createTestQueryClient();
    const rejections = keyOf("admin.aiKeyRejections");

    queryClient.setQueryData(rejections, []);
    const { result } = renderHook(() => useAIConfigMutations(), {
      wrapper: createTestWrapper(queryClient, fakePlatformAdapter()),
    });

    act(() => void result.current.save(CONFIG));
    await answerCall("admin.updateAIConfig", { success: true });

    expect(queryClient.getQueryState(rejections)?.isInvalidated).toBe(true);
  });
});

describe("useAuthProviderMutations", () => {
  it("shows a failed removal once and leaves the provider in place", async () => {
    const queryClient = createTestQueryClient();
    const platform = fakePlatformAdapter();

    queryClient.setQueryData(CONFIGS, {});
    const { result } = renderHook(() => useAuthProviderMutations(), {
      wrapper: createTestWrapper(queryClient, platform),
    });
    let removed: Promise<boolean> | undefined;

    act(() => {
      removed = result.current.remove("github");
    });
    await sentCall("admin.auth.deleteProvider");
    await failCall("admin.auth.deleteProvider");

    expect(await removed).toBe(false);
    expect(queryClient.getQueryState(CONFIGS)?.isInvalidated).toBe(false);
    expect(platform.showError).toHaveBeenCalledOnce();
    expect(platform.showError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "offline" }),
      "admin-auth-provider:delete:github"
    );
  });
});
