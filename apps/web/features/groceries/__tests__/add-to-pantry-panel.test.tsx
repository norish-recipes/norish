/** Add to pantry: the text, the tiles and the entry step all lead to the "to add" list, which only
 * Add saves. */
import type { ReactNode } from "react";
import { AddToPantryPanel } from "@/features/groceries/components/pantry/add-to-pantry-panel";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import "@testing-library/jest-dom";

import type { PantryAddStart } from "@norish/shared-react/groceries";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { pantryEntry, renderInEnglish } from "../../../__tests__/helpers/pantry-text";

const addPantryIngredient = vi.fn();
const onion = { id: "i-onion", name: "onion", localeNames: {}, icon: null };
const garlic = { ingredientId: "i-garlic", name: "garlic" };

vi.mock("../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient }),
}));
vi.mock("../../../../../packages/shared-react/src/reader/use-household", () => ({
  useHousehold: () => null,
}));
vi.mock("../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-15",
}));
const readBarcode = vi.fn();

vi.mock("../../../../../packages/shared-react/src/trpc", () => ({
  useTRPCClient: () => ({ pantry: { readBarcode: { query: readBarcode } } }),
}));
/** The household the reader is in, read through the real household rule. */
let household: string | null = null;

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useQueryClient: () => ({ getQueryData: () => ({ household: household && { id: household } }) }),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel is mocked here, so the real hooks come by path
  ...(await import("../../../../../packages/shared-react/src/groceries/use-pantry-add-screen")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-pantry-stock-text")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-stock-text")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-pantry-field")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-pantry-to-add")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-food-choice")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-row-step")),
}));
vi.mock("../../../../../packages/shared-react/src/groceries/use-pantry-suggestions", () => ({
  usePantrySuggestions: () => ({ suggestions: [] }),
}));
vi.mock("@norish/shared-react/config", () => ({
  useUnitsQuery: () => ({ units: {} }),
  useSpellingRules: () => BASE_SPELLING_RULES,
  useBarcodeLookupQuery: () => true,
}));

let offline = false;

vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: offline }),
}));

const detect = vi.fn();
const loadReader = vi.fn();

vi.mock("@/features/groceries/lib/barcode-reader", () => ({
  loadBarcodeReader: () => loadReader(),
}));
vi.mock("../../../../../packages/shared-react/src/ingredients/use-pantry-catalogue", () => ({
  usePantryCatalogue: (typed: string) => ({ matches: typed.startsWith("onion") ? [onion] : [] }),
}));
vi.mock("@norish/shared-react/ingredients", async () => ({
  useIngredientIcons: vi.fn(),
  // @boundaries-ignore the barrel is mocked here, so the real offers come by path
  ...(await import("../../../../../packages/shared-react/src/ingredients/pantry-offers")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/ingredients/use-pantry-offers")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/ingredients/data-sources")),
}));
vi.mock("@/components/ingredients/ingredient-icon", () => ({ IngredientIcon: () => null }));
vi.mock("@/features/groceries/components/pantry/from-your-recipes", () => ({
  FromYourRecipes: ({
    isAdded,
    onOpen,
    onToggle,
  }: {
    isAdded: (food: typeof garlic) => boolean;
    onOpen: (food: typeof garlic) => void;
    onToggle: (food: typeof garlic) => void;
  }) => (
    <div data-testid="from-your-recipes">
      <button type="button" onClick={() => onOpen(garlic)}>
        open garlic
      </button>
      <button type="button" onClick={() => onToggle(garlic)}>
        {isAdded(garlic) ? "uncheck garlic" : "plus garlic"}
      </button>
    </div>
  ),
}));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({
    formatUnitOnly: (unit: string) => unit,
    formatAmountUnit: (amount: number | null) => (amount === null ? "" : `${amount}×`),
  }),
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({
    title,
    titleStart,
    children,
  }: {
    title: string;
    titleStart?: ReactNode;
    children: ReactNode;
  }) => (
    <div role="dialog" aria-label={title}>
      {titleStart}
      {children}
    </div>
  );

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel, PanelPortal: ({ children }: { children: ReactNode }) => children };
});

const onClose = vi.fn();
const show = () =>
  renderInEnglish(<AddToPantryPanel open items={[pantryEntry()]} onClose={onClose} />);
const name = () => screen.getByTestId("pantry-name");
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const press = (label: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name: label }));
const add = () => screen.getByTestId("add-pantry-ingredient");
const plain = { amount: null, unit: null, expiryDate: null };

beforeEach(() => {
  vi.clearAllMocks();
  offline = false;
  household = null;
});

describe("AddToPantryPanel", () => {
  it("opens on the field, with foods from your recipes and Add greyed", () => {
    show();

    expect(name()).toHaveFocus();
    expect(screen.getByTestId("from-your-recipes")).toBeInTheDocument();
    expect(screen.queryByLabelText("Amount")).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it("puts a tile's food on the list with +, and adds it only on Add", () => {
    show();
    press("plus garlic");

    expect(screen.getByText("To add")).toBeInTheDocument();
    expect(addPantryIngredient).not.toHaveBeenCalled();
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledWith(garlic, "garlic", plain, {
      oneFood: true,
      locale: "en",
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("takes a food off again with its check, or with its row's button", () => {
    show();
    press("plus garlic");
    press("uncheck garlic");
    expect(add()).toBeDisabled();

    press("plus garlic");
    press("Don't add garlic");
    expect(screen.queryByText("To add")).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it("keeps the list in sight under a typed text", () => {
    show();
    press("plus garlic");
    type(name(), "milk");

    expect(screen.getByText("To add")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Edit garlic/ })).toBeInTheDocument();
  });

  it("opens a tile's amount step, whose Done puts the food on the list", () => {
    show();
    press("open garlic");

    expect(screen.getByRole("dialog", { name: "garlic" })).toBeInTheDocument();
    type(screen.getByLabelText("Amount"), "3");
    press("Done");

    expect(screen.getByRole("button", { name: "Edit garlic, 3×" })).toBeInTheDocument();
    expect(addPantryIngredient).not.toHaveBeenCalled();
  });

  it("leaves the list as it was on Back", () => {
    show();
    press("open garlic");
    type(screen.getByLabelText("Amount"), "3");
    press("Back");

    expect(screen.queryByText("To add")).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it("corrects a row through the same step", () => {
    show();
    press("plus garlic");
    press("Edit garlic");
    type(screen.getByLabelText("Amount"), "2");
    press("Done");
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(addPantryIngredient).toHaveBeenCalledWith(
      garlic,
      "garlic",
      { ...plain, amount: 2 },
      expect.anything()
    );
  });

  it("has no Add multiple switch on the list, and Add closes", () => {
    show();
    expect(screen.queryByRole("switch", { name: "Add multiple" })).toBeNull();
    type(name(), "leek");
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("fills the amount from the text, until it is set by hand", () => {
    show();
    type(name(), "2 onions");
    expect(screen.getByLabelText("Amount")).toHaveValue("2");

    type(screen.getByLabelText("Amount"), "5");
    type(name(), "3 onions");
    expect(screen.getByLabelText("Amount")).toHaveValue("5");
  });

  it("adds the list and what is typed on Enter, and closes", () => {
    show();
    press("plus garlic");
    type(name(), "2 onions");
    fireEvent.keyDown(name(), { key: "Enter" });

    expect(addPantryIngredient).toHaveBeenCalledTimes(2);
    expect(addPantryIngredient).toHaveBeenLastCalledWith(
      "onions",
      "onions",
      { amount: 2, unit: null, expiryDate: null },
      { splitCommas: true, locale: "en", catalogue: [onion] }
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("puts a catalogue tile's food on the list with the typed amount, and empties the field", () => {
    show();
    type(name(), "2 onions");
    press("Add onion to your pantry");

    expect(name()).toHaveValue("");
    expect(screen.getByRole("button", { name: "Edit onion, 2×" })).toBeInTheDocument();
  });

  it("ends the tiles with a food nothing matches, as typed, which its + puts on the list", () => {
    show();
    type(name(), "2 zorbleberry");

    expect(screen.getByText("Add as typed")).toBeInTheDocument();
    press("Add zorbleberry to your pantry");
    expect(name()).toHaveValue("");
    expect(screen.getByRole("button", { name: "Edit zorbleberry, 2×" })).toBeInTheDocument();
    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledWith(
      "zorbleberry",
      "zorbleberry",
      { amount: 2, unit: null, expiryDate: null },
      expect.anything()
    );
  });

  it("opens a typed food's step from its tile, and offers none for a list", () => {
    show();
    type(name(), "zorbleberry, quux");
    expect(screen.queryByText("Add as typed")).not.toBeInTheDocument();

    type(name(), "3 zorbleberry");
    press("Add zorbleberry with an amount or date");
    expect(screen.getByRole("dialog", { name: "zorbleberry" })).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveValue("3");
  });

  it("refuses an amount the pantry can't hold", () => {
    show();
    type(name(), "onion");
    type(screen.getByLabelText("Amount"), "lots");

    expect(add()).toBeDisabled();
    fireEvent.keyDown(name(), { key: "Enter" });
    expect(addPantryIngredient).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers a kept food of the typed name like any other", () => {
    show();
    type(name(), "eggs");

    expect(screen.queryByText("Already in your pantry")).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
    press("Add eggs with an amount or date");
    type(screen.getByLabelText("Amount"), "6");
    press("Done");

    expect(screen.getByRole("button", { name: "Edit eggs, 6×" })).toBeInTheDocument();
    expect(add()).toBeEnabled();
  });

  it("closes a food's step on a household switch, and its food goes", () => {
    household = "a";
    const { rerender } = show();

    press("open garlic");
    expect(screen.getByRole("dialog", { name: "garlic" })).toBeInTheDocument();
    household = "b";
    rerender(<AddToPantryPanel open items={[pantryEntry()]} onClose={onClose} />);

    expect(screen.queryByRole("dialog", { name: "garlic" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Amount")).not.toBeInTheDocument();
  });

  it("starts each opening fresh, even one made before the last finished closing", () => {
    const onions = { ingredientId: "i-onions", name: "onions" };
    const panel = (open: boolean, start: PantryAddStart | null) => (
      <AddToPantryPanel items={[pantryEntry()]} open={open} start={start} onClose={onClose} />
    );
    const { rerender } = renderInEnglish(panel(true, null));

    press("plus garlic");
    rerender(panel(false, null));
    rerender(panel(true, { food: onions, step: true, household: null }));
    expect(screen.getByRole("dialog", { name: "onions" })).toBeInTheDocument();
    press("Done");

    expect(screen.getAllByRole("button", { name: /^Edit / }).map((row) => row.textContent)).toEqual(
      [expect.stringContaining("onions")]
    );
    expect(name()).toHaveFocus();
  });
});

/** A camera that answers each frame with `frame()`'s codes; `tracks` are the streams' tracks. */
function fakeCamera({ secure = true, cameras = 1 } = {}) {
  const tracks: Array<{ stop: ReturnType<typeof vi.fn> }> = [];
  let frame: string[] = [];
  let answer: (() => void) | null = null;
  let held = false;
  const stream = () => {
    const track = { stop: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };

    tracks.push(track);

    return { getTracks: () => [track], getVideoTracks: () => [track] };
  };

  vi.stubGlobal("isSecureContext", secure);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      enumerateDevices: async () => Array.from({ length: cameras }, () => ({ kind: "videoinput" })),
      getUserMedia: vi.fn(
        () =>
          new Promise((resolve) => {
            if (held) answer = () => resolve(stream());
            else resolve(stream());
          })
      ),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });
  detect.mockImplementation(async () => frame.map((rawValue) => ({ rawValue })));
  loadReader.mockImplementation(async () => ({ detect }));

  return {
    tracks,
    show: (codes: string[]) => (frame = codes),
    /** The next stream waits until `release`. */
    hold: () => (held = true),
    release: () => answer?.(),
  };
}

describe("scanning", () => {
  const MILK = "8718907412308";
  const BUTTER = "5410188031300";
  const milk = { ingredientId: "i-milk", name: "milk", localeNames: {} };
  const butter = { ingredientId: "i-butter", name: "butter", localeNames: {} };
  const scanButton = () => screen.findByRole("button", { name: "Scan a barcode" });
  const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
  const spoken = () => document.querySelector<HTMLElement>("[aria-live]");
  const cantStart = "No camera to scan with. Go back to type the food.";

  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows no scan button outside a secure context or without a camera", async () => {
    fakeCamera({ secure: false });
    const { unmount } = show();

    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Scan a barcode" })).not.toBeInTheDocument();
    unmount();

    fakeCamera({ cameras: 0 });
    show();
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Scan a barcode" })).not.toBeInTheDocument();
  });

  it("greys the scan button offline, and says why under the field", async () => {
    fakeCamera();
    offline = true;
    show();

    expect(await scanButton()).toBeDisabled();
    expect(screen.getByText("Scanning needs a connection")).toBeInTheDocument();
  });

  it("with Add multiple on, counts a code in view once, lists each scan, and Save adds them", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValueOnce({ food: milk, amount: 1, unit: "l" });
    readBarcode.mockResolvedValueOnce({ food: null, amount: null, unit: null });
    show();
    fireEvent.click(await scanButton());
    fireEvent.click(screen.getByRole("switch", { name: "Add multiple" }));
    expect(screen.getByRole("dialog", { name: "Scan barcodes" })).toBeInTheDocument();
    expect(screen.getByText("Product data from")).toBeInTheDocument();

    camera.show([MILK, BUTTER]);
    expect(await screen.findByRole("button", { name: /^Edit milk/ })).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Choose the food for 5 410188 031300" })
    ).toBeInTheDocument();
    // Many frames of the same packs later, still one of each.
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(readBarcode).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("pantry-scanned-packs")).toHaveTextContent("2 packs");

    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(addPantryIngredient).toHaveBeenCalledWith(
      milk,
      "milk",
      { amount: 1, unit: "l", expiryDate: null },
      expect.objectContaining({ barcode: { code: MILK } })
    );

    press("Back");
    expect(camera.tracks.every((track) => track.stop.mock.calls.length > 0)).toBe(true);
  });

  it("with Add multiple on, Save adds every ready row and closes", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValueOnce({ food: milk, amount: 1, unit: "l" });
    show();
    fireEvent.click(await scanButton());
    fireEvent.click(screen.getByRole("switch", { name: "Add multiple" }));
    camera.show([MILK]);
    await screen.findByRole("button", { name: /^Edit milk/ });
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("with Add multiple off, a scan stops the camera and opens its step, which Done puts on the list", async () => {
    const camera = fakeCamera();
    let answer: (found: unknown) => void = () => {};

    readBarcode.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    // One frame the reader fails on is no failure.
    detect.mockRejectedValueOnce(new Error("frame"));
    show();
    fireEvent.click(await scanButton());
    camera.show([MILK]);

    expect(await screen.findByRole("dialog", { name: "Looking it up…" })).toHaveTextContent(
      "8 718907 412308"
    );
    expect(camera.tracks[0]!.stop).toHaveBeenCalled();
    await act(async () => answer({ food: milk, amount: 1, unit: "l" }));

    expect(screen.getByRole("dialog", { name: "milk" })).toBeInTheDocument();
    expect(screen.getByText("Scanned · pack of 1×")).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveValue("1");
    press("Done");

    expect(screen.getByRole("button", { name: /^Edit milk/ })).toBeInTheDocument();
    expect(screen.getByTestId("pantry-name")).toBeInTheDocument();
  });

  it("drops a held scan on Back", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValueOnce({ food: milk, amount: 1, unit: "l" });
    show();
    fireEvent.click(await scanButton());
    camera.show([MILK]);
    await screen.findByRole("dialog", { name: "milk" });
    press("Back");

    expect(screen.queryByText("To add")).not.toBeInTheDocument();
  });

  it("asks which food a code is, and teaches it the chosen food on Save", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValueOnce(null);
    show();
    fireEvent.click(await scanButton());
    camera.show([BUTTER]);

    expect(await screen.findByRole("dialog", { name: "Which food is this?" })).toBeInTheDocument();
    expect(
      screen.getByText("Barcode 5 410188 031300. Saving teaches your household this code.")
    ).toBeInTheDocument();
    expect(screen.getByText("Product data from")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
    type(screen.getByTestId("pantry-scan-food"), "butter");
    press("Done");
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledWith(
      "butter",
      "butter",
      expect.anything(),
      expect.objectContaining({ barcode: { code: BUTTER } })
    );
  });

  it("stops a stream that arrives after the scanner closed", async () => {
    const camera = fakeCamera();

    camera.hold();
    show();
    fireEvent.click(await scanButton());
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled());
    press("Back");
    await act(async () => camera.release());

    expect(camera.tracks).toHaveLength(1);
    expect(camera.tracks[0]!.stop).toHaveBeenCalled();
  });

  it("says what to do where the camera is refused", async () => {
    fakeCamera();
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(
      new DOMException("denied", "NotAllowedError")
    );
    show();
    fireEvent.click(await scanButton());

    expect(await screen.findByText("Allow the camera in your browser to scan")).toBeInTheDocument();
  });
  it("chooses a tile as one button, told as pressed", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValueOnce(null);
    show();
    fireEvent.click(await scanButton());
    camera.show([BUTTER]);
    await screen.findByRole("dialog", { name: "Which food is this?" });
    type(screen.getByTestId("pantry-scan-food"), "onion soup");

    expect(screen.queryByRole("button", { name: "Add onion to your pantry" })).toBeNull();
    expect(screen.getByRole("button", { name: "onion" })).toHaveAttribute("aria-pressed", "false");
    press("onion");
    expect(screen.getByRole("button", { name: "onion" })).toHaveAttribute("aria-pressed", "true");
    press("Done");
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledWith(
      { ingredientId: "i-onion", name: "onion", localeNames: {} },
      "onion",
      expect.anything(),
      expect.objectContaining({ barcode: { code: BUTTER } })
    );
  });

  it("changes a held scan's food, and Save teaches the code that food", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValueOnce({ food: butter, amount: 250, unit: "g" });
    show();
    fireEvent.click(await scanButton());
    camera.show([MILK]);
    await screen.findByRole("dialog", { name: "butter" });
    press("Change");

    expect(screen.getByRole("dialog", { name: "Which food is this?" })).toBeInTheDocument();
    expect(
      screen.getByText("Barcode 8 718907 412308. Saving teaches your household this code.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
    type(screen.getByTestId("pantry-scan-food"), "milk");
    expect(screen.getByRole("dialog", { name: "Which food is this?" })).toBeInTheDocument();
    press("Done");
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledWith(
      "milk",
      "milk",
      { amount: 250, unit: "g", expiryDate: null },
      expect.objectContaining({ barcode: { code: MILK } })
    );
  });

  it("changes a scanned row's food from the list, keeping its code", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValueOnce({ food: butter, amount: 250, unit: "g" });
    show();
    fireEvent.click(await scanButton());
    fireEvent.click(screen.getByRole("switch", { name: "Add multiple" }));
    camera.show([MILK]);
    fireEvent.click(await screen.findByRole("button", { name: /^Edit butter/ }));
    press("Change");
    type(screen.getByTestId("pantry-scan-food"), "milk");
    press("Done");

    expect(screen.getByRole("dialog", { name: "Scan barcodes" })).toBeInTheDocument();
    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledWith(
      "milk",
      "milk",
      expect.anything(),
      expect.objectContaining({ barcode: { code: MILK } })
    );
  });

  it("offers Change on a picked row, its food field starting empty", () => {
    show();
    press("plus garlic");
    press(/^Edit garlic/);
    press("Change");

    expect(screen.getByTestId("pantry-scan-food")).toHaveValue("");
  });

  it.each([
    ["its reader can't load", () => loadReader.mockRejectedValueOnce(new Error("wasm"))],
    [
      "its video won't play",
      () => vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error("play")),
    ],
    ["its reader keeps failing", () => detect.mockRejectedValue(new Error("frame"))],
  ])("stops the camera and says it can't start where %s", async (_, fail) => {
    const camera = fakeCamera();

    fail();
    show();
    fireEvent.click(await scanButton());

    expect(await screen.findByText(cantStart, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(camera.tracks[0]!.stop).toHaveBeenCalled();
  });

  it("stops a stream that arrives after its reader failed to load", async () => {
    const camera = fakeCamera();
    const unhandled = vi.fn();

    process.on("unhandledRejection", unhandled);
    onTestFinished(() => void process.off("unhandledRejection", unhandled));

    camera.hold();
    loadReader.mockRejectedValueOnce(new Error("wasm"));
    show();
    fireEvent.click(await scanButton());
    await wait(50);
    await act(async () => camera.release());

    expect(await screen.findByText(cantStart)).toBeInTheDocument();
    expect(camera.tracks[0]!.stop).toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("counts a pack still in view once across Back and reopening", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValue({ food: milk, amount: 1, unit: "l" });
    show();
    fireEvent.click(await scanButton());
    fireEvent.click(screen.getByRole("switch", { name: "Add multiple" }));
    camera.show([MILK]);
    await screen.findByRole("button", { name: /^Edit milk/ });
    press("Back");
    fireEvent.click(await scanButton());
    await wait(400);

    expect(readBarcode).toHaveBeenCalledOnce();
    expect(screen.getByTestId("pantry-scanned-packs")).toHaveTextContent("1 pack");
  });

  it("stops the camera as the panel starts closing", async () => {
    const camera = fakeCamera();
    const panel = (open: boolean) => (
      <AddToPantryPanel items={[pantryEntry()]} open={open} onClose={onClose} />
    );
    const { rerender } = renderInEnglish(panel(true));

    fireEvent.click(await scanButton());
    await waitFor(() => expect(camera.tracks).toHaveLength(1));
    rerender(panel(false));
    camera.show([MILK]);
    await wait(400);

    expect(camera.tracks[0]!.stop).toHaveBeenCalled();
    expect(readBarcode).not.toHaveBeenCalled();
  });

  it("says each scan's result once: a second pack, and a held scan", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValue({ food: milk, amount: 1, unit: "l" });
    show();
    fireEvent.click(await scanButton());
    fireEvent.click(screen.getByRole("switch", { name: "Add multiple" }));
    camera.show([MILK]);
    await screen.findByRole("button", { name: /^Edit milk/ });
    await waitFor(() => expect(within(spoken()!).getAllByText("milk")).toHaveLength(1));
    camera.show([]);
    await wait(1200);
    camera.show([MILK]);
    await waitFor(() => expect(within(spoken()!).getAllByText("milk")).toHaveLength(2));

    fireEvent.click(screen.getByRole("switch", { name: "Add multiple" }));
    camera.show([]);
    await wait(1200);
    readBarcode.mockResolvedValueOnce(null);
    camera.show([BUTTER]);
    await screen.findByRole("dialog", { name: "Which food is this?" });
    await waitFor(() => expect(within(spoken()!).getByText("Which food is this?")).toBeTruthy());
    expect(within(spoken()!).getAllByText("milk")).toHaveLength(2);
  });
});
