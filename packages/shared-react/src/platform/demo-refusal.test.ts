import { describe, expect, it, vi } from "vitest";

import { DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import type { ToastAdapter } from "./demo-refusal";
import { announceDemoRefusal, mountToast } from "./demo-refusal";

const toast = (): ToastAdapter => ({ show: vi.fn(), translate: (id) => id });

describe("mountToast", () => {
  it("removes only its own toast, and nothing when it is no longer mounted", () => {
    const first = toast();
    const second = toast();
    const unmountFirst = mountToast(first);
    const unmountSecond = mountToast(second);

    unmountFirst();
    // First is gone and second is mounted: a repeat must leave second in place.
    unmountFirst();
    announceDemoRefusal({ code: DEMO_REFUSAL });
    unmountSecond();
    announceDemoRefusal({ code: DEMO_REFUSAL });

    expect(second.show).toHaveBeenCalledOnce();
    expect(first.show).not.toHaveBeenCalled();
  });
});
