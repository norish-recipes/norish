import { describe, expect, it } from "vitest";

import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { foodIcons } from "../food-icons";

const ONION = { ingredientId: "i-onion", name: "onion", localeNames: {} };

describe("foodIcons", () => {
  const iconOf = foodIcons(
    [ONION, "garlic", { ingredientId: "i-egg", name: "egg", localeNames: { nl: "ei" } }],
    BASE_SPELLING_RULES
  );

  it("shows the icon of a food on hand a typed or spoken name names, in any spelling", () => {
    expect(iconOf("Onions")).toBe("i-onion");
    expect(iconOf("eieren")).toBe("i-egg");
    expect(foodIcons([], BASE_SPELLING_RULES)(ONION)).toBe("i-onion");
  });

  it("shows an exact name's icon before that of a food it reads as the same", () => {
    const pear = { ingredientId: "i-pear", name: "pear", localeNames: {} };
    const pea = { ingredientId: "i-pea", name: "pea", localeNames: {} };
    const icons = foodIcons([pear, pea], BASE_SPELLING_RULES);

    // "pear" also reads as "pea".
    expect(icons("pea")).toBe("i-pea");
    expect(icons("pears")).toBe("i-pear");
  });

  it("shows none where only a name or nothing on hand matches", () => {
    expect(iconOf("garlic")).toBeNull();
    expect(iconOf("butter")).toBeNull();
  });
});
