/** Speaking in Add groceries: the same listening view over rows of an amount, a name and a Store,
 * which Add puts on the list together. */
import type { openMicrophone } from "@/features/groceries/lib/microphone";
import type { ReactNode } from "react";
import AddGroceryPanel from "@/features/groceries/components/panels/add-grocery-panel";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { StoreDto } from "@norish/shared/contracts";
import defaultUnits from "@norish/config/units.default.json";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { renderInEnglish } from "../../../__tests__/helpers/pantry-text";

const server = vi.hoisted(() => ({
  hear: vi.fn(),
  readPhrase: vi.fn(),
  addGroceries: vi.fn(),
  offline: false,
  microphone: null as Parameters<typeof openMicrophone>[0] | null,
}));
const store = (id: string, name: string) =>
  ({ id, name, color: "blue", sortOrder: 0, aisles: [] }) as unknown as StoreDto;
const STORES = [store("s-market", "Market"), store("s-bakery", "Bakery")];

vi.mock("@norish/shared-react/trpc", () => {
  const answers = (key: string, data: unknown) => ({
    queryOptions: () => ({ queryKey: [key], queryFn: () => data, initialData: data }),
    queryKey: () => [key],
  });

  return {
    useTRPCClient: () => ({
      speech: { hear: { mutate: server.hear }, readPhrase: { mutate: server.readPhrase } },
    }),
    useTRPC: () => ({
      households: { get: answers("household", { household: { id: "h", users: [] } }) },
      groceries: {
        names: answers("names", []),
        list: answers("list", { groceries: [], recurringGroceries: [], recipeMap: {} }),
      },
      stores: {
        list: answers("stores", STORES),
        foodStores: answers("foodStores", [
          { ingredientId: "i-milk", storeId: "s-market", name: "milk", localeNames: {} },
        ]),
      },
    }),
  };
});
vi.mock("@norish/shared-react/config", () => ({
  useUnitsQuery: () => ({ units: defaultUnits }),
  useSpellingRules: () => BASE_SPELLING_RULES,
  useRecurrenceConfigQuery: () => ({}),
}));
vi.mock("@norish/shared-react/reader", async (original) => ({
  ...(await original<object>()),
  useDevicePreference: () => ["abbreviated"],
  usePermissions: (select: (permissions: object) => unknown) =>
    select({ canTranscribe: true, canReadPhrases: true }),
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: server.offline }),
}));
vi.mock("@norish/shared-react/groceries", async (original) => ({
  ...(await original<object>()),
  useRecurrenceDetection: () => ({ detectedPattern: null }),
  useAisleChoice: () => ({ aisles: [], aisleId: null, setAisleId: vi.fn(), commit: vi.fn() }),
}));
vi.mock(
  "../../../../../packages/shared-react/src/groceries/use-groceries-mutations",
  async (original) => ({
    ...(await original<object>()),
    useGroceriesMutations: () => ({ addGroceries: server.addGroceries }),
  })
);
vi.mock("@/features/groceries/hooks/use-product-choice", () => ({
  useProductChoice: () => ({ store: null, groceryName: "", ingredientId: null, commit: vi.fn() }),
}));
vi.mock("@/features/groceries/hooks/use-has-device", () => ({ useHasDevice: () => true }));
vi.mock("@/features/groceries/lib/microphone", () => ({
  openMicrophone: (events: Parameters<typeof openMicrophone>[0]) => {
    server.microphone = events;

    return {
      stop: () => {
        events.ended("stopped");
        server.microphone = null;
      },
    };
  },
}));
vi.mock("@/features/groceries/components/panels/recurrence-panel", () => ({
  RecurrencePanel: () => null,
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({
    title,
    titleStart,
    children,
    open,
  }: {
    title: string;
    titleStart?: ReactNode;
    children: ReactNode;
    open: boolean;
  }) =>
    open ? (
      <div aria-label={title} role="dialog">
        {titleStart}
        {children}
      </div>
    ) : null;

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel, PanelPortal: ({ children }: { children: ReactNode }) => children };
});

const onCreate = vi.fn();
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const add = () => screen.getByRole("button", { name: "Add" });
const field = () => screen.queryByPlaceholderText("e.g., 2 lbs chicken breast");
const rows = () =>
  [...document.querySelectorAll<HTMLElement>("[data-grocery-to-add]")].map((row) => [
    row.querySelector("button")!.textContent,
    within(row).getByTestId("row-store").textContent,
  ]);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

async function open() {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });

  renderInEnglish(
    <QueryClientProvider client={client}>
      <AddGroceryPanel
        open
        stores={STORES}
        onCreate={onCreate}
        onCreateRecurring={vi.fn()}
        onOpenChange={vi.fn()}
      />
    </QueryClientProvider>
  );
  await settle();
}
const say = async (text: string, foods: string[]) => {
  server.hear.mockResolvedValueOnce(text);
  server.readPhrase.mockResolvedValueOnce(foods);
  act(() => server.microphone!.clip(Promise.resolve(new Blob(["clip"]))));
  await settle();
};
const speak = () => {
  press("Speak");
  act(() => server.microphone!.started());
};

describe("speaking in Add groceries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(server, { offline: false, microphone: null });
    // A Store list scrolls to its chosen item, which jsdom can't.
    Element.prototype.scrollTo = () => {};
    localStorage.clear();
  });

  it("greys the mic offline and says why, and leaves typing as it is", async () => {
    server.offline = true;
    await open();

    expect(screen.getByRole("button", { name: "Speak" })).toBeDisabled();
    expect(screen.getByText("Speaking needs a connection")).toBeInTheDocument();
    fireEvent.change(field()!, { target: { value: "milk" } });
    fireEvent.click(add());
    expect(onCreate).toHaveBeenCalledWith("milk", null, null);
    expect(server.addGroceries).not.toHaveBeenCalled();
  });

  it("fills rows with their Stores, no day, and Add puts them on the list together", async () => {
    await open();
    speak();
    await say("two litres of milk until Friday and six eggs", ["milk", "eggs"]);

    expect(rows()).toEqual([
      ["2l milk", "Market"],
      ["6× eggs", "StoreNo store"],
    ]);
    expect(screen.getByText("Friday")).not.toHaveClass("text-accent-text");
    fireEvent.click(add());

    expect(server.addGroceries).toHaveBeenCalledExactlyOnceWith([
      { name: "milk", amount: 2, unit: "liter", storeId: "s-market" },
      { name: "eggs", amount: 6, unit: null, storeId: null },
    ]);
    // As after a typed one: the empty field, for the next.
    expect(server.microphone).toBeNull();
    expect(field()).toHaveFocus();
    expect(rows()).toEqual([]);
  });

  it("keeps the list when the view closes, in place of the typed grocery's fields", async () => {
    await open();
    expect(screen.getByText("Store (optional)")).toBeInTheDocument();
    speak();
    await say("milk", ["milk"]);
    press("Back");

    expect(field()).toHaveFocus();
    expect(rows()).toEqual([["milk", "Market"]]);
    expect(screen.queryByText("Store (optional)")).not.toBeInTheDocument();

    fireEvent.change(field()!, { target: { value: "bread" } });
    expect(screen.getByText("Store (optional)")).toBeInTheDocument();
    fireEvent.click(add());
    expect(onCreate).toHaveBeenCalledWith("bread", null, null);
    expect(server.addGroceries).toHaveBeenCalledOnce();
  });

  it("corrects a row as text, goes back to where it was opened, and removes one", async () => {
    await open();
    speak();
    await say("one litre of mill and eggs", ["mill", "eggs"]);
    press("Edit 1l mill");
    expect(server.microphone).toBeNull();
    const text = screen.getByRole("textbox", { name: "Item" });

    expect(text).toHaveValue("1 l mill");
    fireEvent.change(text, { target: { value: "-" } });
    press("Done");
    expect(text).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(text, { target: { value: "2 l milk" } });
    press("Done");

    expect(screen.getByTestId("listen-button")).toBeInTheDocument();
    expect(rows()).toEqual([
      ["2l milk", "Market"],
      ["eggs", "StoreNo store"],
    ]);
    press("Don't add eggs");
    expect(rows()).toHaveLength(1);
  });

  it("changes one row's Store, and automatic goes back to where it went before", async () => {
    await open();
    speak();
    await say("milk and eggs", ["milk", "eggs"]);
    const pick = async (at: number, option: string) => {
      fireEvent.click(screen.getAllByTestId("row-store")[at]!);
      fireEvent.click(await screen.findByRole("option", { name: option }));
    };

    await pick(0, "Bakery");
    expect(rows().map(([, name]) => name)).toEqual(["Bakery", "StoreNo store"]);
    await pick(0, "Auto-detect from history");
    await pick(1, "Bakery");
    expect(rows().map(([, name]) => name)).toEqual(["Market", "Bakery"]);
  });

  it("adds what is read and waits for the rest, which may be nothing", async () => {
    await open();
    speak();
    await say("milk", ["milk"]);
    let answer: (text: string) => void = () => {};

    server.hear.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    server.readPhrase.mockResolvedValueOnce([]);
    act(() => server.microphone!.clip(Promise.resolve(new Blob(["clip"]))));
    await settle();
    fireEvent.click(add());
    expect(server.addGroceries).toHaveBeenCalledOnce();
    expect(screen.getByTestId("listen-button")).toBeInTheDocument();
    await act(async () => answer("well"));
    await settle();

    expect(field()).toHaveFocus();
  });

  it("says no groceries were heard in its own words", async () => {
    await open();
    speak();
    press("Stop listening");
    await settle();

    expect(screen.getByTestId("listening-note")).toHaveTextContent(
      "No groceries heard. Say what you need"
    );
  });
});
