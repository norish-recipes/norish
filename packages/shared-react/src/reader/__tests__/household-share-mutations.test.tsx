import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
  sendAnswered,
} from "@norish/shared-react/platform/testing";
import { DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import { resetTRPCFake, serveTRPC } from "../../trpc/testing";
import { useHouseholdShareMutations } from "../use-household-shares";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

describe("useHouseholdShareMutations", () => {
  beforeEach(() => resetTRPCFake());

  it("says only that the demo refused an acceptance", async () => {
    const adapter = fakePlatformAdapter();

    serveTRPC((path) =>
      sendAnswered(path, { code: "FORBIDDEN", httpStatus: 403, refusal: DEMO_REFUSAL })
    );
    const { result } = renderHook(() => useHouseholdShareMutations(), {
      wrapper: createTestWrapper(createTestQueryClient(), adapter),
    });

    let went: boolean | undefined;

    await act(async () => {
      went = await result.current.acceptInvite("token");
    });

    expect(went).toBe(false);
    await waitFor(() => expect(adapter.toast.show).toHaveBeenCalled());
    expect(adapter.toast.show).toHaveBeenCalledExactlyOnceWith({
      severity: "danger",
      title: "common.errors.notInDemo",
    });
  });
});
