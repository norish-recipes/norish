// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PublicRecipeViewDTO } from "@norish/shared/contracts";
import { ShownPageRecipe } from "@norish/shared-react/recipes";

vi.mock("@norish/shared-react/config", () => ({
  useTimersEnabledQuery: () => ({ timersEnabled: true }),
  useTimerKeywordsQuery: () => ({
    timerKeywords: { enabled: true, hours: ["hours"], minutes: ["minutes"], seconds: [] },
  }),
}));

const { useStepTimers } = await import("../hooks/use-step-timers");

const view: PublicRecipeViewDTO = {
  name: "Stew",
  description: null,
  notes: null,
  url: null,
  dishColor: null,
  youtubeVideoId: null,
  servings: 2,
  prepMinutes: null,
  cookMinutes: null,
  totalMinutes: null,
  systemUsed: "metric",
  calories: null,
  fat: null,
  carbs: null,
  protein: null,
  categories: [],
  tags: [],
  recipeIngredients: [],
  steps: [],
  author: null,
  images: [],
  videos: [],
};

const link = { token: "t".repeat(32), recipeId: null, server: "https://norish.example" };

describe("a Share Link's recipe page", () => {
  it("offers no step timer, so nothing keeps or notifies of its token", () => {
    const text = "Simmer for 20 minutes.";

    expect(renderHook(() => useStepTimers(text)).result.current.matches).toHaveLength(1);

    const shown = renderHook(() => useStepTimers(text), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ShownPageRecipe id={`share:${link.token}`} link={link} view={view}>
          {children}
        </ShownPageRecipe>
      ),
    }).result.current;

    expect(shown.matches).toEqual([]);
    expect(shown.marked).toBe(text);
  });
});
