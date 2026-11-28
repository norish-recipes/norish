// @vitest-environment node
/** `groceries.names`: the household's kept grocery names, listed and archived, most used first. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";

import { RepositoryTestBase } from "../../../db/__tests__/helpers/repository-test-base";

vi.mock("@norish/shared-server/realtime/groceries", () => import("../mocks/realtime/groceries"));
vi.mock("@norish/shared-server/realtime/stores", () => import("../mocks/realtime/stores"));

describe("groceries.names", () => {
  const testBase = new RepositoryTestBase("test_grocery_names");
  let helpers: typeof import("../../../db/__tests__/helpers/db-test-helpers");
  let groceriesRouter: typeof import("../../src/routers/groceries").groceriesRouter;
  let households: typeof import("@norish/db/repositories/households");
  let user: User;

  beforeAll(async () => {
    await testBase.setup();
    helpers = await import("../../../db/__tests__/helpers/db-test-helpers");
    groceriesRouter = (await import("../../src/routers/groceries")).groceriesRouter;
    households = await import("@norish/db/repositories/households");
  });

  beforeEach(async () => {
    const [stored] = await testBase.beforeEachTest();

    user = { ...stored, isServerAdmin: false } as User;
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  async function namesOf(member: User) {
    const household = await households.getHouseholdForUser(member.id);
    const caller = groceriesRouter.createCaller({
      user: member,
      household: {
        id: household!.id,
        name: household!.name,
        users: household!.users.map(({ id, name }) => ({ id, name: name ?? "" })),
      },
      connectionId: null,
      operationId: null,
    } as never);

    return await caller.names();
  }

  const add = async (member: User, ...names: Array<string | null>) => {
    for (const name of names) await helpers.addTestGrocery(member.id, { name });
  };

  it("orders by how many groceries carry the name, then by the newest", async () => {
    await add(user, "Bread", "Milk", "Eggs", "Milk", "Bread", "Butter");

    expect(await namesOf(user)).toEqual(["Bread", "Milk", "Butter", "Eggs"]);
  });

  it("counts done and open groceries and Archived Groceries, one entry per fold", async () => {
    await helpers.addTestGrocery(user.id, { name: "milk", isDone: true });
    await helpers.addTestGrocery(user.id, { name: "Eggs" });
    await helpers.addTestArchivedGrocery(user.id, "MILK", new Date("2020-01-01"));
    await helpers.addTestArchivedGrocery(user.id, "Rice", new Date("2020-01-02"));

    expect(await namesOf(user)).toEqual(["milk", "Eggs", "Rice"]);
  });

  it("shows the newest spelling, and skips unnamed groceries", async () => {
    await helpers.addTestArchivedGrocery(user.id, "Café", new Date("2020-01-01"));
    await add(user, null, "cafe");

    expect(await namesOf(user)).toEqual(["cafe"]);
  });

  it("never offers another household's names", async () => {
    const stranger = { ...(await helpers.createTestUser()), isServerAdmin: false } as User;

    await add(user, "Milk");
    await add(stranger, "Secret sauce");
    await helpers.addTestArchivedGrocery(stranger.id, "Hidden", new Date());

    expect(await namesOf(user)).toEqual(["Milk"]);
    expect(await namesOf(stranger)).toEqual(["Hidden", "Secret sauce"]);
  });
});
