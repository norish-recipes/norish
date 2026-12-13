import { describe, expect, it } from "vitest";

import { DateStringSchema } from "@norish/shared/lib/validation/schemas";

describe("DateStringSchema", () => {
  it.each(["2026-11-27", "2024-02-29", "0001-01-01"])("accepts the real date %s", (date) => {
    expect(DateStringSchema.safeParse(date).success).toBe(true);
  });

  it.each(["2026-13-01", "2026-02-30", "2025-02-29", "0000-01-01", "2026-1-01", "tomorrow", ""])(
    "rejects %s, which is no real date",
    (date) => {
      expect(DateStringSchema.safeParse(date).success).toBe(false);
    }
  );
});
