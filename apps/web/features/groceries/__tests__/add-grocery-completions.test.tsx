/**
 * Completions in the add-grocery panel: the household's grocery names complete the name part of
 * the text, the amount typed stays, and only the forward arrow takes the ghost text.
 */
import type { ReactNode } from "react";
import AddGroceryPanel from "@/features/groceries/components/panels/add-grocery-panel";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

const reads = vi.hoisted(() => ({
  names: [] as string[],
  list: [] as Array<{ name: string; isDone: boolean }>,
}));

vi.mock("@norish/shared-react/trpc", () => ({
  useTRPC: () => ({
    groceries: {
      names: { queryOptions: () => ({ queryKey: ["names"], data: reads.names }) },
      list: { queryOptions: () => ({ queryKey: ["list"], data: { groceries: reads.list } }) },
    },
  }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({}),
  useQuery: (options: { enabled?: boolean; data?: unknown; select?: (data: never) => unknown }) => {
    if (options.enabled === false) return { data: undefined };

    return { data: options.select ? options.select(options.data as never) : options.data };
  },
}));
vi.mock("@norish/shared-react/config", () => ({ useUnitsQuery: () => ({ units: {} }) }));
vi.mock("@norish/shared-react/reader", () => ({
  usePermissions: () => false,
  useHousehold: () => ({ household: null }),
  useDevicePreference: () => ["abbreviated"],
}));
// Speaking has tests of its own.
vi.mock("@/features/groceries/hooks/use-listening", () => ({
  useListening: () => ({
    phrases: [],
    parts: [],
    stop: () => false,
    saved: () => {},
    discard: () => {},
  }),
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: false }),
}));
vi.mock("@norish/shared-react/groceries", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGroceriesToAdd: () => ({
    lines: [],
    rows: [],
    canSave: false,
    read: (text: string) => [text],
    add: (typed: (() => void) | null, saved: () => void) => {
      typed?.();
      saved();
    },
  }),
  useUsuals: () => ({ chips: [], all: [], add: vi.fn() }),
  useRecurrenceDetection: () => ({ detectedPattern: null }),
  useAisleChoice: () => ({ aisles: [], aisleId: null, setAisleId: vi.fn(), commit: vi.fn() }),
}));
vi.mock("@/features/groceries/hooks/use-product-choice", () => ({
  useProductChoice: () => ({ store: null, groceryName: "", ingredientId: null, commit: vi.fn() }),
}));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: { text: string }) =>
    values ? `${key} ${values.text}` : key,
  useLocale: () => "en",
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({ children, open }: { children: ReactNode; open: boolean }) =>
    open ? <div>{children}</div> : null;

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel, usePanelHeight: () => () => 0 };
});
vi.mock("@/features/groceries/components/panels/recurrence-panel", () => ({
  RecurrencePanel: () => null,
}));
vi.mock("@/features/groceries/components/panels/store-selector", () => ({
  StoreSelector: ({ onSelectionChange }: { onSelectionChange: (id: string | null) => void }) => (
    <select
      data-testid="store-selector"
      onChange={(event) => onSelectionChange(event.target.value || null)}
    >
      <option value="">none</option>
      <option value="store-a">Store A</option>
    </select>
  ),
}));

const onCreate = vi.fn();

function renderPanel() {
  render(
    <AddGroceryPanel
      open
      stores={[]}
      onCreate={onCreate}
      onCreateRecurring={vi.fn()}
      onOpenChange={vi.fn()}
    />
  );

  return { user: userEvent.setup(), field: screen.getByPlaceholderText("placeholder") };
}

const ghost = () => screen.queryByTestId("grocery-ghost");
const fills = () =>
  screen
    .queryAllByRole("button", { name: /^fill / })
    .map((button) => [button.getAttribute("aria-label"), button.textContent]);

describe("AddGroceryPanel Completions", () => {
  beforeEach(() => {
    onCreate.mockClear();
    reads.names = ["milk", "mince", "mint"];
    reads.list = [];
  });

  it("completes the name after the amount: buttons show the name, labelled with the fill", async () => {
    const { user, field } = renderPanel();

    await user.type(field, "2 mi");
    expect(ghost()).toHaveAttribute("aria-hidden", "true");
    expect(ghost()).toHaveTextContent("lk");
    expect(fills()).toEqual([
      ["fill 2 milk", "milk"],
      ["fill 2 mince", "mince"],
      ["fill 2 mint", "mint"],
    ]);
  });

  it("→ at the end takes the ghost text and Enter adds it", async () => {
    const { user, field } = renderPanel();

    await user.type(field, "2 mi{ArrowRight}");
    expect(field).toHaveValue("2 milk");

    await user.keyboard("{Enter}");
    expect(onCreate).toHaveBeenCalledWith("2 milk", null, null);
  });

  it("a click on the ghost's arrow takes the ghost text and keeps the field focused", async () => {
    const { user, field } = renderPanel();

    await user.type(field, "2 mi");
    await user.click(screen.getByTestId("grocery-ghost-accept"));
    expect(field).toHaveValue("2 milk");
    expect(field).toHaveFocus();
  });

  it("Enter adds exactly what was typed, never the ghost text", async () => {
    const { user, field } = renderPanel();

    await user.type(field, "2 mi{Enter}");
    expect(onCreate).toHaveBeenCalledWith("2 mi", null, null);
  });

  it("Tab moves focus to the Completions and leaves the text alone", async () => {
    const { user, field } = renderPanel();

    await user.type(field, "2 mi");
    await user.tab();
    expect(screen.getByRole("button", { name: "fill 2 milk" })).toHaveFocus();
    expect(field).toHaveValue("2 mi");
  });

  it("shows no ghost and leaves → alone when the caret is not at the end", async () => {
    const { user, field } = renderPanel();

    await user.type(field, "2 mi{ArrowLeft}");
    expect(ghost()).not.toBeInTheDocument();

    await user.keyboard("{ArrowRight}");
    expect(field).toHaveValue("2 mi");
  });

  it("a Completion fills only the name, keeping the Store picked for this add", async () => {
    const { user, field } = renderPanel();

    await user.selectOptions(screen.getByTestId("store-selector"), "store-a");
    await user.type(field, "2 mi");
    await user.click(screen.getByRole("button", { name: "fill 2 mint" }));
    expect(field).toHaveValue("2 mint");
    expect(field).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(onCreate).toHaveBeenCalledWith("2 mint", "store-a", null);
  });

  it("offers a name still open on the list", async () => {
    reads.list = [{ name: "Milk", isDone: false }];
    const { user, field } = renderPanel();

    await user.type(field, "mi");
    expect(fills().map(([, shown]) => shown)).toEqual(["milk", "mince", "mint"]);
  });
});
