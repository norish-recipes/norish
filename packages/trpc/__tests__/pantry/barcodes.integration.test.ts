// @vitest-environment node
/**
 * Reading a scanned code and teaching it through an add (ADR-0042), against the database with
 * Open Food Facts mocked: one request per new code, none with the lookup off, and nothing kept
 * from an answer that names no product.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";
import { ServerConfigKeys } from "@norish/config/zod/server-config";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { storedUnit } from "@norish/shared/lib/ingredient-line";

import {
  createMockAuthedContext,
  createMockCallerContext,
  createMockHousehold,
} from "../calendar/test-utils";

vi.mock("@norish/shared-server/realtime/pantry", () => import("../mocks/realtime/pantry"));

/** Holds a read of the lookup switch while `held` is set. */
const lookupSwitch = vi.hoisted(() => ({ held: null as Promise<void> | null }));

vi.mock("@norish/shared-server/config/server-config-loader", async (original) => {
  const actual =
    await original<typeof import("@norish/shared-server/config/server-config-loader")>();

  return {
    ...actual,
    isBarcodeLookupEnabled: async () => {
      await lookupSwitch.held;

      return actual.isBarcodeLookupEnabled();
    },
  };
});

/** Open Food Facts' limit is a minute's: each test starts a minute after the last. */
let clock = Date.now();

const MILK = "5449000000996";
const UPC_A = "036000291452";

/** A v3 answer for a product, trimmed to the fields Norish asks for. */
const found = (product: Record<string, unknown>, status = "success") =>
  new Response(JSON.stringify({ code: MILK, status, product }), { status: 200 });
const endless = () =>
  new Response(
    new ReadableStream({ pull: (stream) => stream.enqueue(new Uint8Array(16 * 1024)) }),
    { status: 200 }
  );
const notFound = () =>
  new Response(JSON.stringify({ status: "failure", result: { id: "product_not_found" } }), {
    status: 404,
  });
const busy = () =>
  new Response(JSON.stringify({ status: "failure", error: "rate_limited" }), { status: 429 });

const semiSkimmed = {
  product_name: "Halfvolle melk",
  product_quantity: 1000,
  product_quantity_unit: "ml",
  ingredients_tags: ["en:semi-skimmed-milk", "en:milk", "en:dairy"],
};
const multipack = {
  product_name: "Cola 6 x 33 cl",
  product_quantity: 1980,
  product_quantity_unit: "ml",
  ingredients_tags: ["en:carbonated-water", "en:sugar"],
};

describe("barcodes in the Pantry", () => {
  const testBase = new RepositoryTestBase("test_pantry_barcodes");
  let helpers: typeof import("@norish/db/__tests__/helpers/db-test-helpers");
  let router: typeof import("../../src/routers/pantry").pantryRouter;
  let households: typeof import("@norish/db/repositories/households");
  let serverConfig: typeof import("@norish/db/repositories/server-config");
  let units: typeof import("@norish/db/repositories/units");
  let member: User;
  let fetchSpy: ReturnType<typeof vi.spyOn<typeof globalThis, "fetch">>;
  let milkId: string;

  beforeAll(async () => {
    await testBase.setup();
    helpers = await import("@norish/db/__tests__/helpers/db-test-helpers");
    router = (await import("../../src/routers/pantry")).pantryRouter;
    households = await import("@norish/db/repositories/households");
    serverConfig = await import("@norish/db/repositories/server-config");
    units = await import("@norish/db/repositories/units");
  });

  beforeEach(async () => {
    const [stored] = await testBase.beforeEachTest();

    member = { ...stored, isServerAdmin: false };
    clock += 61_000;
    vi.useFakeTimers({ toFake: ["Date"], now: clock });
    lookupSwitch.held = null;
    await serverConfig.setConfig(ServerConfigKeys.BARCODE_LOOKUP_ENABLED, true, null, false);
    fetchSpy = vi.spyOn(globalThis, "fetch");
    const dairy = await helpers.createTestIngredient({ name: "dairy", offId: "en:dairy" });
    const milk = await helpers.createTestIngredient({ name: "milk", offId: "en:milk" });
    const halfvolle = await helpers.createTestIngredient({
      name: "semi-skimmed milk",
      offId: "en:semi-skimmed-milk",
    });

    await helpers.setTestIngredients([milk!.id], { parentId: dairy!.id });
    await helpers.setTestIngredients([halfvolle!.id], { parentId: milk!.id });
    milkId = halfvolle!.id;
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    vi.useRealTimers();
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  async function as(user: User) {
    const household = (await households.getHouseholdForUser(user.id))!;
    const users = household.users.map(({ id, name }) => ({ id, name: name ?? "" }));

    return router.createCaller(
      createMockCallerContext(
        createMockAuthedContext(user, createMockHousehold({ id: household.id, users }))
      )
    );
  }

  const ml = async () => storedUnit("ml", await units.getUnits());

  it("reads the most specific seeded food and the pack size, asking Open Food Facts once", async () => {
    fetchSpy.mockResolvedValue(found(semiSkimmed));
    const caller = await as(member);

    await expect(caller.readBarcode({ code: MILK })).resolves.toEqual({
      food: { ingredientId: milkId, name: "semi-skimmed milk", localeNames: expect.any(Object) },
      amount: 1000,
      unit: await ml(),
    });
    await caller.readBarcode({ code: MILK });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;

    expect(String(url)).toBe(
      `https://world.openfoodfacts.org/api/v3/product/${MILK}?fields=product_name,product_quantity,product_quantity_unit,ingredients_tags`
    );
    expect(init).toMatchObject({ redirect: "error" });
    expect(new Headers(init?.headers).get("User-Agent")).toMatch(
      /^Norish\/\d+\.\d+\.\d+ \(https:\/\/github\.com\/norish-recipes\/norish\)$/
    );
  });

  it("asks once for a code two scans read at the same moment", async () => {
    let answer: (response: Response) => void = () => undefined;

    fetchSpy.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const caller = await as(member);
    const reads = Promise.all([
      caller.readBarcode({ code: MILK }),
      caller.readBarcode({ code: MILK }),
    ]);

    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    answer(found(semiSkimmed));
    const [first, second] = await reads;

    expect(first?.food).toMatchObject({ ingredientId: milkId });
    expect(second).toEqual(first);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("asks once where a second scan reads the switch while the first is asked", async () => {
    let answer: (response: Response) => void = () => undefined;
    let release: () => void = () => undefined;

    fetchSpy.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const caller = await as(member);
    const first = caller.readBarcode({ code: MILK });

    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    lookupSwitch.held = new Promise((resolve) => (release = resolve));
    const second = caller.readBarcode({ code: MILK });

    // Long enough for the second scan to reach the switch where it reads it.
    await new Promise((resolve) => setTimeout(resolve, 200));
    answer(found(semiSkimmed));
    await first;
    release();

    expect((await second)?.food).toMatchObject({ ingredientId: milkId });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("asks Open Food Facts at most 15 times a minute, answering nothing at once over it", async () => {
    fetchSpy.mockImplementation(() => Promise.resolve(notFound()));
    const caller = await as(member);

    for (let i = 0; i < 16; i++) {
      await expect(caller.readBarcode({ code: MILK })).resolves.toBeNull();
    }
    expect(fetchSpy).toHaveBeenCalledTimes(15);

    vi.setSystemTime(clock + 60_000);
    await caller.readBarcode({ code: MILK });
    expect(fetchSpy).toHaveBeenCalledTimes(16);
  });

  it.each([
    ["rounds a quantity to the kept decimals", { product_quantity: 1.23456 }, 1.235, "g"],
    [
      "reads a quantity rounding below the least amount as unknown",
      { product_quantity: 0.0004 },
      null,
      null,
    ],
    [
      "reads a quantity without a unit as unknown",
      { product_quantity_unit: undefined },
      null,
      null,
    ],
    ["reads a quantity with a blank unit as unknown", { product_quantity_unit: " " }, null, null],
  ])("%s, first read and kept alike", async (_, change, amount, unit) => {
    fetchSpy.mockResolvedValue(found({ ...semiSkimmed, product_quantity_unit: "g", ...change }));
    const caller = await as(member);
    const size = {
      amount,
      unit: unit && storedUnit(unit, await units.getUnits()),
    };

    await expect(caller.readBarcode({ code: MILK })).resolves.toMatchObject(size);
    await expect(caller.readBarcode({ code: MILK })).resolves.toMatchObject(size);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("reads every tag, past a hundred, before choosing the food", async () => {
    const fillers = Array.from({ length: 100 }, (_, i) => `en:filler-${i}`);

    await helpers.createTestIngredient({ name: "sugar", offId: "en:sugar" });
    fetchSpy.mockResolvedValue(
      found({ ...semiSkimmed, ingredients_tags: ["en:semi-skimmed-milk", ...fillers, "en:sugar"] })
    );

    await expect((await as(member)).readBarcode({ code: MILK })).resolves.toMatchObject({
      food: { name: "Halfvolle melk" },
    });
  });

  it("reads a multipack's total and the product name where the tags name two foods", async () => {
    fetchSpy.mockResolvedValue(found(multipack));
    await helpers.createTestIngredient({ name: "sugar", offId: "en:sugar" });
    await helpers.createTestIngredient({ name: "carbonated water", offId: "en:carbonated-water" });

    await expect((await as(member)).readBarcode({ code: MILK })).resolves.toEqual({
      food: { name: "Cola 6 x 33 cl" },
      amount: 1980,
      unit: await ml(),
    });
  });

  it.each([
    ["not found", () => Promise.resolve(notFound())],
    ["busy", () => Promise.resolve(busy())],
    ["failed", () => Promise.reject(new Error("socket hang up"))],
    ["not JSON", () => Promise.resolve(new Response("<html>", { status: 200 }))],
    ["too long", () => Promise.resolve(found({ product_name: "x".repeat(70_000) }))],
    ["endless", () => Promise.resolve(endless())],
    ["a failure with a product", () => Promise.resolve(found(semiSkimmed, "failure"))],
  ])("gives nothing and keeps nothing where Open Food Facts is %s", async (_, answer) => {
    fetchSpy.mockImplementation(answer);
    const caller = await as(member);

    await expect(caller.readBarcode({ code: MILK })).resolves.toBeNull();
    await expect(caller.readBarcode({ code: MILK })).resolves.toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("asks nothing with the lookup off", async () => {
    await serverConfig.setConfig(ServerConfigKeys.BARCODE_LOOKUP_ENABLED, false, member.id, false);

    await expect((await as(member)).readBarcode({ code: MILK })).resolves.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses text that is no barcode and reads a UPC-A as its EAN-13", async () => {
    fetchSpy.mockResolvedValue(notFound());
    const caller = await as(member);

    await expect(caller.readBarcode({ code: "../1234" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await caller.readBarcode({ code: UPC_A });
    expect(String(fetchSpy.mock.calls[0]![0])).toContain(`/product/0${UPC_A}?`);
  });

  it("teaches the household its add's food and Open Food Facts' size, which no other household reads", async () => {
    fetchSpy.mockResolvedValue(found(semiSkimmed));
    const other = { ...(await helpers.createTestUser()), isServerAdmin: false };
    const caller = await as(member);

    await caller.readBarcode({ code: MILK });
    await caller.addFood({
      id: crypto.randomUUID(),
      name: "oat milk",
      amount: 3,
      barcode: { code: MILK, size: { amount: 2, unit: "l" } },
    });

    const mine = await caller.readBarcode({ code: MILK });

    expect(mine).toMatchObject({ food: { name: "oat milk" }, amount: 1000, unit: await ml() });
    expect(mine?.food && "ingredientId" in mine.food).toBe(true);
    await expect((await as(other)).readBarcode({ code: MILK })).resolves.toMatchObject({
      food: { ingredientId: milkId },
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("teaches the size the member typed where nothing gave one, keeping the first", async () => {
    fetchSpy.mockResolvedValue(notFound());
    const caller = await as(member);

    await caller.readBarcode({ code: MILK });
    await caller.addFood({
      id: crypto.randomUUID(),
      name: "oat milk",
      amount: 2,
      unit: "l",
      barcode: { code: MILK, size: { amount: 1, unit: "l" } },
    });
    await caller.addFood({
      id: crypto.randomUUID(),
      name: "oat milk",
      barcode: { code: MILK, size: { amount: 500, unit: "ml" } },
    });

    await expect(caller.readBarcode({ code: MILK })).resolves.toMatchObject({
      food: { name: "oat milk" },
      amount: 1,
      unit: storedUnit("l", await units.getUnits()),
    });
  });

  it("adds without teaching when no code is sent, as the 0.28 app does", async () => {
    const caller = await as(member);

    await caller.add({ id: crypto.randomUUID(), ingredientId: milkId });
    fetchSpy.mockResolvedValue(notFound());

    await expect(caller.readBarcode({ code: MILK })).resolves.toBeNull();
  });
});
