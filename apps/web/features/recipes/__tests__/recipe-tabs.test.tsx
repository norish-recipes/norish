import { RecipeTabs } from "@/features/recipes/components/read-only/recipe-tabs";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { useState } from "react";

import { recipeTabs } from "@norish/shared-react/recipes";

// jsdom has no Web Animations, which the tab indicator reads on a switch.
Element.prototype.getAnimations ??= () => [];

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

/** A section that remembers being ticked, as the ingredient rows and steps do. */
function Section({ name }: { name: string }) {
  const [ticked, setTicked] = useState(false);

  return (
    <button aria-pressed={ticked} type="button" onClick={() => setTicked(true)}>
      {name}
    </button>
  );
}

const draw = (content: Parameters<typeof recipeTabs>[1]) =>
  render(
    <RecipeTabs
      renderSection={({ name }) => <Section name={name} />}
      tabs={recipeTabs([], content)}
    />
  );

const tabs = () => screen.queryAllByRole("tab").map((tab) => tab.textContent);

describe("RecipeTabs", () => {
  it("draws no tab for a recipe without steps", () => {
    draw({ content: { ingredients: true, source: true } });

    expect(tabs()).toEqual(["ingredients", "info"]);
    expect(screen.queryByText("steps")).not.toBeInTheDocument();
  });

  it("draws no switch for a single tab, only its card", () => {
    draw({ content: { steps: true } });

    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "steps" })).toBeVisible();
  });

  it("draws nothing for a recipe with nothing to show", () => {
    const { container } = draw({ content: {} });

    expect(container).toBeEmptyDOMElement();
  });

  it("opens on the first tab and keeps a ticked row across a switch", () => {
    draw({ content: { ingredients: true, steps: true } });

    expect(screen.getByRole("tab", { name: "ingredients" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    fireEvent.click(screen.getByRole("button", { name: "ingredients" }));
    fireEvent.click(screen.getByRole("tab", { name: "steps" }));
    fireEvent.click(screen.getByRole("tab", { name: "ingredients" }));

    expect(screen.getByRole("button", { name: "ingredients" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("stays on its tab when one appears before it", () => {
    const view = draw({ content: { steps: true } });

    view.rerender(
      <RecipeTabs
        renderSection={({ name }) => <Section name={name} />}
        tabs={recipeTabs([], { content: { ingredients: true, steps: true } })}
      />
    );

    expect(screen.getByRole("tab", { name: "steps" })).toHaveAttribute("aria-selected", "true");
  });
});
