import { describe, expect, it } from "vitest";

import { refusalOf } from "@norish/shared/lib/trpc-errors";

const REFUSALS = { gone: "a", busy: "b" } as const;

describe("refusalOf", () => {
  it("reads the refusal code an error carries, whatever its sentence", () => {
    expect(refusalOf({ message: "Reworded", data: { refusal: "busy" } }, REFUSALS)).toBe("busy");
    expect(refusalOf({ shape: { data: { refusal: "gone" } } }, REFUSALS)).toBe("gone");
  });

  it("is undefined for an error naming no refusal, or one it does not know", () => {
    expect(refusalOf(new Error("a"), REFUSALS)).toBeUndefined();
    expect(refusalOf({ data: { refusal: "toString" } }, REFUSALS)).toBeUndefined();
    expect(refusalOf(null, REFUSALS)).toBeUndefined();
  });
});
