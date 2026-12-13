// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  type P = {
    children?: React.ReactNode;
    testID?: string;
    onPress?: () => void;
    disabled?: boolean;
  };

  return {
    Text: ({ children }: P) => createElement("span", null, children),
    View: ({ children, testID }: P) => createElement("div", { "data-testid": testID }, children),
    Pressable: ({ children, onPress, disabled }: P) =>
      createElement("button", { "data-testid": "open", disabled, onClick: onPress }, children),
  };
});
vi.mock("heroui-native", () => ({ Skeleton: () => null, useThemeColor: () => ["#000"] }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/components/card-slice", () => ({
  CardSlice: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/empty-card", () => ({ EmptyCard: () => null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/icon-button", () => ({ IconButton: () => null }));
vi.mock("@/components/ingredient-icon", () => ({ IngredientIcon: () => null }));
vi.mock("@/components/on-sheet", () => ({ useOnSheet: () => false }));
vi.mock("@/components/on-the-list-chip", () => ({ OnTheListChip: () => null }));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => "#000" }));
vi.mock("../components/groceries-states", () => ({ SkeletonCard: () => null }));

const { PantryRowView } = await import("../components/pantry-rows");

const kept = (userId: string) => ({
  id: "p1",
  userId,
  ingredientId: "i1",
  name: "Salt",
  amount: null,
  unit: null,
  expiryDate: null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
});
const actions = () => ({
  open: vi.fn(),
  putOnTheList: vi.fn(),
  keep: vi.fn(),
  fold: vi.fn(),
  showMore: vi.fn(),
});
const row = (userId: string) =>
  ({ type: "kept", item: kept(userId), foodId: "i1", onList: false, edge: "single" }) as never;

describe("a kept Pantry row", () => {
  it("opens its food", () => {
    const a = actions();

    render(<PantryRowView actions={a} row={row("u")} />);
    fireEvent.click(screen.getByTestId("open"));

    expect(a.open).toHaveBeenCalledOnce();
  });

  it("opens nothing while its add is unsynced", () => {
    const a = actions();

    render(<PantryRowView actions={a} row={row("")} />);
    fireEvent.click(screen.getByTestId("open"));

    expect(a.open).not.toHaveBeenCalled();
  });
});
