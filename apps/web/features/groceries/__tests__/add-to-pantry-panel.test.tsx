/** Add to pantry: the text, the tiles and the entry step all lead to the "to add" list, which only
 * Add saves. */
import type { openMicrophone } from "@/features/groceries/lib/microphone";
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
  useHousehold: () => ({ household: household && { id: household } }),
}));
vi.mock("../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-15",
}));
const readBarcode = vi.fn();

const hear = vi.fn();
const readPhrase = vi.fn();
const readPhoto = vi.fn();
let canReadPhrases = true;
let canReadPhotos = false;
/** The object URLs made and not revoked, which jsdom has none of itself. */
const previews = new Map<string, Blob>();

vi.mock("../../../../../packages/shared-react/src/trpc", () => ({
  useTRPCClient: () => ({
    pantry: { readBarcode: { query: readBarcode }, readPhoto: { mutate: readPhoto } },
    speech: { hear: { mutate: hear }, readPhrase: { mutate: readPhrase } },
  }),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useHousehold: () => ({ household: { id: household } }),
  usePermissions: (select: (permissions: object) => unknown) =>
    select({ canTranscribe: true, canReadPhrases, canReadPhotos }),
}));
/** The microphone last opened: the test talks through it, and sees whether it is off. */
const microphone = vi.hoisted(() => ({
  events: null as Parameters<typeof openMicrophone>[0] | null,
  /** Said, and not cut into a clip yet. */
  saying: false,
}));

vi.mock("@/features/groceries/lib/microphone", () => ({
  openMicrophone: (events: Parameters<typeof openMicrophone>[0]) => {
    microphone.events = events;

    return {
      stop: () => {
        if (microphone.saying) events.clip(Promise.resolve(new Blob(["last"])));
        events.ended("stopped");
        Object.assign(microphone, { events: null, saying: false });
      },
    };
  },
}));
vi.mock("@/features/groceries/lib/grocery-photo", () => ({
  framePhoto: async () => new Blob(["frame"]),
  pickedPhoto: async (file: File) => file,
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
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-hear-clip")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/spoken-phrases")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-talk")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-just-read")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/talk-view")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-spoken-choice")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-grocery-photos")),
}));
vi.mock("../../../../../packages/shared-react/src/groceries/use-pantry-suggestions", () => ({
  usePantrySuggestions: () => ({ suggestions: [] }),
}));
vi.mock("@norish/shared-react/config", () => ({
  useUnitsQuery: () => ({ units: {} }),
  useRecurrenceConfigQuery: () => ({}),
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
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = (file: Blob) => {
    const url = `blob:${crypto.randomUUID()}`;

    previews.set(url, file);

    return url;
  };
  URL.revokeObjectURL = (url: string) => void previews.delete(url);
  offline = false;
  household = null;
  canReadPhrases = true;
  canReadPhotos = false;
  Object.assign(microphone, { events: null, saying: false });
  localStorage.clear();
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
function fakeCamera({ secure = true, cameras = 1, microphones = 0 } = {}) {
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
      enumerateDevices: async () => [
        ...Array.from({ length: cameras }, () => ({ kind: "videoinput" })),
        ...Array.from({ length: microphones }, () => ({ kind: "audioinput" })),
      ],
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

const mayNotRead = () =>
  Object.assign(new Error("no"), { data: { refusal: "model_may_not_read_images" } });

describe("photos", () => {
  const box = { left: 0.1, top: 0.2, right: 0.4, bottom: 0.5 };
  const find = (name: string, where: typeof box | null = box, amount: number | null = null) => ({
    name,
    amount,
    unit: null,
    box: where,
  });
  const picked = (name: string) => new File([name], `${name}.jpg`, { type: "image/jpeg" });
  const pick = (file = picked("photo")) =>
    act(async () =>
      fireEvent.change(screen.getByTestId("photo-file"), { target: { files: [file] } })
    );
  const boxOf = (name: string) => screen.getByRole("button", { name });
  const rowOf = (name: string) =>
    document.querySelector<HTMLElement>(`[data-pantry-to-add="${name}"]`)!;
  const isLit = (name: string) => [
    boxOf(name).getAttribute("aria-current") === "true",
    rowOf(name).hasAttribute("data-lit"),
  ];
  const tap = (name: string) =>
    fireEvent.click(within(rowOf(name)).getAllByRole("button")[0]!, { detail: 1 });
  const told = () => screen.getByTestId("photo-told").textContent;

  beforeEach(() => {
    canReadPhotos = true;
    readPhoto.mockReset();
    previews.clear();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("offers the camera beside the field, or picking alone outside a secure context", async () => {
    fakeCamera();
    const { unmount } = show();

    expect(await screen.findByRole("button", { name: "Scan or take a photo" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Scan a barcode" })).toBeNull();
    unmount();

    fakeCamera({ secure: false });
    offline = true;
    show();
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Pick or take a photo" })).toBeDisabled();
    expect(screen.getByText("Photos need a connection")).toBeInTheDocument();
  });

  it("reads barcodes beside the shutter, whose photo stops the camera", async () => {
    const camera = fakeCamera();

    readBarcode.mockResolvedValueOnce({ food: garlic, amount: null, unit: null });
    readPhoto.mockResolvedValueOnce([find("tomatoes")]);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Scan or take a photo" }));
    fireEvent.click(screen.getByRole("switch", { name: "Add multiple" }));
    camera.show(["8718907412308"]);
    await screen.findByRole("button", { name: /^Edit garlic/ });
    await waitFor(() => expect(screen.getByRole("button", { name: "Take a photo" })).toBeEnabled());
    press("Take a photo");

    expect(await screen.findByRole("button", { name: /^Edit tomatoes/ })).toBeInTheDocument();
    expect(camera.tracks.every((track) => track.stop.mock.calls.length > 0)).toBe(true);
    press("Take another");
    await waitFor(() => expect(screen.getByRole("button", { name: "Take a photo" })).toBeEnabled());
    // The photo stays at hand.
    press("Show photo");
    expect(boxOf("tomatoes")).toBeInTheDocument();
  });

  it("lights a find and its row from either, and a second tap opens the row", async () => {
    readPhoto.mockResolvedValueOnce([find("tomatoes", box, 3), find("milk"), find("bread", null)]);
    show();
    await pick();

    expect(told()).toBe("3 groceries found");
    expect(rowOf("tomatoes")).toHaveTextContent("3×");
    expect(screen.queryByRole("button", { name: "bread" })).toBeNull();
    fireEvent.click(boxOf("milk"));
    expect(isLit("milk")).toEqual([true, true]);
    expect(rowOf("milk").scrollIntoView).toHaveBeenCalled();

    tap("tomatoes");
    expect(isLit("tomatoes")).toEqual([true, true]);
    expect(isLit("milk")).toEqual([false, false]);
    tap("tomatoes");
    expect(screen.getByRole("dialog", { name: "tomatoes" })).toBeInTheDocument();
    press("Back");
    expect(isLit("tomatoes")).toEqual([true, true]);

    // Nothing to light: a row without a box opens at once.
    tap("bread");
    expect(screen.getByRole("dialog", { name: "bread" })).toBeInTheDocument();
  });

  it("removes a row's find with it, and names a box as its row", async () => {
    readPhoto.mockResolvedValueOnce([find("tomatoes"), find("milk")]);
    show();
    await pick();
    press("Don't add milk");
    expect(screen.queryByRole("button", { name: "milk" })).toBeNull();

    press(/^Edit tomatoes/);
    press("Change");
    type(screen.getByTestId("pantry-scan-food"), "peppers");
    press("Done");
    expect(boxOf("peppers")).toBeInTheDocument();
  });

  it("adds a second photo's rows to the first's, and a tapped row shows its own photo", async () => {
    readPhoto
      .mockResolvedValueOnce([find("tomatoes")])
      .mockResolvedValueOnce([find("tomatoes"), find("milk")]);
    show();
    await pick();
    await pick(picked("second"));

    expect(screen.getAllByRole("button", { name: /^Edit tomatoes/ })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Photo 2" })).toHaveAttribute("aria-pressed", "true");
    tap("tomatoes");
    expect(screen.getByRole("button", { name: "Photo 1" })).toHaveAttribute("aria-pressed", "true");
    expect(isLit("tomatoes")).toEqual([true, true]);
  });

  it("shows each photo from memory, and lets go of it with the panel", async () => {
    const [first, second] = [picked("first"), picked("second")];
    const shown = (name: string) =>
      previews.get(screen.getByRole("img", { name }).getAttribute("src")!);

    readPhoto.mockResolvedValue([find("tomatoes")]);
    const { unmount } = show();

    await pick(first);
    await pick(second);
    expect(shown("Photo 2")).toBe(second);
    press("Photo 1");
    expect(shown("Photo 1")).toBe(first);
    unmount();
    expect(previews.size).toBe(0);
  });

  it.each([
    ["No groceries found in this photo", () => readPhoto.mockResolvedValueOnce([]), "Pick a photo"],
    [
      "This photo could not be read",
      () => readPhoto.mockRejectedValueOnce(new Error("no")),
      "Try again",
    ],
    [
      "Your server's AI model may not read photos",
      () => readPhoto.mockRejectedValueOnce(mayNotRead()),
      "Pick a photo",
    ],
  ])("says %s", async (words, arrange, action) => {
    arrange();
    show();
    await pick();

    expect(within(screen.getByTestId("grocery-photo")).getByText(words)).toBeInTheDocument();
    expect(told()).toBe(words);
    expect(screen.queryByRole("button", { name: "Try again" }) !== null).toBe(
      action === "Try again"
    );
    expect(screen.getByRole("button", { name: action })).toBeInTheDocument();
    // Seen away from the photo, the list says so too.
    press("Back");
    expect(screen.getByTestId("unread-photo")).toHaveTextContent(words);
  });

  it("reads on after Back, says so on the list, and keeps the panel open for a Save", async () => {
    let answer: (found: unknown) => void = () => {};

    readPhoto.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    show();
    await pick();
    expect(told()).toBe("Reading the photo…");
    press("Back");
    expect(screen.getByTestId("unread-photo")).toHaveTextContent("Reading the photo…");
    press("plus garlic");
    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => answer([find("milk")]));
    expect(screen.queryByTestId("unread-photo")).toBeNull();
    expect(rowOf("milk")).toBeInTheDocument();
    fireEvent.click(add());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([
    ["stays open for a photo not read", () => readPhoto.mockRejectedValueOnce(new Error("no")), 0],
    ["stays open for a photo refused", () => readPhoto.mockRejectedValueOnce(mayNotRead()), 0],
    ["closes past a photo without groceries", () => readPhoto.mockResolvedValueOnce([]), 1],
  ])("%s after a Save", async (_, arrange, closed) => {
    arrange();
    show();
    await pick();
    press("Back");
    press("plus garlic");
    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledTimes(closed);
  });

  const panel = () => <AddToPantryPanel open items={[pantryEntry()]} onClose={onClose} />;

  it.each([
    ["failed offline", () => new Error("no"), true, false],
    ["refused online", mayNotRead, false, false],
    ["failed offline, with a camera", () => new Error("no"), true, true],
    ["refused online, with a camera", mayNotRead, false, true],
  ])(
    "lets go of a photo %s, which then keeps nothing open",
    async (_, error, isOffline, camera) => {
      if (camera) fakeCamera();
      readPhoto.mockRejectedValueOnce(error());
      const view = show();

      if (camera) await screen.findByRole("button", { name: "Scan or take a photo" });
      await pick();
      offline = isOffline;
      view.rerender(panel());
      press("Cancel");
      expect(screen.queryByTestId("grocery-photo")).toBeNull();
      if (camera) press("Back");
      expect(screen.queryByTestId("unread-photo")).toBeNull();
      press("plus garlic");
      fireEvent.click(add());
      expect(onClose).toHaveBeenCalledOnce();
    }
  );

  it.each([false, true])(
    "opens a read photo offline, whose finds light, but takes no other; a camera: %s",
    async (camera) => {
      if (camera) fakeCamera();
      const button = camera ? "Scan or take a photo" : "Pick or take a photo";
      const reason = camera ? "Scanning and photos need a connection" : "Photos need a connection";

      readPhoto.mockResolvedValueOnce([find("milk")]);
      const view = show();

      await screen.findByRole("button", { name: button });
      await pick();
      press("Back");
      offline = true;
      view.rerender(panel());
      press(button);
      fireEvent.click(boxOf("milk"));
      expect(isLit("milk")).toEqual([true, true]);
      expect(
        screen.getByRole("button", { name: camera ? "Take another" : "Pick a photo" })
      ).toBeDisabled();
      expect(screen.getByText(reason)).toBeInTheDocument();
    }
  );

  it("keeps the last photo at hand as the camera loses the connection", async () => {
    fakeCamera();
    readPhoto.mockResolvedValueOnce([find("milk")]);
    const view = show();

    await screen.findByRole("button", { name: "Scan or take a photo" });
    await pick();
    press("Take another");
    offline = true;
    view.rerender(panel());
    press("Show photo");
    expect(boxOf("milk")).toBeInTheDocument();
  });

  it("goes back to the photos without a camera, and picks another only there", async () => {
    let answer: (found: unknown) => void = () => {};
    const chosen = vi.spyOn(HTMLInputElement.prototype, "click").mockReturnValue();
    const beside = "Pick or take a photo";

    readPhoto.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    show();
    press(beside);
    expect(chosen).toHaveBeenCalledOnce();
    await pick();
    press("Back");
    press(beside);
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    await act(async () => answer([find("milk")]));
    press("Back");
    press(beside);
    expect(boxOf("milk")).toBeInTheDocument();
    expect(chosen).toHaveBeenCalledOnce();

    press("Pick a photo");
    expect(chosen).toHaveBeenCalledTimes(2);
    readPhoto.mockReturnValueOnce(new Promise(() => {}));
    await pick(picked("second"));
    // The second is let go of, and the first is still there.
    press("Cancel");
    press(beside);
    expect(boxOf("milk")).toBeInTheDocument();
    expect(chosen).toHaveBeenCalledTimes(2);
  });
});

describe("speaking", () => {
  /** An answer the test gives when it wants to. */
  const later = (mock: ReturnType<typeof vi.fn>) => {
    let answer: (value: unknown) => void = () => {};

    mock.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

    return (value: unknown) => act(async () => answer(value));
  };
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  const phrase = async () => {
    act(() => microphone.events!.clip(Promise.resolve(new Blob(["clip"]))));
    await settle();
  };
  /** The words on screen, those that became a food in brackets. */
  const words = () =>
    [...(screen.queryByTestId("heard-words")?.querySelectorAll("span > span:not(:has(*))") ?? [])]
      .filter((word) => word.textContent?.trim())
      .map((word) =>
        word.classList.contains("text-accent-text")
          ? `[${word.textContent!.trim()}]`
          : word.textContent!.trim()
      )
      .join(" ");
  const rows = () =>
    screen
      .queryAllByRole("button", { name: /^Edit / })
      .map((row) => row.getAttribute("aria-label"));
  const panel = (open = true) => (
    <AddToPantryPanel items={[pantryEntry()]} open={open} onClose={onClose} />
  );
  const speak = async () => {
    const view = renderInEnglish(panel());

    fireEvent.click(await screen.findByRole("button", { name: "Speak" }));
    act(() => microphone.events!.started());

    return view;
  };

  beforeEach(() => {
    // The language menu scrolls to its chosen item, which jsdom can't.
    Element.prototype.scrollTo = () => {};
    fakeCamera({ cameras: 0, microphones: 1 });
    hear.mockResolvedValue("");
    readPhrase.mockResolvedValue([]);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("greys the mic offline, and says why under the field", async () => {
    offline = true;
    renderInEnglish(panel());

    expect(await screen.findByRole("button", { name: "Speak" })).toBeDisabled();
    expect(screen.getByText("Speaking needs a connection")).toBeInTheDocument();
  });

  it("shows no mic outside a secure context or without a microphone", async () => {
    fakeCamera({ secure: false, microphones: 1 });
    const { unmount } = renderInEnglish(panel());

    await settle();
    expect(screen.queryByRole("button", { name: "Speak" })).not.toBeInTheDocument();
    unmount();
    fakeCamera();
    renderInEnglish(panel());
    await screen.findByRole("button", { name: "Scan a barcode" });
    expect(screen.queryByRole("button", { name: "Speak" })).not.toBeInTheDocument();
  });

  it("shows a phrase transcribed, then read, then its foods green and as rows", async () => {
    const heard = later(hear);
    const read = later(readPhrase);

    await speak();
    await phrase();
    expect(screen.getByTestId("phrase-transcribing")).toBeInTheDocument();
    await heard("Uh, I have milk and two onions");
    expect(screen.getByTestId("phrase-reading")).toBeInTheDocument();
    expect(words()).toBe("I have milk and two onions");
    expect(rows()).toEqual([]);
    await read(["milk", "onions"]);
    expect(words()).toBe("I have [milk] and [two] [onions]");
    expect(rows()).toEqual(["Edit milk", "Edit onions, 2×"]);
  });

  it("hears phrases one at a time, in the order said", async () => {
    const first = later(hear);

    hear.mockResolvedValueOnce("bread");
    readPhrase.mockResolvedValueOnce(["milk"]).mockResolvedValueOnce(["bread"]);
    await speak();
    await phrase();
    await phrase();
    expect(hear).toHaveBeenCalledOnce();
    await first("milk");
    await settle();
    expect(words()).toBe("[milk] [bread]");
    expect(rows()).toEqual(["Edit milk", "Edit bread"]);
  });

  it("offers a clip that was not heard again, in its place, and says it was not heard", async () => {
    hear.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce("bread");
    readPhrase.mockResolvedValueOnce(["bread"]).mockResolvedValueOnce(["milk"]);
    await speak();
    await phrase();
    await phrase();
    expect(screen.getByText("This part was not heard")).toBeInTheDocument();
    press("Stop listening");
    await settle();
    expect(screen.getByTestId("talk-told")).toHaveTextContent(
      "1 food heard. This part was not heard"
    );
    hear.mockResolvedValueOnce("milk");
    press("Try again");
    await settle();
    expect(words()).toBe("[milk] [bread]");
    expect(screen.queryByTestId("unread-part")).not.toBeInTheDocument();
  });

  it("keeps the words of a failed reading, and reads them again", async () => {
    hear.mockResolvedValueOnce("milk and eggs");
    readPhrase.mockRejectedValueOnce(new Error("no")).mockResolvedValueOnce(["milk", "eggs"]);
    await speak();
    await phrase();
    expect(screen.getByTestId("unread-part")).toHaveTextContent("milk and eggs");
    press("Try again");
    await settle();
    expect(hear).toHaveBeenCalledOnce();
    expect(rows()).toEqual(["Edit milk", "Edit eggs"]);
  });

  it("reads a failed part's words plainly where it is tried again offline", async () => {
    hear.mockResolvedValueOnce("milk and eggs");
    readPhrase.mockRejectedValueOnce(new Error("no"));
    const view = await speak();

    await phrase();
    offline = true;
    view.rerender(panel());
    press("Try again");
    await settle();
    expect(readPhrase).toHaveBeenCalledOnce();
    expect(rows()).toEqual(["Edit milk", "Edit eggs"]);
  });

  it.each([
    ["read", () => hear.mockResolvedValueOnce("some rice"), () => new Error("no")],
    ["heard", () => hear.mockRejectedValueOnce(new Error("down")), null],
  ])("stays on a part that could not be %s at Save, with its Try again", async (_, say, fail) => {
    hear.mockResolvedValueOnce("milk");
    readPhrase.mockResolvedValueOnce(["milk"]);
    await speak();
    await phrase();
    say();
    if (fail) readPhrase.mockRejectedValueOnce(fail());
    await phrase();
    fireEvent.click(add());
    await settle();
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    // The part alone: its talk's other foods are saved, not unheard.
    expect(screen.getByTestId("talk-told")).toHaveTextContent(
      fail ? /^This part could not be read$/ : /^This part was not heard$/
    );
    // Only a part not heard is heard again.
    if (!fail) hear.mockResolvedValueOnce("some rice");
    readPhrase.mockResolvedValueOnce(["rice"]);
    press("Try again");
    await settle();
    expect(rows()).toEqual(["Edit rice"]);
    fireEvent.click(add());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("reads word for word where no AI reads phrases, and says so", async () => {
    canReadPhrases = false;
    hear.mockResolvedValueOnce("milk bread and six eggs");
    await speak();
    await phrase();
    expect(readPhrase).not.toHaveBeenCalled();
    expect(rows()).toEqual(["Edit milk bread", "Edit eggs, 6×"]);
    expect(screen.getByText(/Foods are read word for word/)).toBeInTheDocument();
  });

  it("says no foods were heard, only once the talk is over", async () => {
    await speak();
    await phrase();
    expect(screen.queryByText(/No foods heard/)).not.toBeInTheDocument();
    press("Stop listening");
    await settle();
    expect(screen.getByTestId("listening-note")).toHaveTextContent("No foods heard");
    expect(screen.getByText("Tap to talk again")).toBeInTheDocument();
  });

  it.each<[string, (view: Awaited<ReturnType<typeof speak>>) => void]>([
    ["Back", () => press("Back")],
    ["a row's step", () => press("Edit milk")],
    ["Save", () => fireEvent.click(add())],
    ["closing the panel, as Escape and its cross do", (view) => view.rerender(panel(false))],
    ["leaving the page", (view) => view.unmount()],
    ["another language", () => press(/^Language/)],
  ])("turns the microphone off on %s", async (how, leave) => {
    hear.mockResolvedValueOnce("milk");
    readPhrase.mockResolvedValueOnce(["milk"]);
    const view = await speak();

    await phrase();
    expect(microphone.events).not.toBeNull();
    leave(view);
    if (how === "another language")
      fireEvent.click(await screen.findByRole("menuitemradio", { name: "Nederlands" }));
    expect(microphone.events).toBeNull();
  });

  it("turns the microphone off as the page goes out of sight or offline", async () => {
    const view = await speak();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);

    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(microphone.events).toBeNull();
    hidden.mockRestore();

    press("Speak");
    act(() => microphone.events!.started());
    offline = true;
    view.rerender(panel());
    expect(microphone.events).toBeNull();
    expect(screen.getByRole("button", { name: "Speak" })).toBeDisabled();
    expect(screen.getByText("Speaking needs a connection")).toBeInTheDocument();
  });

  it("lands what was being said on Back, and comes back from a row's step not listening", async () => {
    hear.mockResolvedValueOnce("milk").mockResolvedValueOnce("bread");
    readPhrase.mockResolvedValueOnce(["milk"]).mockResolvedValueOnce(["bread"]);
    await speak();
    await phrase();
    microphone.saying = true;
    press("Edit milk");
    await settle();
    press("Back");
    expect(screen.getByRole("button", { name: "Speak" })).toHaveFocus();
    expect(rows()).toEqual(["Edit milk", "Edit bread"]);
    press("Back");
    expect(name()).toHaveFocus();
    expect(rows()).toEqual(["Edit milk", "Edit bread"]);
  });

  it("shows what is still out on the list after Back, as it is heard and read", async () => {
    const heard = later(hear);
    const read = later(readPhrase);

    await speak();
    await phrase();
    expect(screen.queryByTestId("part-out")).not.toBeInTheDocument();
    press("Back");
    expect(
      within(screen.getByTestId("part-out")).getByLabelText("Processing…")
    ).toBeInTheDocument();
    await heard("some milk");
    expect(screen.getByTestId("part-out")).toHaveTextContent("some milk");
    await read(["milk"]);
    expect(screen.queryByTestId("part-out")).not.toBeInTheDocument();
    expect(rows()).toEqual(["Edit milk"]);
  });

  it("keeps an unheard clip and its Try again after Back and a row's step, off while offline", async () => {
    hear.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce("bread");
    readPhrase.mockResolvedValueOnce(["bread"]).mockResolvedValueOnce(["milk"]);
    await speak();
    await phrase();
    await phrase();
    press("Edit bread");
    press("Back");
    press("Back");
    expect(screen.getByTestId("unread-part")).toHaveTextContent("This part was not heard");
    offline = true;
    press("Edit bread");
    press("Back");
    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
    expect(screen.getByText("Speaking needs a connection")).toBeInTheDocument();
    offline = false;
    press("Edit bread");
    press("Back");
    hear.mockResolvedValueOnce("milk");
    press("Try again");
    await settle();
    expect(rows()).toEqual(["Edit milk", "Edit bread"]);
  });

  it("sends nothing said into a panel that closed", async () => {
    const view = await speak();

    microphone.saying = true;
    view.rerender(panel(false));
    await settle();
    expect(hear).not.toHaveBeenCalled();
  });

  it("keeps the panel open for what is still being read at Save, for another Save", async () => {
    hear.mockResolvedValueOnce("milk");
    readPhrase.mockResolvedValueOnce(["milk"]).mockResolvedValueOnce(["bread"]);
    await speak();
    await phrase();
    const last = later(hear);

    microphone.saying = true;
    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    await last("bread");
    await settle();
    expect(rows()).toEqual(["Edit bread"]);
    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes quietly after Save where the rest brings nothing", async () => {
    hear.mockResolvedValueOnce("milk");
    readPhrase.mockResolvedValueOnce(["milk"]);
    await speak();
    await phrase();
    microphone.saying = true;
    fireEvent.click(add());
    await settle();
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.getByTestId("talk-told")).toBeEmptyDOMElement();
  });

  it("stays open after an empty rest while a photo is being read, whose rows then come", async () => {
    canReadPhotos = true;
    const photo = later(readPhoto);

    hear.mockResolvedValueOnce("milk");
    readPhrase.mockResolvedValueOnce(["milk"]);
    renderInEnglish(panel());
    await act(async () =>
      fireEvent.change(screen.getByTestId("photo-file"), {
        target: { files: [new File([""], "p")] },
      })
    );
    press("Back");
    fireEvent.click(await screen.findByRole("button", { name: "Speak" }));
    act(() => microphone.events!.started());
    await phrase();
    const last = later(hear);

    microphone.saying = true;
    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    await last("");
    await settle();
    expect(onClose).not.toHaveBeenCalled();
    await photo([{ name: "bread", amount: null, unit: null, box: null }]);
    expect(rows()).toEqual(["Edit bread"]);
    fireEvent.click(add());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([
    ["failed", "photo", () => new Error("no")],
    ["failed", "phrase", () => new Error("no")],
    ["refused", "photo", mayNotRead],
    ["refused", "phrase", mayNotRead],
  ])("stays open for a photo %s after Save, the %s answering first", async (_, first, error) => {
    canReadPhotos = true;
    let fail: (reason: Error) => void = () => {};

    readPhoto.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    hear.mockResolvedValueOnce("milk");
    readPhrase.mockResolvedValueOnce(["milk"]);
    renderInEnglish(panel());
    await act(async () =>
      fireEvent.change(screen.getByTestId("photo-file"), {
        target: { files: [new File([""], "p")] },
      })
    );
    press("Back");
    fireEvent.click(await screen.findByRole("button", { name: "Speak" }));
    act(() => microphone.events!.started());
    await phrase();
    const last = later(hear);

    microphone.saying = true;
    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    if (first === "phrase") await last("");
    await act(async () => fail(error()));
    if (first === "photo") await last("");
    await settle();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("unread-photo")).toHaveTextContent(/could not be read|may not read/);
  });

  it("closes nothing after an empty rest once the member is elsewhere in the panel", async () => {
    fakeCamera({ microphones: 1 });
    hear.mockResolvedValueOnce("milk");
    readPhrase.mockResolvedValueOnce(["milk"]);
    await speak();
    await phrase();
    const last = later(hear);

    microphone.saying = true;
    press("Back");
    fireEvent.click(add());
    expect(addPantryIngredient).toHaveBeenCalledOnce();
    press("Scan a barcode");
    await last("");
    await settle();
    expect(screen.getByTestId("pantry-viewfinder")).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("empties the talk with the list on a household switch", async () => {
    household = "a";
    const view = await speak();
    const heard = later(hear);

    await phrase();
    household = "b";
    view.rerender(panel());
    expect(microphone.events).toBeNull();
    await heard("milk");
    expect(words()).toBe("");
    expect(readPhrase).not.toHaveBeenCalled();
  });

  it("speaks the language chosen, and keeps it for the next time", async () => {
    const view = await speak();

    expect(screen.getByTestId("spoken-language")).toHaveTextContent("EN");
    press("Language: English");
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Nederlands" }));
    expect(screen.getByTestId("spoken-language")).toHaveTextContent("NL");
    press("Speak");
    act(() => microphone.events!.started());
    await phrase();
    expect((hear.mock.calls[0]![0] as FormData).get("locale")).toBe("nl");
    view.unmount();
    await speak();
    expect(screen.getByTestId("spoken-language")).toHaveTextContent("NL");
  });

  it.each([
    ["refused", "Allow the microphone in your browser to speak"],
    ["unavailable", "The microphone can't be used. Go back to type instead."],
  ] as const)(
    "says what to do where the microphone is %s, and can ask again",
    async (why, line) => {
      await speak();
      act(() => microphone.events!.ended(why));
      expect(screen.getByText(line)).toBeInTheDocument();
      press("Speak");
      expect(microphone.events).not.toBeNull();
      expect(screen.queryByText(line)).not.toBeInTheDocument();
    }
  );
});
