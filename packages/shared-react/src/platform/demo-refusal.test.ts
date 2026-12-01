import { describe, expect, it, vi } from "vitest";

import { DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import type { ToastAdapter } from "./demo-refusal";
import { announceDemoRefusal, mountToast } from "./demo-refusal";

const toast = (): ToastAdapter => ({ show: vi.fn(), translate: (id) => id });

describe("mountToast", () => {
  it("leaves the other toasts mounted when an unmount runs twice", () => {
    const first = toast();
    const second = toast();
    const unmountFirst = mountToast(first);
    const unmountSecond = mountToast(second);

    unmountFirst();
    unmountFirst();
    announceDemoRefusal({ code: DEMO_REFUSAL });
    unmountSecond();

    expect(second.show).toHaveBeenCalledOnce();
  });
});
