import type { MutationFunctionContext } from "@tanstack/react-query";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { createOfflineQueryClient } from "../offline/cache-manager";
import { householdAtStart, householdQueryKey } from "../offline/household";
import { projectedMutation } from "./projected-mutation";

const context: MutationFunctionContext = { client: new QueryClient(), meta: undefined };

describe("projectedMutation", () => {
  it("keeps the procedure's key and sends the projected input", async () => {
    const send = vi.fn(async (input: { id: string }) => `sent ${input.id}`);
    const options = projectedMutation(
      { mutationKey: [["ingredients", "merge"]], mutationFn: send },
      (draft: { id: string; name: string }) => ({ id: draft.id })
    );

    expect(options.mutationKey).toEqual([["ingredients", "merge"]]);
    await expect(options.mutationFn({ id: "onion", name: "Onion" }, context)).resolves.toBe(
      "sent onion"
    );
    expect(send).toHaveBeenCalledWith({ id: "onion" }, context);
  });

  it("keeps a write in the household it was made in, while it waits behind its scope", async () => {
    const client = createOfflineQueryClient();
    const setHousehold = (id: string) =>
      client.setQueryData<unknown>(householdQueryKey(), { household: { id } });
    const first = Promise.withResolvers<null>();
    const sentIn: Array<string | null> = [];
    const write = () =>
      new MutationObserver(client, {
        ...projectedMutation(
          {
            mutationFn: async (input: { id: string }) => {
              sentIn.push(householdAtStart(input, () => "now"));
              if (input.id === "first") await first.promise;
            },
          },
          ({ payload }: { payload: { id: string } }) => payload
        ),
        scope: { id: "writes" },
      });

    setHousehold("h1");
    const earlier = write().mutate({ payload: { id: "first" } });
    const later = write().mutate({ payload: { id: "second" } });

    setHousehold("h2");
    first.resolve(null);
    await Promise.all([earlier, later]);

    expect(sentIn).toEqual(["h1", "h1"]);
  });

  it("refuses options that carry no send", () => {
    const options = projectedMutation({}, (draft: string) => draft);

    expect(() => options.mutationFn("onion", context)).toThrow();
  });
});
