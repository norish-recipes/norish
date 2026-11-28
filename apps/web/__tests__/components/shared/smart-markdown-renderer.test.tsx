import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import SmartMarkdownRenderer from "@/components/shared/smart-markdown-renderer";

const links = vi.hoisted(() => ({ open: true }));

vi.mock("@norish/shared-react/recipes", () => ({ useRecipeLinksOpen: () => links.open }));
vi.mock("@/components/timer-chip", () => ({
  TimerChip: ({ originalText }: { originalText: string }) => <span>timer:{originalText}</span>,
}));

describe("SmartMarkdownRenderer", () => {
  beforeEach(() => {
    links.open = true;
  });

  it("keeps a recipe reference as text where the reader may not open the recipes it names", () => {
    links.open = false;
    render(<SmartMarkdownRenderer text="See [Sauce](id:recipe-123)." />);

    expect(screen.getByText(/Sauce/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sauce" })).toBeNull();
  });

  it("renders legacy @ tokens as the literal text they always were", () => {
    // Inline linkification is retired outright: Step Ingredients carry the
    // links now, and stored text renders exactly as written.
    render(<SmartMarkdownRenderer text="Season with @salt." />);

    expect(screen.getByText(/Season with @salt\./)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders legacy braced tokens literally too", () => {
    render(<SmartMarkdownRenderer text="Stir @ground black pepper{2 g} in." />);

    expect(screen.getByText(/Stir @ground black pepper\{2 g\} in\./)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps public recipe references as text", () => {
    render(<SmartMarkdownRenderer linkMode="public" text="See [Sauce](id:recipe-123)." />);

    expect(screen.getByText(/Sauce/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sauce" })).toBeNull();
  });

  it("renders private recipe references as recipe links", () => {
    render(<SmartMarkdownRenderer text="See [Sauce](id:recipe-123)." />);

    expect(screen.getByRole("link", { name: "Sauce" })).toHaveAttribute(
      "href",
      "/recipes/recipe-123"
    );
  });

  it("links the recipe a reference names, with a stray [ before it kept as text", () => {
    render(<SmartMarkdownRenderer text="Serve with [a [Sauce](id:recipe-123)." />);

    expect(screen.getByRole("link", { name: "Sauce" })).toHaveAttribute(
      "href",
      "/recipes/recipe-123"
    );
    expect(screen.getByText(/Serve with \[a/)).toBeInTheDocument();
  });

  it("still renders timers beside literal legacy tokens", () => {
    render(
      <SmartMarkdownRenderer
        text="Stir @salt for 10 minutes."
        timerConfig={{
          enabled: true,
          recipeId: "recipe-1",
          recipeName: "Soup",
          stepIndex: 0,
        }}
      />
    );

    expect(screen.getByText("timer:10 minutes")).toBeInTheDocument();
    expect(screen.getByText(/@salt/)).toBeInTheDocument();
  });
});
