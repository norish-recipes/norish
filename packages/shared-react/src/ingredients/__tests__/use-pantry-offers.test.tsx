/** The Add screens' tiles: a typed text that is one food ends them with a tile of its own. */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { usePantryOffers } from "../use-pantry-offers";

const catalogue = vi.hoisted(() => ({
  matches: [] as { id: string; name: string; localeNames: Record<string, string> }[],
  searching: false,
  loading: false,
}));

vi.mock("../../config", async () => {
  const { spellingRules } = await import("@norish/shared/lib/spelling-keys");
  const rules = spellingRules({});

  return { useSpellingRules: () => rules };
});
vi.mock("../use-pantry-catalogue", () => ({ usePantryCatalogue: () => catalogue }));

const words = { locale: "en", say: (message: string) => message };
const kinds = (typed: string, asTyped = true) =>
  renderHook(() =>
    usePantryOffers({ draft: typed, typed, known: [] }, [], words, { asTyped })
  ).result.current.offers.map((offer) => `${offer.kind}:${offer.name}`);

describe("usePantryOffers", () => {
  beforeEach(() => {
    catalogue.matches = [];
    catalogue.searching = false;
    catalogue.loading = false;
  });

  it("offers a food nothing matches as typed", () => {
    expect(kinds("zorbleberry")).toEqual(["typed:zorbleberry"]);
  });

  it("offers it after the catalogue's matches, and only once the search is done", () => {
    catalogue.matches = [{ id: "i-milk", name: "milk", localeNames: {} }];
    expect(kinds("buttermilk")).toEqual(["match:milk", "typed:buttermilk"]);
    expect(kinds("milk")).toEqual(["match:milk"]);

    catalogue.searching = true;
    expect(kinds("buttermilk")).toEqual(["match:milk"]);
  });

  it("waits while the matches shown are still an earlier text's", () => {
    // After "milk", "rice" is typed: milk's answer stays, with no skeleton, until rice's comes.
    catalogue.matches = [{ id: "i-milk", name: "milk", localeNames: {} }];
    catalogue.searching = true;
    expect(kinds("rice")).toEqual(["match:milk"]);

    catalogue.matches = [];
    catalogue.searching = false;
    expect(kinds("rice")).toEqual(["typed:rice"]);
  });

  it("offers none for a list, a text that names no food, or a screen that doesn't ask", () => {
    expect(kinds("milk, eggs")).toEqual([]);
    expect(kinds("500 g")).toEqual([]);
    expect(kinds("zorbleberry", false)).toEqual([]);
  });
});
