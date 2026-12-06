import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { parseIngredientLines } from "@norish/shared/lib/ingredient-line";

describe("Locale-aware unit parsing integration", () => {
  const units = defaultUnits as UnitsMap;

  describe("Germanic language unit parsing", () => {
    it("parses German tablespoon", () => {
      const parsed = parseIngredientLines("2 EL Butter", units);

      expect(parsed[0]!.amount).toBe(2);
      expect(parsed[0]!.unit).toBe("tablespoon");
    });

    it("parses Dutch teaspoon", () => {
      const parsed = parseIngredientLines("1 theelepel zout", units);

      expect(parsed[0]!.amount).toBe(1);
      expect(parsed[0]!.unit).toBe("teaspoon");
    });

    it("parses English grams", () => {
      const parsed = parseIngredientLines("500 grams flour", units);

      expect(parsed[0]!.amount).toBe(500);
      expect(parsed[0]!.unit).toBe("gram");
    });
  });

  describe("Latin language unit parsing", () => {
    it("parses French grams", () => {
      const parsed = parseIngredientLines("250 g farine", units);

      expect(parsed[0]!.amount).toBe(250);
      expect(parsed[0]!.unit).toBe("gram");
    });

    it("parses Spanish grams", () => {
      const parsed = parseIngredientLines("100 g harina", units);

      expect(parsed[0]!.amount).toBe(100);
      expect(parsed[0]!.unit).toBe("gram");
    });
  });

  describe("Korean unit parsing", () => {
    it("parses Korean tablespoon", () => {
      const parsed = parseIngredientLines("2 큰술 간장", units);

      expect(parsed[0]!.amount).toBe(2);
      expect(parsed[0]!.unit).toBe("tablespoon");
    });

    it("parses Korean teaspoon", () => {
      const parsed = parseIngredientLines("1 작은술 소금", units);

      expect(parsed[0]!.amount).toBe(1);
      expect(parsed[0]!.unit).toBe("teaspoon");
    });

    it("parses Korean cup", () => {
      const parsed = parseIngredientLines("1 컵 우유", units);

      // 컵 is the cup's own Korean name; it was a glass's alternate too, and
      // the later of two claims won, until every word got one owner.
      expect(parsed[0]!.amount).toBe(1);
      expect(parsed[0]!.unit).toBe("cup");
    });
  });
});
