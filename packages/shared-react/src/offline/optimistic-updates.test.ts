/** What was made in a household: a write's undo needs the same one, a draft only no other one. */
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { householdQueryKey } from "./household";
import { draftHere, markHousehold, mayRestore } from "./optimistic-updates";

const inHousehold = (client: QueryClient, id: string) =>
  client.setQueryData<unknown>(householdQueryKey(), { household: { id, users: [] } });

describe("mayRestore", () => {
  it("allows a known household's mark there alone, not after a sign-out", () => {
    const client = new QueryClient();

    inHousehold(client, "a");
    const mark = markHousehold(client);

    expect(mayRestore(client, mark)).toBe(true);
    inHousehold(client, "b");
    expect(mayRestore(client, mark)).toBe(false);
    client.clear();
    expect(mayRestore(client, mark)).toBe(false);
    expect(mayRestore(client, undefined)).toBe(false);
  });

  it("refuses a mark made before the household was read, whichever household that then is", () => {
    const client = new QueryClient();
    const mark = markHousehold(client);

    inHousehold(client, "b");
    expect(mayRestore(client, mark)).toBe(false);
  });

  it("refuses the next account a mark made while no household read was held", () => {
    const client = new QueryClient();
    const mark = markHousehold(client);

    client.clear();
    inHousehold(client, "b");
    expect(mayRestore(client, mark)).toBe(false);
  });
});

describe("draftHere", () => {
  it("keeps a draft through the household's first read, which it then belongs to", () => {
    const draft = { household: null, text: "6 figs" };

    expect(draftHere(null, draft)).toBe(draft);
    const kept = draftHere("a", draft);

    expect(kept).toEqual({ household: "a", text: "6 figs" });
    expect(draftHere("a", kept)).toBe(kept);
    expect(draftHere("b", kept)).toBeNull();
  });

  it("drops a known household's draft in another one, or in none", () => {
    expect(draftHere("b", { household: "a" })).toBeNull();
    expect(draftHere(null, { household: "a" })).toBeNull();
    expect(draftHere("a", null)).toBeNull();
  });
});
