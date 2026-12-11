// @vitest-environment jsdom
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));

const { HingeProbe } = await import("@/lib/hinge-probe");
const { hingePosture } = await import("@/lib/hinge-posture");

describe("HingeProbe", () => {
  it("keeps the posture while another probe is mounted, and opens it once the last unmounts", () => {
    const first = render(<HingeProbe />);
    const second = render(<HingeProbe />);

    hingePosture.set("halfOpen");
    first.unmount();
    expect(hingePosture.get()).toBe("halfOpen");
    second.unmount();
    expect(hingePosture.get()).toBe("open");
  });
});
