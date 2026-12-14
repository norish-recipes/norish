/**
 * The Pantry as a screen holds it: read off one query, merged by id as items
 * come and go, a repeat changing nothing.
 */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import {
  mergePantryEntry,
  mergePantryRemoved,
  usePantryQuery,
} from "@norish/shared-react/groceries";
import { pantryIngredientFor } from "@norish/shared/lib/pantry";

import { createMockPantryIngredient } from "./test-utils";

const OLIVE = createMockPantryIngredient({
  id: "olive",
  ingredientId: "i-olive",
  name: "Olive Oil",
});
const SALT = createMockPantryIngredient({ id: "salt", ingredientId: "i-salt", name: "Salt" });

/** What the server answers for the Pantry. */
const server = vi.hoisted(() => ({ items: (): PantryIngredientDto[] => [] }));

// The shape the hook reads off the tRPC binding, and nothing more of it.
vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    pantry: {
      entries: {
        queryOptions: () => ({
          queryKey: ["pantry", "entries"],
          queryFn: async () => server.items(),
        }),
        queryKey: () => ["pantry", "entries"],
      },
    },
  }),
}));

function Probe({ name }: { name: string }) {
  const { items } = usePantryQuery();

  return (
    <span data-testid="pantry">
      {pantryIngredientFor("2026-12-13", items, { ingredientName: name })?.name ??
        "not in the pantry"}
    </span>
  );
}

/** Whether the hook says nothing is known, as the add-to-groceries panel asks. */
function StatusProbe() {
  const { isUnavailable, isRead } = usePantryQuery();

  return (
    <span data-testid="pantry-status">
      {isUnavailable ? "unavailable" : isRead ? "known" : "unread"}
    </span>
  );
}

describe("mergePantryEntry / mergePantryRemoved", () => {
  it("adds an item once, however often it is announced", () => {
    const once = mergePantryEntry([], OLIVE);

    expect(once).toEqual([OLIVE]);
    expect(mergePantryEntry(once, OLIVE)).toBe(once);
    expect(mergePantryEntry(once, SALT)).toEqual([OLIVE, SALT]);
  });

  it("lets the announced row replace the tentative one it echoes", () => {
    const tentative = { ...OLIVE, userId: "", ingredientId: "" };
    const merged = mergePantryEntry([tentative], OLIVE);

    expect(merged).toEqual([OLIVE]);
  });

  it("takes an update once, and keeps it when an older one or the add comes after it", () => {
    const newer = { ...OLIVE, amount: 3, version: 3 };
    const older = { ...OLIVE, amount: 2, version: 2 };
    const once = mergePantryEntry([OLIVE, SALT], newer);

    expect(once).toEqual([newer, SALT]);
    expect(mergePantryEntry(once, { ...newer })).toBe(once);
    expect(mergePantryEntry(once, older)).toBe(once);
    expect(mergePantryEntry(once, OLIVE)).toBe(once);
  });

  it("leaves out an entry that is gone, unless a read brought it back", () => {
    const gone = new Set(["olive"]);
    const newer = { ...OLIVE, version: 2 };
    const held = [SALT];

    expect(mergePantryEntry(held, OLIVE, gone)).toBe(held);
    expect(mergePantryEntry([OLIVE], newer, gone)).toEqual([newer]);
  });

  it("removes by id, and removing what is gone changes nothing", () => {
    const held = [OLIVE, SALT];
    const gone = mergePantryRemoved(held, "olive");

    expect(gone).toEqual([SALT]);
    expect(mergePantryRemoved(gone, "olive")).toBe(gone);
  });
});

describe("usePantryQuery", () => {
  let client: QueryClient;

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  afterEach(() => {
    client.clear();
  });

  it("hands the Pantry to whoever asks whether a name is in it", async () => {
    server.items = () => [OLIVE];

    render(
      <QueryClientProvider client={client}>
        <Probe name=" OLIVE oil! " />
        <Probe name="extra virgin olive oil" />
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getAllByTestId("pantry")[0]?.textContent).toBe("Olive Oil"));
    expect(screen.getAllByTestId("pantry")[1]?.textContent).toBe("not in the pantry");
  });

  it("is unread until the query holds an answer, an empty Pantry included", async () => {
    server.items = () => [];

    render(
      <QueryClientProvider client={client}>
        <StatusProbe />
      </QueryClientProvider>
    );

    expect(screen.getByTestId("pantry-status").textContent).toBe("unread");
    await waitFor(() => expect(screen.getByTestId("pantry-status").textContent).toBe("known"));
  });

  it("says nothing is known when the Pantry cannot be read and nothing is cached", async () => {
    server.items = () => {
      throw new Error("pantry down");
    };

    render(
      <QueryClientProvider client={client}>
        <StatusProbe />
      </QueryClientProvider>
    );

    await waitFor(() =>
      expect(screen.getByTestId("pantry-status").textContent).toBe("unavailable")
    );
  });

  it("knows a Pantry it has read, and still knows it when a later read fails", async () => {
    let down = false;

    server.items = () => {
      if (down) throw new Error("pantry down");

      return [OLIVE];
    };

    render(
      <QueryClientProvider client={client}>
        <StatusProbe />
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByTestId("pantry-status").textContent).toBe("known"));

    down = true;
    await client.refetchQueries({ queryKey: ["pantry", "entries"] });

    expect(screen.getByTestId("pantry-status").textContent).toBe("known");
  });
});
