// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/empty-card", () => ({
  EmptyCard: ({ testID, action }: { testID: string; action?: unknown }) => (
    <i data-action={action ? "yes" : "no"} data-testid={testID} />
  ),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));

const { CookbooksEmpty, LibraryEmpty, LibraryNoResults } =
  await import("../components/library-states");

describe("the Library's empty states", () => {
  it.each([
    ["no recipe", <LibraryEmpty key="a" />, "library-empty"],
    ["no cookbook", <CookbooksEmpty key="b" />, "library-cookbooks-empty"],
  ])("%s is a card without a button, the header plus adds", (_, card, testID) => {
    render(card);

    expect(screen.getByTestId(testID).dataset.action).toBe("no");
  });

  it("keeps Clear filters on the no-results card", () => {
    render(<LibraryNoResults onClear={() => {}} />);

    expect(screen.getByTestId("library-no-results").dataset.action).toBe("yes");
  });
});
