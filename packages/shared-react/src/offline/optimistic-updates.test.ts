/** Whether what was made in a household may still show: its first read is no switch, a switch is. */
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { householdQueryKey } from "./household";
import { markHousehold, mayRestore } from "./optimistic-updates";

const inHousehold = (client: QueryClient, id: string) =>
  client.setQueryData<unknown>(householdQueryKey(), { household: { id, users: [] } });

describe("mayRestore", () => {
  it("keeps a mark made before the household was read, until a switch", () => {
    const client = new QueryClient();
    const mark = markHousehold(client);

    expect(mayRestore(client, mark)).toBe(true);
    client.setQueryData(["groceries"], []);
    client.removeQueries({ queryKey: ["groceries"] });
    expect(mayRestore(client, mark)).toBe(true);
    inHousehold(client, "a");
    expect(mayRestore(client, mark)).toBe(true);
    inHousehold(client, "b");
    expect(mayRestore(client, mark)).toBe(false);
  });

  it("refuses it after a switch nobody asked about in between", () => {
    const client = new QueryClient();
    const mark = markHousehold(client);

    inHousehold(client, "a");
    inHousehold(client, "b");
    expect(mayRestore(client, mark)).toBe(false);
  });

  it("refuses a known household's mark after a switch and after a sign-out", () => {
    const client = new QueryClient();

    inHousehold(client, "a");
    const mark = markHousehold(client);

    expect(mayRestore(client, mark)).toBe(true);
    inHousehold(client, "b");
    expect(mayRestore(client, mark)).toBe(false);
    inHousehold(client, "a");
    client.clear();
    expect(mayRestore(client, mark)).toBe(false);
  });

  it("refuses the next account what was made before a sign-out", () => {
    const client = new QueryClient();
    const mark = markHousehold(client);

    // Its read is still out when the reads are dropped.
    client.getQueryCache().build(client, { queryKey: householdQueryKey() });
    client.clear();
    expect(mayRestore(client, mark)).toBe(false);
    const next = markHousehold(client);

    inHousehold(client, "b");
    expect(mayRestore(client, mark)).toBe(false);
    expect(mayRestore(client, next)).toBe(true);
  });
});
