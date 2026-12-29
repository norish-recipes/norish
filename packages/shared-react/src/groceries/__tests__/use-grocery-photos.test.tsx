/** Photos read into the "to add" list: which find is which row, and what is let go of. */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { householdQueryKey } from "../../offline/household";
import { findNamePlace, findOfRow, photoTold, useGroceryPhotos } from "../use-grocery-photos";
import { usePantryToAdd } from "../use-pantry-to-add";

const read = vi.hoisted(() => vi.fn());

vi.mock("../../trpc", async () => {
  const { householdQueryKey: key } = await import("../../offline/household");

  return {
    useTRPCClient: () => ({ pantry: { readPhoto: { mutate: read } } }),
    useTRPC: () => ({
      households: { get: { queryOptions: () => ({ queryKey: key(), enabled: false }) } },
    }),
  };
});
vi.mock("../use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient: vi.fn() }),
}));

const BOX = { left: 0.1, top: 0.1, right: 0.3, bottom: 0.3 };
const found = (name: string, box: typeof BOX | null = BOX) => ({
  name,
  amount: null,
  unit: null,
  box,
});
const inHousehold = (client: QueryClient, id: string) =>
  client.setQueryData(householdQueryKey(), { household: { id, users: [] } });

function screen({ read = true } = {}) {
  const client = new QueryClient();

  if (read) inHousehold(client, "a");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    () => {
      const list = usePantryToAdd("nl", BASE_SPELLING_RULES);

      return { list, photos: useGroceryPhotos<Blob>(list, "nl") };
    },
    { wrapper }
  );

  return { client, ...hook };
}

/** An answer that lands when the test says. */
function held() {
  let answer: (value: unknown) => void = () => {};

  read.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

  return (value: unknown) => act(async () => answer(value));
}

const PHOTO = new Blob(["photo"]);

beforeEach(() => read.mockReset());

describe("useGroceryPhotos", () => {
  it("sends the photo with the app's language, and gives each find a row of its own", async () => {
    read.mockResolvedValueOnce([found("melk"), found("x".repeat(101)), found("brood", null)]);
    const { result } = screen();

    act(() => void result.current.list.add("melk"));
    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    const form = read.mock.calls[0]![0] as FormData;

    expect(form.get("photo")).toBeInstanceOf(Blob);
    expect(form.get("locale")).toBe("nl");
    const [, melk, brood] = result.current.list.rows;

    expect(result.current.list.rows).toHaveLength(3);
    expect(result.current.photos.shown).toMatchObject({
      state: "read",
      finds: [
        { row: melk!.key, box: BOX },
        { row: brood!.key, box: null },
      ],
    });

    act(() => result.current.list.remove(melk!.key));
    expect(result.current.photos.shown?.finds).toEqual([{ row: brood!.key, box: null }]);
  });

  it("lights a row on the photo it was found in, and no row without a box", async () => {
    read.mockResolvedValueOnce([found("melk")]);
    read.mockResolvedValueOnce([found("brood"), found("rijst", null)]);
    const { result } = screen();

    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    const [melk, , rijst] = result.current.list.rows;
    const [first, second] = result.current.photos.photos;

    expect(result.current.photos.shown?.id).toBe(second!.id);
    act(() => result.current.photos.light(rijst!.key));
    expect(result.current.photos.lit).toBeNull();
    act(() => result.current.photos.light(melk!.key));
    expect(result.current.photos.lit).toBe(melk!.key);
    expect(result.current.photos.shown?.id).toBe(first!.id);
  });

  it("puts nothing on the list once let go of, and aborts the read", async () => {
    const answer = held();
    const { result } = screen();

    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    const { signal } = read.mock.calls[0]![1] as { signal: AbortSignal };

    act(() => result.current.photos.toCamera());
    expect(signal.aborted).toBe(true);
    await answer([found("melk")]);
    expect(result.current.list.rows).toEqual([]);
    expect(result.current.photos.photos).toEqual([]);
  });

  it("reads no other photo while one is out, and nothing of that one is lost", async () => {
    const answer = held();
    const { client, result } = screen();

    // One more in the same moment, before a render, and one after it.
    await act(async () => {
      result.current.photos.read(Promise.resolve(PHOTO));
      result.current.photos.read(Promise.reject(new Error("HEIC")));
    });
    const [first] = result.current.photos.photos;

    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    expect(first).toMatchObject({ state: "reading", file: PHOTO });
    expect(result.current.photos.photos).toEqual([first]);
    await answer([found("melk")]);
    expect(result.current.photos.shown?.state).toBe("read");
    expect(result.current.list.rows).toHaveLength(1);

    // Done, let go of, or another household's: the next is read.
    held();
    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    act(() => result.current.photos.toCamera());
    held();
    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    act(() => void inHousehold(client, "b"));
    read.mockResolvedValueOnce([found("brood")]);
    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    expect(result.current.photos.photos).toMatchObject([{ state: "read" }]);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it("forgets the photos and drops a late answer on a household switch", async () => {
    const answer = held();
    const { client, result } = screen();

    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    act(() => void inHousehold(client, "b"));
    await waitFor(() => expect(result.current.photos.shown).toBeNull());
    await answer([found("melk")]);

    expect(result.current.list.rows).toEqual([]);
    expect(result.current.photos.shown).toBeNull();
  });

  it.each([
    ["lands", ["a"], ["milk"]],
    ["is dropped after a switch since", ["a", "b"], []],
  ])("reads on through the household's first read: its answer %s", async (_what, ids, rows) => {
    const answer = held();
    const { client, result } = screen({ read: false });

    act(() => void result.current.photos.read(Promise.resolve(PHOTO)));
    for (const id of ids)
      // The query cache tells its readers on a timeout.
      await act(async () => {
        inHousehold(client, id);
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    await answer([found("milk")]);
    expect(result.current.list.rows.map((row) => "food" in row && row.food)).toEqual(rows);
    expect(result.current.photos.photos).toHaveLength(rows.length);
  });

  it("sends nothing of a photo that can't be opened, and reads a failed one again", async () => {
    const { result } = screen();

    await act(async () => result.current.photos.read(Promise.reject(new Error("HEIC"))));
    expect(read).not.toHaveBeenCalled();
    expect(result.current.photos.shown).toMatchObject({ state: "failed", file: null });

    read.mockRejectedValueOnce(new Error("no")).mockResolvedValueOnce([found("melk")]);
    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    // The one that could not be opened made way.
    expect(result.current.photos.photos).toMatchObject([{ state: "failed" }]);
    await act(async () => result.current.photos.tryAgain(result.current.photos.shown!));
    expect(result.current.photos.shown?.state).toBe("read");
    expect(result.current.list.rows).toHaveLength(1);
  });

  it("tells a model that may not read images, and a photo without groceries, apart", async () => {
    const { result } = screen();

    read.mockRejectedValueOnce({ data: { refusal: "model_may_not_read_images" } });
    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    expect(result.current.photos.unread?.state).toBe("refused");

    read.mockResolvedValueOnce([]);
    await act(async () => result.current.photos.read(Promise.resolve(PHOTO)));
    expect(result.current.photos.unread?.state).toBe("empty");
  });
});

describe("what a photo shows", () => {
  const finds = [
    { row: "milk", box: BOX },
    { row: "eggs", box: null },
  ];

  it("says how many things it showed, or why there are none", () => {
    const words = (key: string, values?: { count: number }) => `${key} ${values?.count ?? ""}`;

    expect(photoTold(words, { state: "read", finds })).toBe("photoFound 2");
    expect(photoTold(words, { state: "reading", finds: [] })).toBe("readingPhoto ");
    expect(photoTold(words, { state: "refused", finds: [] })).toBe("photoRefused ");
  });

  it("finds a row's photo only where that has its box", () => {
    const light = vi.fn();
    const photos = { photos: [{ finds: [] }, { finds }], lit: "milk", light };
    const milk = findOfRow(photos, "milk");

    expect(milk).toMatchObject({ photo: { finds }, lit: true });
    milk?.onLight();
    expect(light).toHaveBeenCalledWith("milk");
    expect(findOfRow(photos, "eggs")).toBeUndefined();
  });

  it("puts a name above its box from the side with room, and in a box at the photo's top", () => {
    expect(findNamePlace({ left: 0.1, right: 0.3, top: 0.5, bottom: 0.9 })).toEqual({
      above: true,
      side: "left",
    });
    expect(findNamePlace({ left: 0.6, right: 0.9, top: 0.05, bottom: 0.9 })).toEqual({
      above: false,
      side: "right",
    });
  });
});
