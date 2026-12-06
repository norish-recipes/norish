import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import ActionsMenu from "@/features/recipes/components/page/actions-menu";

type Children = { children?: ReactNode };

const mocks = vi.hoisted(() => ({
  recipe: { id: "recipe-1", name: "Katsudon", version: 1, url: null as string | null },
  canEdit: true,
  isReimporting: false,
  reimport: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));
vi.mock("@/components/cookbooks/cookbook-icon", () => ({ CookbookIconSolid: () => null }));
vi.mock("@/components/Panel/consumers/mini-calendar", () => ({ default: () => null }));
vi.mock("@/components/Panel/consumers/mini-cookbooks", () => ({ default: () => null }));
vi.mock("@/components/Panel/consumers/mini-groceries", () => ({ default: () => null }));
vi.mock("@/components/share-link-panel", () => ({ default: () => null }));
vi.mock("@/components/shared/delete-recipe-modal", () => ({ DeleteRecipeModal: () => null }));
vi.mock("@/components/shared/pill-menu-item", () => ({
  PillMenuItem: ({
    label,
    isDisabled,
    onPress,
  }: {
    label: string;
    isDisabled?: boolean;
    onPress: () => void;
  }) => (
    <button disabled={isDisabled} type="button" onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock("@/features/recipes/hooks/use-recipe-enrichment", () => ({
  useRecipeEnrichment: () => ({ states: {}, request: vi.fn() }),
}));
vi.mock("@/hooks/use-recipes-mutations", () => ({
  useRecipesMutations: () => ({ deleteRecipes: vi.fn() }),
}));
vi.mock("@/features/recipes/components/page/page-wake-lock", () => ({
  usePageWakeLock: () => ({ isSupported: false, isActive: false, toggle: vi.fn() }),
}));
vi.mock("@/features/recipes/components/page/reimport-recipe-modal", () => ({
  ReimportRecipeModal: ({
    isOpen,
    url,
    onConfirm,
  }: {
    isOpen: boolean;
    url: string;
    onConfirm: () => void;
  }) =>
    isOpen ? (
      <div role="dialog">
        {url}
        <button type="button" onClick={onConfirm}>
          confirm-reimport
        </button>
      </div>
    ) : null,
}));
vi.mock("@norish/web/config/css-tokens", () => ({ cssAIGradientText: "", cssAIIconColor: "" }));
vi.mock("@norish/shared-react/reader", () => ({
  useActiveAllergies: () => ({ allergies: [] }),
  usePermissions: (pick: (p: { isAIEnabled: boolean }) => boolean) => pick({ isAIEnabled: false }),
  useRights: () => ({
    of: () => ({ canUse: true, canEdit: mocks.canEdit, canDelete: false }),
  }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useLoadedPageRecipe: () => mocks.recipe,
  useReimportRecipe: () => ({ reimport: mocks.reimport, isReimporting: mocks.isReimporting }),
}));
vi.mock("@heroui/react", () => ({
  Button: ({ children }: Children) => <div>{children}</div>,
  Dropdown: Object.assign(({ children }: Children) => <div>{children}</div>, {
    Popover: ({ children }: Children) => <div>{children}</div>,
    Menu: ({
      children,
      items = [],
    }: {
      children: (item: unknown) => ReactNode;
      items?: unknown[];
    }) => <div>{items.map(children)}</div>,
  }),
  useOverlayState: () => ({ isOpen: false, open: vi.fn(), close: vi.fn() }),
}));

const URL = "https://example.test/katsudon";

beforeEach(() => {
  mocks.recipe = { id: "recipe-1", name: "Katsudon", version: 1, url: null };
  mocks.canEdit = true;
  mocks.isReimporting = false;
  mocks.reimport.mockReset();
});

const renderMenu = () => render(<ActionsMenu id="recipe-1" onPrint={vi.fn()} />);
const reimportItem = () => screen.queryByRole("button", { name: "recipes.reimport.action" });

describe("the recipe actions menu's Reimport", () => {
  it("is offered only on a recipe imported from a URL that the reader may edit", () => {
    renderMenu().unmount();
    expect(reimportItem()).not.toBeInTheDocument();

    mocks.recipe.url = URL;
    mocks.canEdit = false;
    renderMenu().unmount();
    expect(reimportItem()).not.toBeInTheDocument();

    mocks.canEdit = true;
    renderMenu();
    expect(reimportItem()).toBeEnabled();
  });

  it("asks first, then reimports on confirm", () => {
    mocks.recipe.url = URL;
    renderMenu();

    fireEvent.click(reimportItem()!);
    expect(mocks.reimport).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveTextContent(URL);

    fireEvent.click(screen.getByRole("button", { name: "confirm-reimport" }));
    expect(mocks.reimport).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is held while a reimport is in flight", () => {
    mocks.recipe.url = URL;
    mocks.isReimporting = true;
    renderMenu();

    expect(screen.getByRole("button", { name: "recipes.reimport.reimporting" })).toBeDisabled();
  });
});
