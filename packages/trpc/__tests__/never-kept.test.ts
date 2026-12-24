// @vitest-environment node
/** What a member said or photographed is answered once: none of it is stored under its operation id. */
import superjson from "superjson";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NEVER_KEPT_PATHS } from "@norish/shared/lib/never-kept";

import { authedProcedure } from "../src/middleware";
import { speechRouter } from "../src/routers/speech";
import { createCallerFactory, router } from "../src/trpc";
import {
  createMockAuthedContext,
  createMockCallerContext,
  createMockHousehold,
  createMockUser,
} from "./calendar/test-utils";

const mocks = vi.hoisted(() => ({
  set: vi.fn(async () => "OK"),
  insertApiLog: vi.fn(async () => undefined),
}));

vi.mock("@norish/shared-server/valkey/client", () => ({
  getPublisherClient: async () => ({ set: mocks.set, get: vi.fn(), del: vi.fn() }),
}));
vi.mock("@norish/db/repositories/api-logs", () => ({ insertApiLog: mocks.insertApiLog }));
vi.mock("@norish/auth/permissions", () => import("./mocks/permissions"));

const SAID = "hagelslag";

/** Calls a mutation at `path`, through the middleware every signed-in procedure has. */
function call(path: string, answer: () => string) {
  const [area, name] = path.split(".") as [string, string];
  const app = router({ [area]: router({ [name]: authedProcedure.mutation(answer) }) });
  const caller = createCallerFactory(app)({
    ...createMockCallerContext(createMockAuthedContext(createMockUser(), createMockHousehold())),
    operationId: "0a0b0c0d-0000-4000-8000-000000000000",
  });

  return caller[area]![name]!();
}

beforeEach(() => {
  mocks.set.mockClear();
  mocks.insertApiLog.mockClear();
});

describe("a procedure whose content is never kept", () => {
  it.each([...NEVER_KEPT_PATHS])("stores and logs nothing of %s", async (path) => {
    await expect(call(path, () => SAID)).resolves.toBe(SAID);
    expect(mocks.set).not.toHaveBeenCalled();

    await expect(
      call(path, () => {
        throw new Error(SAID);
      })
    ).rejects.toThrow(SAID);
    expect(mocks.insertApiLog).toHaveBeenLastCalledWith(
      expect.objectContaining({ procedure: path, success: "false", errorMessage: null })
    );
  });

  it("stores the answer of any other", async () => {
    await call("pantry.remove", () => SAID);
    expect(mocks.set).toHaveBeenLastCalledWith(
      expect.any(String),
      superjson.stringify({ done: true, response: SAID }),
      "EX",
      expect.any(Number)
    );
  });

  it("holds every speech procedure", () => {
    const paths = Object.keys(speechRouter._def.procedures).map((name) => `speech.${name}`);

    expect([...NEVER_KEPT_PATHS]).toEqual(expect.arrayContaining(paths));
  });
});
