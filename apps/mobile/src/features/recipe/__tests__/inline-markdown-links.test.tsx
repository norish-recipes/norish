// @vitest-environment jsdom
/** A recipe link in text opens only a recipe the reader may view; otherwise it reads as text. */
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ open: true, toRecipe: vi.fn() }));

vi.mock("react-native", () => ({
  Linking: { openURL: vi.fn() },
  Text: ({
    children,
    accessibilityRole,
    onPress,
  }: {
    children: ReactNode;
    accessibilityRole?: string;
    onPress?: () => void;
  }) => (
    <span role={accessibilityRole} onClick={onPress}>
      {children}
    </span>
  ),
}));
vi.mock("@norish/shared-react/platform", () => ({
  usePlatform: () => ({ navigation: { toRecipe: held.toRecipe } }),
}));
vi.mock("@norish/shared-react/recipes", () => ({ useRecipeLinksOpen: () => held.open }));

const { InlineMarkdown } = await import("../components/inline-markdown");

describe("InlineMarkdown recipe links", () => {
  beforeEach(() => {
    held.open = true;
    held.toRecipe.mockClear();
  });

  it("opens the recipe a link names where the reader may view it", () => {
    render(<InlineMarkdown text="See [Sauce](id:recipe-123)." />);
    fireEvent.click(screen.getByRole("link"));

    expect(held.toRecipe).toHaveBeenCalledWith("recipe-123");
  });

  it("reads as text where the reader may not view the recipes it names", () => {
    held.open = false;
    render(
      <InlineMarkdown text="See [Sauce](id:recipe-123) or [the site](https://example.com)." />
    );

    expect(screen.getByText(/Sauce/)).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});
