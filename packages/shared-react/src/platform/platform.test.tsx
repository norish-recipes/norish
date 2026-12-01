import type { ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlatformProvider, toastFailure, usePlatform } from "@norish/shared-react/platform";
import {
  fakePlatformAdapter,
  sendAnswered,
  sendRateLimited,
} from "@norish/shared-react/platform/testing";
import { DEMO_RATE_LIMITED, DEMO_REFUSAL } from "@norish/shared/contracts/demo";

const adapter = fakePlatformAdapter();

describe("the platform adapter", () => {
  it("is what the app mounted", () => {
    const { result } = renderHook(() => usePlatform(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <PlatformProvider adapter={adapter}>{children}</PlatformProvider>
      ),
    });

    result.current.navigation.toRecipe("r1");

    expect(result.current.deviceKind).toBe("phone");
    expect(adapter.navigation.toRecipe).toHaveBeenCalledWith("r1");
  });

  it("is missing without a provider", () => {
    expect(() => renderHook(() => usePlatform())).toThrow();
  });
});

describe("a Demo Instance's refusal", () => {
  const shown = (error: unknown) => {
    const demo = fakePlatformAdapter();
    const { result } = renderHook(() => usePlatform(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <PlatformProvider adapter={demo}>{children}</PlatformProvider>
      ),
    });

    result.current.showError(error, "test");

    return demo;
  };

  it.each([
    ["a tRPC refusal", { data: { refusal: DEMO_REFUSAL, code: "FORBIDDEN" } }],
    ["a Better Auth error", { code: DEMO_REFUSAL, status: 403 }],
  ])("is toasted as not in the demo, for %s", (_name, error) => {
    const demo = shown(error);

    expect(demo.toast.show).toHaveBeenCalledExactlyOnceWith({
      severity: "danger",
      title: "common.errors.notInDemo",
    });
    expect(demo.showError).not.toHaveBeenCalled();
  });

  it("is toasted as too many changes, past the demo's limit", () => {
    const demo = shown({ data: { refusal: DEMO_RATE_LIMITED, code: "TOO_MANY_REQUESTS" } });

    expect(demo.toast.show).toHaveBeenCalledExactlyOnceWith({
      severity: "danger",
      title: "common.errors.demoRateLimited",
    });
    expect(demo.showError).not.toHaveBeenCalled();
  });

  it("leaves any other error to the app", () => {
    const error = { data: { code: "FORBIDDEN" } };
    const demo = shown(error);

    expect(demo.toast.show).not.toHaveBeenCalled();
    expect(demo.showError).toHaveBeenCalledWith(error, "test");
  });
});

describe("a Demo Instance's answer to a tRPC write", () => {
  const mounted = () => {
    const demo = fakePlatformAdapter();
    const { result } = renderHook(() => usePlatform(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <PlatformProvider adapter={demo}>{children}</PlatformProvider>
      ),
    });

    return { demo, platform: result.current };
  };
  const rateLimitedToast = {
    severity: "danger",
    title: "common.errors.demoRateLimited",
  };

  it("is toasted once though the call site swallows the error", async () => {
    const { demo } = mounted();

    await sendRateLimited("groceries.toggle").catch(() => null);

    expect(demo.toast.show).toHaveBeenCalledExactlyOnceWith(rateLimitedToast);
  });

  it("is toasted once when the call site hands the error to showError", async () => {
    const { demo, platform } = mounted();
    const error = await sendRateLimited("groceries.toggle").catch((caught: unknown) => caught);

    platform.showError(error, "test");
    toastFailure(platform.toast, error, () => platform.showError("own", "test"));

    expect(demo.toast.show).toHaveBeenCalledExactlyOnceWith(rateLimitedToast);
    expect(demo.showError).not.toHaveBeenCalled();
  });

  it("is not toasted for a write its caller keeps to try again", async () => {
    const { demo } = mounted();

    await sendRateLimited("recipes.importFromUrl", { keeps: () => true }).catch(() => null);

    expect(demo.toast.show).not.toHaveBeenCalled();
  });

  it("leaves an ordinary error to the call site", async () => {
    const { demo, platform } = mounted();
    const error = await sendAnswered("groceries.toggle", {
      code: "INTERNAL_SERVER_ERROR",
      httpStatus: 500,
    }).catch((caught: unknown) => caught);

    platform.showError(error, "test");

    expect(demo.toast.show).not.toHaveBeenCalled();
    expect(demo.showError).toHaveBeenCalledExactlyOnceWith(error, "test");
  });
});
