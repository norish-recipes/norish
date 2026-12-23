// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import {
  buildRecipeDTO,
  parseHumanDurationToMinutes,
} from "@norish/shared-server/archive/parser-helpers";
import { getUnits } from "@norish/shared-server/config/server-config-loader";
import { GOLDEN_LINES } from "@norish/shared/__tests__/lib/golden-lines";

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getUnits: vi.fn().mockResolvedValue({}),
}));

describe("parseHumanDurationToMinutes", () => {
  it.each([
    ["1 hr 30 min", 90],
    ["1h30m", 90],
    ["90 minutes", 90],
    ["2 hours", 120],
    ["12h", 720],
    ["45 Mins", 45],
    ["1:30", 90],
    ["1 heure 30 min", 90],
    ["1 Std. 30 Min.", 90],
    ["2 Stunden 15 Minuten", 135],
    ["1h30mn", 90],
    ["1h30", 90],
    ["1 h 30 min", 90],
    ["1,5 h", 90],
    ["1.5 hours", 90],
    ["1 heure", 60],
    ["45 mn", 45],
    ["2 hours 350", 120],
    ["1 1/2 hours", 90],
    ["1/2 hour", 30],
    ["1½ hours", 90],
    ["1 ½ hours", 90],
    ["1 u 30 min", 90],
    ["1 uur", 60],
    ["medium heat", undefined],
    ["", undefined],
  ])("reads %j as %j", (text, minutes) => {
    expect(parseHumanDurationToMinutes(text)).toBe(minutes);
  });

  // A field of digits was rescanned from every position, quadratic in its length.
  it("reads a long run of digits in linear time", () => {
    expect(parseHumanDurationToMinutes("1".repeat(200_000))).toBeUndefined();
  });
});

describe("buildRecipeDTO", () => {
  it("drops a line that is only a list marker", async () => {
    const dto = await buildRecipeDTO({
      name: "Marker Recipe",
      ingredientsText: "1 cup quinoa\n•",
      instructionsText: "Mix well",
    });

    expect(dto.recipeIngredients?.map((line) => line.ingredientName)).toEqual(["quinoa"]);
  });

  it("stores the lines as the shared parse reads them", async () => {
    vi.mocked(getUnits).mockResolvedValueOnce(defaultUnits as UnitsMap);

    const dto = await buildRecipeDTO({
      name: "Golden",
      ingredientsText: GOLDEN_LINES.map(({ text }) => text).join("\n"),
      instructionsText: "Cook",
    });

    expect(
      dto.recipeIngredients?.map(({ amount, unit, ingredientName }) => ({
        amount,
        unit,
        name: ingredientName,
      }))
    ).toEqual(GOLDEN_LINES.map(({ line: { amountMax: _, ...line } }) => line));
  });
});
