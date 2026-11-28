// @vitest-environment node
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import superjson from "superjson";
import { expect, it, vi } from "vitest";

import { createMockUser } from "./recipes/test-utils";

vi.mock("@norish/shared-server/cache/household", () => ({
  getCachedHouseholdForUser: vi.fn().mockResolvedValue(null),
}));

const { authedProcedure } = await import("../src/middleware");
const { refusedError } = await import("../src/refusal");
const { router } = await import("../src/trpc");

const appRouter = router({
  refuse: authedProcedure.mutation(() => {
    throw refusedError("CONFLICT", "busy", "Worded however the server likes");
  }),
});

it("carries a refusal's code to the client beside its sentence", async () => {
  const response = await fetchRequestHandler({
    endpoint: "/api/trpc",
    req: new Request("http://localhost/api/trpc/refuse", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(superjson.serialize(undefined)),
    }),
    router: appRouter,
    createContext: () => ({
      user: createMockUser(),
      household: { id: "current", name: "Home", users: [] },
      connectionId: null,
      operationId: null,
      writeHousehold: null,
    }),
  });

  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    error: { json: { message: "Worded however the server likes", data: { refusal: "busy" } } },
  });
});
