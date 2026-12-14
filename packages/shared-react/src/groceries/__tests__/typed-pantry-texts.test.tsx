/** What each text of the shared table does on a screen before the server answers. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import {
  KEPT_FOODS,
  OTHER_FOODS,
  TYPED_PANTRY_TEXTS,
} from "@norish/shared/__tests__/lib/typed-pantry-texts";
import { foldName, nameWords } from "@norish/shared/lib/fold-name";
import { pantryFoods } from "@norish/shared/lib/pantry";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { foodNamedAsTyped } from "../../ingredients/food-named-as-typed";
import { usePantryField } from "../use-pantry-field";
import { createMockPantryIngredient } from "./test-utils";

const PANTRY_KEY = vi.hoisted(() => ["pantry", "list"]);
const sent = vi.hoisted(() => vi.fn());

vi.mock("../../config", async () => {
  const { default: units } = await import("@norish/config/units.default.json");

  return { useSpellingRules: () => BASE_SPELLING_RULES, useUnitsQuery: () => ({ units }) };
});
vi.mock("../../reader/use-today", () => ({ useToday: () => "2026-12-13" }));
vi.mock("../../trpc", () => {
  const options = (name: string) => ({
    mutationOptions: (given?: object) => ({
      ...given,
      mutationKey: [["pantry", name]],
      mutationFn: sent,
    }),
  });

  return {
    useTRPC: () => ({
      pantry: {
        pathKey: () => [["pantry"]],
        list: { queryKey: () => PANTRY_KEY },
        add: options("add"),
        saveFood: options("saveFood"),
      },
    }),
  };
});

const kept = (name: string, given: Partial<PantryIngredientDto> = {}) =>
  createMockPantryIngredient({ id: `p-${name}`, ingredientId: `i-${name}`, name, ...given });
const found = (name: string) => ({ id: `i-${name}`, name, localeNames: {} });
const KEPT = KEPT_FOODS.map((name) => kept(name));

/** What the catalogue's search finds: the foods not kept whose name holds every word. */
const search = (text: string) =>
  OTHER_FOODS.filter((name) => nameWords(text).every((word) => foldName(name).includes(word))).map(
    found
  );

describe("a text typed in the Pantry's field", () => {
  let client: ReturnType<typeof createTestQueryClient>;
  const rows = () => client.getQueryData<PantryIngredientDto[]>(PANTRY_KEY)!;

  beforeEach(() => {
    client = createTestQueryClient();
    sent.mockReset().mockImplementation(() => new Promise(() => {}));
  });

  function type(text: string, items = KEPT) {
    client.setQueryData(PANTRY_KEY, items);
    const { result } = renderHook(() => usePantryField(items, "en", BASE_SPELLING_RULES), {
      wrapper: createTestWrapper(client, fakePlatformAdapter()),
    });

    act(() => result.current.setDraft(text));

    return result;
  }

  for (const row of TYPED_PANTRY_TEXTS) {
    for (const amount of ["", "2 "]) {
      it.each([
        ["found", search(row.text), row.unsynced],
        ["nothing found", [], row.unsyncedOffline ?? row.unsynced],
      ] as const)(
        `"${amount}${row.text}" is one entry of its own, %s`,
        async (_, matches, name) => {
          const field = type(`${amount}${row.text}`);

          expect(field.current.canAdd).toBe(true);
          act(() => void field.current.keep(field.current.typed, matches));
          expect(rows()).toEqual([...KEPT, expect.objectContaining({ name, userId: "" })]);
          await vi.waitFor(() =>
            expect(sent.mock.calls[0]?.[0]).toMatchObject({
              name: row.sent ?? row.text,
              splitCommas: true,
            })
          );
        }
      );
    }

    it(`"${row.text}" is ${row.picked ? `the found ${row.picked}` : "no one found food"}`, () => {
      for (const matches of [search(row.text), OTHER_FOODS.map(found)]) {
        const named = foodNamedAsTyped(row.text, matches, BASE_SPELLING_RULES)?.name ?? null;

        // "milk 1,5%" is milk, where the search found milk.
        expect(named).toBe(row.text === "milk 1,5%" && matches.length > 1 ? "milk" : row.picked);
      }
    });
  }

  it("is nothing to add where its commas and joining words leave no food", () => {
    for (const text of [",", "and, or"]) expect(type(text).current.canAdd, text).toBe(false);
  });

  it("is the food kept whole, not the one before its comma", () => {
    const diced = kept("chicken, diced");

    expect(type("chicken, diced", [...KEPT, diced]).current.canAdd).toBe(false);
    // Chicken at home says nothing of the diced chicken that ran out, nor the reverse.
    const field = type("chicken, diced", [...KEPT, { ...diced, runOut: true }]);

    expect(field.current.canAdd).toBe(true);
    act(() => void field.current.keep(field.current.typed));
    expect(rows()).toEqual([...KEPT, { ...diced, runOut: false, version: 2 }]);
    expect(type("chicken", [diced]).current.canAdd).toBe(true);
    expect(foodNamedAsTyped("chicken", [found("chicken, diced")], BASE_SPELLING_RULES)).toBe(
      undefined
    );
  });

  it("is a list though an entry not synced is named as it", () => {
    // An edited recipe line's text: the server files it under onions.
    const line = kept("onions, diced", { ingredientId: "", userId: "" });

    expect(type("onions, diced", [line]).current.canAdd).toBe(true);
    expect(type("onions", [line]).current.canAdd).toBe(false);
  });

  it("is the food held as a text with a note, as the list then groups them", () => {
    const line = kept("olie om te bakken", { ingredientId: "", userId: "" });
    const field = type("olie", [line]);

    expect(field.current).toMatchObject({ canAdd: false, named: [line] });
  });

  it.each(["mac and cheese", "chicken, diced"])(
    "is the kept %s, named whole, on the list",
    (text) => {
      const held = kept(text, { amount: 1, expiryDate: "2026-12-20" });
      const field = type(`2 ${text}`, [...KEPT, held]);

      expect(field.current.named).toEqual([held]);
      act(() => void field.current.keep(field.current.typed));
      expect(pantryFoods(rows(), "en").find(({ entries }) => entries.includes(held))).toMatchObject(
        {
          entries: [{ amount: 1 }, { amount: 2, userId: "" }],
        }
      );
    }
  );

  it("is a found food's own entry on the list, not its first word's", () => {
    const field = type("2 chicken, diced");

    act(() => void field.current.keep(field.current.typed, [found("chicken, diced")]));
    expect(pantryFoods(rows(), "en").map(({ entries }) => entries.length)).toEqual([1, 1, 1]);
  });

  it("is a food of its own beside an entry not synced where either may be several foods", () => {
    for (const [text, name] of [
      ["coconut milk", "coconut & milk"],
      ["coconut & milk", "coconut milk"],
    ] as const) {
      const held = kept(name, { ingredientId: "", userId: "" });

      expect(type(text, [held]).current, text).toMatchObject({ canAdd: true, named: [] });
    }
  });
});
