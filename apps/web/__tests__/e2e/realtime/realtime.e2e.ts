/**
 * The realtime layer, end to end, on the production stack (ADR-0032..0034).
 *
 * Two browsers in one household, one server, one Valkey. What the spec's
 * Verification section asks of the browser gate: events cross between
 * browsers without a reload; a validation failure toasts only the browser
 * that caused it; a household join mid-connection restarts the joining
 * browser's socket and refuses its old cursor; the server's Valkey connection
 * count is independent of open browsers; a Valkey restart is logged once and
 * both browsers converge; a browser back from a network gap gets what it
 * missed through Resume before Recovery's refetch answers. And the release
 * checks that could be automated: a restart closes every socket with 1012 in
 * seconds, a foreign Origin is refused, an expired session ends at sign-in.
 *
 * Serial by design: every scenario builds on the household the first one
 * creates, and the disruptive ones (Valkey restart, server restart, an
 * expired session) come last, in the order their damage allows.
 */
import { randomUUID } from "node:crypto";
import type { BrowserContext, BrowserContextOptions, Page, Response } from "@playwright/test";

import { dateKey } from "@norish/shared/lib/helpers";

import type { RealtimeStack } from "./fixture";
import type { HouseholdRow } from "./support";
import { closePanel, openGroceries, rowFor } from "../harness/groceries";
import { readOfflineStore } from "../harness/offline-store";
import { removePlans } from "../harness/plans";
import { swipeOpenTo } from "../harness/pointer";
import { readRecipe, seedRecipe } from "../harness/recipes";
import { dropSocket, expect, socketLedger, test, waitForSocket } from "./fixture";
import {
  addGrocery,
  callMutation,
  callQuery,
  countArchived,
  rawSocket,
  readGrocery,
  readHousehold,
  recordFrames,
  revokeSessions,
  sessionHeaders,
  valkeyClientCount,
  waitForLive,
} from "./support";

test.describe.configure({ mode: "serial" });

const RESUME_TTL_SECONDS = 86_400;
/** The groceries page's own subscriptions: the events of the grocery catalogue. */
const GROCERY_SUBSCRIPTIONS = 8;
const RAW_SOCKETS_AT_SHUTDOWN = 50;
const SHUTDOWN_BUDGET_MS = 5_000;

let stack: RealtimeStack;
let household: HouseholdRow;
let contextA: BrowserContext;
let contextB: BrowserContext;
let pageA: Page;
let pageB: Page;

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function closeCodes(page: Page): Promise<number[]> {
  return (await socketLedger(page)).closes.map((close) => close.code);
}

function serverLogged(fragments: string[]): boolean {
  return stack.server.logs().some((line) => fragments.every((fragment) => line.includes(fragment)));
}

/** The Valkey client count once it has stopped moving, so a lazy connection is not misread as a tab's. */
async function settledValkeyClientCount(): Promise<number> {
  let last = await valkeyClientCount(stack);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    await delay(1_000);
    const next = await valkeyClientCount(stack);

    if (next === last) return next;
    last = next;
  }

  throw new Error("The Valkey client count kept changing");
}

test.beforeAll(async ({ realtimeStack }) => {
  stack = realtimeStack;
  contextA = await stack.newContext("a");
  pageA = await contextA.newPage();
  household = (await readHousehold(stack, "a"))!;

  await openGroceries(pageA);
  await waitForSocket(pageA, 1);
  contextB = await stack.newContext("b");
  pageB = await contextB.newPage();
  await openGroceries(pageB);
  await waitForSocket(pageB, 1);
});

test.afterAll(async () => {
  await Promise.allSettled([contextA?.close(), contextB?.close()]);
});

test("a household join mid-connection restarts the joining browser's socket and refuses its old cursor", async () => {
  // A row of A's household, made before B joins: B's list must be the joined household's after.
  await addGrocery(pageA, "voor-toetreden");
  await expect(rowFor(pageB, "voor-toetreden")).toHaveCount(0);
  const before = await socketLedger(pageB);

  // A code lasts a minute, so it is made just before the join.
  const own = (await readHousehold(stack, "a"))!;
  const coded = await callMutation(pageA, stack.baseURL, "households.regenerateCode", {
    householdId: own.id,
    version: own.version,
  });

  expect(coded.ok).toBe(true);
  await expect.poll(() => readHousehold(stack, "a").then((row) => row?.joinCode)).toBeTruthy();
  household = (await readHousehold(stack, "a"))!;

  stack.server.clearLogs();
  const refetched = pageB.waitForResponse(
    (response) => response.url().includes("groceries.list") && response.ok(),
    { timeout: 30_000 }
  );
  const joined = await callMutation(pageB, stack.baseURL, "households.join", {
    code: household.joinCode,
  });

  expect(joined.ok).toBe(true);
  await expect.poll(() => readHousehold(stack, "b").then((row) => row?.id)).toBe(household.id);

  // The Scope Change closes B's socket with 4000 (ADR-0033) ...
  await expect.poll(() => closeCodes(pageB)).toContain(4000);
  // ... B reconnects, resends the cursors minted under its old identity, and
  // every one of them is refused rather than read against the old channels.
  await waitForSocket(pageB, before.opens + 1);
  await expect
    .poll(() => serverLogged(["Realtime subscription lagged", '"reason":"identity-changed"']), {
      timeout: 30_000,
    })
    .toBe(true);
  // A lagged subscription refetches its domain: B's list is now the joined household's.
  await refetched;
  await expect(rowFor(pageB, "voor-toetreden")).toBeVisible();

  // And from here on, B hears the household: a create by A reaches it live.
  await addGrocery(pageA, "na-toetreden");
  await expect(rowFor(pageB, "na-toetreden")).toBeVisible();
});

test("grocery create, update and delete reach the other browser without a reload", async () => {
  await addGrocery(pageA, "realtime-melk");
  await expect(rowFor(pageB, "realtime-melk")).toBeVisible();

  const created = (await readGrocery(stack, "realtime-melk"))!;
  const updated = await callMutation(pageA, stack.baseURL, "groceries.update", {
    groceryId: created.id,
    raw: "realtime-melk-hernoemd",
    version: created.version,
  });

  expect(updated.ok).toBe(true);
  await expect(rowFor(pageB, "realtime-melk-hernoemd")).toBeVisible();
  await expect(rowFor(pageB, "realtime-melk")).toHaveCount(0);

  const renamed = (await readGrocery(stack, "realtime-melk-hernoemd"))!;
  const deleted = await callMutation(pageA, stack.baseURL, "groceries.delete", {
    groceries: [{ id: renamed.id, version: renamed.version }],
  });

  expect(deleted.ok).toBe(true);
  await expect(rowFor(pageB, "realtime-melk-hernoemd")).toHaveCount(0);
});

test("Delete done clears the done groceries off both browsers' lists and remembers them", async () => {
  const name = "realtime-afgeruimd";
  const unsorted = (page: Page) => page.getByTestId("store-card").filter({ hasText: "Unsorted" });
  const archivedBefore = await countArchived(stack, name);

  await addGrocery(pageA, name);
  const added = (await readGrocery(stack, name))!;
  const toggled = await callMutation(pageA, stack.baseURL, "groceries.toggle", {
    groceries: [{ id: added.id, version: added.version }],
    isDone: true,
  });

  expect(toggled.ok).toBe(true);
  for (const page of [pageA, pageB]) {
    await expect(unsorted(page).getByTestId("done-heading")).toBeVisible();
  }

  await unsorted(pageA).locator("button[aria-haspopup]").click();
  await pageA.getByRole("menuitem", { name: "Delete done" }).click();

  for (const page of [pageA, pageB]) {
    await expect(unsorted(page).getByTestId("done-heading")).toHaveCount(0);
  }
  // Deleted, and remembered as an Archived Grocery.
  await expect.poll(() => countArchived(stack, name)).toBe(archivedBefore + 1);
  expect(await readGrocery(stack, name)).toBeNull();
});

test("Clear all clears a Store's groceries off both browsers' lists, Undo brings them back, and they are remembered once", async () => {
  const names = ["realtime-gewist-open", "realtime-gewist-klaar"];
  const unsorted = (page: Page) => page.getByTestId("store-card").filter({ hasText: "Unsorted" });
  const archivedBefore = await Promise.all(names.map((name) => countArchived(stack, name)));

  for (const name of names) await addGrocery(pageA, name);
  const done = (await readGrocery(stack, names[1]!))!;

  expect(
    (
      await callMutation(pageA, stack.baseURL, "groceries.toggle", {
        groceries: [{ id: done.id, version: done.version }],
        isDone: true,
      })
    ).ok
  ).toBe(true);
  await expect(rowFor(pageB, names[0]!)).toBeVisible();

  const clearAll = async () => {
    await unsorted(pageA).locator("button[aria-haspopup]").click();
    await pageA.getByRole("menuitem", { name: "Clear all" }).click();
    for (const page of [pageA, pageB]) {
      for (const name of names) await expect(rowFor(page, name)).toHaveCount(0);
    }
  };

  await clearAll();
  await pageA.locator("[data-action-toast]").getByRole("button", { name: "Undo" }).click();
  for (const page of [pageA, pageB]) {
    await expect(rowFor(page, names[0]!)).toBeVisible();
    await expect(unsorted(page).getByTestId("done-heading")).toBeVisible();
  }
  await expect.poll(async () => (await readGrocery(stack, names[1]!))?.id).toBe(done.id);
  expect(await Promise.all(names.map((name) => countArchived(stack, name)))).toEqual(
    archivedBefore
  );
  await clearAll();
  // Deleted, and each remembered as an Archived Grocery.
  await expect
    .poll(() => Promise.all(names.map((name) => countArchived(stack, name))))
    .toEqual(archivedBefore.map((count) => count + 1));
  for (const name of names) expect(await readGrocery(stack, name)).toBeNull();
});

test("a change made before a fresh screen's subscriptions are live shows once they are", async () => {
  // Random: a Playwright timeout skips the `finally`, and a fixed name would fail the retry.
  const name = `realtime-in-de-kloof-${randomUUID().slice(0, 8)}`;
  const context = await stack.newContext("a");
  const page = await context.newPage();
  // Hold what the page sends on its socket: the server takes no subscription until released.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  const held: string[] = [];
  const listReads: string[] = [];

  await page.routeWebSocket(/\/trpc$/, (socket) => {
    const server = socket.connectToServer();

    socket.onMessage(async (message) => {
      held.push(String(message));
      await released;
      server.send(message);
    });
  });

  try {
    // The list arrives with the document and hydrates; its subscriptions wait on the socket.
    await openGroceries(page);
    await expect.poll(() => held.some((m) => m.includes("groceries.onCreated"))).toBe(true);
    page.on("request", (request) => {
      if (request.url().includes("groceries.list")) listReads.push(request.url());
    });

    // A's live browser hears a grocery added inside the gap: after the read, before the listener.
    const created = await callMutation(pageA, stack.baseURL, "groceries.create", [
      { name, amount: null, unit: null, isDone: false },
    ]);

    expect(created.ok).toBe(true);
    await expect(rowFor(pageA, name)).toBeVisible();
    await expect(rowFor(page, name)).toHaveCount(0);
    // Nothing else read the list in the gap: only the go-live can bring the row.
    expect(listReads).toEqual([]);

    release();
    await expect(rowFor(page, name)).toBeVisible();
  } finally {
    await context.close();
    const row = await readGrocery(stack, name);

    if (row) {
      await callMutation(pageA, stack.baseURL, "groceries.delete", {
        groceries: [{ id: row.id, version: row.version }],
      });
    }
  }
});

test("a typed name joining two foods is a grocery each, in both browsers", async () => {
  // A name splits only where every part is a known food; a Pantry add makes them known.
  for (const name of ["realtime-zout", "realtime-peper"]) {
    expect((await callMutation(pageA, stack.baseURL, "pantry.add", { name })).ok).toBe(true);
  }

  await pageA.getByRole("button", { name: "Add Item" }).click();
  await pageA
    .getByPlaceholder("e.g., 2 lbs chicken breast")
    .fill("realtime-zout en realtime-peper");
  await pageA.getByRole("button", { name: "Add", exact: true }).click();
  await pageA.getByRole("button", { name: "Close panel" }).click();

  for (const page of [pageA, pageB]) {
    await expect(rowFor(page, "realtime-zout")).toBeVisible();
    await expect(rowFor(page, "realtime-peper")).toBeVisible();
    await expect(rowFor(page, "realtime-zout en realtime-peper")).toHaveCount(0);
  }
});

test("a rename, a repeating grocery and a Pantry add naming two foods are a row per food", async () => {
  const names = (rows: Array<{ name: string | null }>) => rows.map((row) => row.name);
  const list = () =>
    callQuery<{
      groceries: Array<{ id: string; name: string; version: number }>;
      recurringGroceries: Array<{ name: string; recurrenceRule: string }>;
    }>(pageA, stack.baseURL, "groceries.list");
  const typed = (name: string) => ({ name, amount: null, unit: null, isDone: false });

  // Each part is a known food first: a Pantry add or a typed grocery mints it.
  for (const name of ["realtime-olie", "realtime-ui", "realtime-knoflook"]) {
    expect((await callMutation(pageA, stack.baseURL, "pantry.add", { name })).ok).toBe(true);
  }
  for (const name of ["realtime-boter", "realtime-kaas", "realtime-ham"]) {
    expect((await callMutation(pageA, stack.baseURL, "groceries.create", [typed(name)])).ok).toBe(
      true
    );
  }

  const boter = (await list()).groceries.find((grocery) => grocery.name === "realtime-boter")!;

  expect(
    (
      await callMutation(pageA, stack.baseURL, "groceries.update", {
        groceryId: boter.id,
        raw: "realtime-boter en realtime-olie",
        version: boter.version,
      })
    ).ok
  ).toBe(true);
  // The rename lands in the background; a create before it would move its row to a newer version.
  await expect.poll(async () => names((await list()).groceries)).toContain("realtime-olie");
  expect(
    (
      await callMutation(pageA, stack.baseURL, "groceries.createRecurring", {
        name: "realtime-ui en realtime-knoflook",
        amount: null,
        unit: null,
        recurrenceRule: "week",
        recurrenceInterval: 1,
        recurrenceWeekday: null,
        nextPlannedFor: dateKey(new Date()),
      })
    ).ok
  ).toBe(true);
  // The Pantry keeps both foods a member offers as alternatives.
  expect(
    (
      await callMutation(pageA, stack.baseURL, "pantry.add", {
        name: "realtime-kaas or realtime-ham",
      })
    ).ok
  ).toBe(true);

  for (const name of ["realtime-boter", "realtime-olie", "realtime-ui", "realtime-knoflook"]) {
    await expect(rowFor(pageB, name)).toBeVisible();
  }
  await expect
    .poll(async () => names((await list()).recurringGroceries))
    .toEqual(expect.arrayContaining(["realtime-ui", "realtime-knoflook"]));
  const pantry = () => callQuery<Array<{ name: string }>>(pageA, stack.baseURL, "pantry.entries");

  await expect
    .poll(async () => names(await pantry()))
    .toEqual(expect.arrayContaining(["realtime-kaas", "realtime-ham"]));

  const joined = [
    "realtime-boter en realtime-olie",
    "realtime-ui en realtime-knoflook",
    "realtime-kaas or realtime-ham",
  ];
  const { groceries, recurringGroceries } = await list();
  const stored = [...names(groceries), ...names(recurringGroceries), ...names(await pantry())];

  for (const name of joined) expect(stored).not.toContain(name);
});

test("a validation failure toasts only the browser that caused it", async () => {
  // The app's own add, sent for a Store that does not exist: the server refuses it and B's client
  // toasts the rejection; no event is published, so A has nothing to show.
  await pageB.route("**/api/trpc/groceries.create**", async (route) => {
    const body = route.request().postDataJSON() as { json: object[] };

    body.json = body.json.map((row) => ({ ...row, storeId: randomUUID() }));
    await route.continue({ postData: JSON.stringify(body) });
  });
  await pageB.getByRole("button", { name: "Add Item" }).click();
  await pageB.getByPlaceholder("e.g., 2 lbs chicken breast").fill("kapotte-boodschap");
  await pageB.getByRole("button", { name: "Add", exact: true }).click();
  await expect(pageB.getByText("Operation failed").first()).toBeVisible();
  await expect(rowFor(pageB, "kapotte-boodschap")).toHaveCount(0);
  await pageB.unroute("**/api/trpc/groceries.create**");
  await closePanel(pageB);
  await expect(pageB.getByText("Operation failed")).toHaveCount(0);

  // The REST API's write has no client to toast it: the server announces `failed` to its user alone.
  const apiKey = await callMutation<{ key: string }>(pageB, stack.baseURL, "user.apiKeys.create", {
    name: "realtime-api",
  });
  const failed = await pageB.request.post(`${stack.baseURL}/api/v1/groceries`, {
    headers: { "x-api-key": apiKey.data!.key },
    data: { name: "kapotte-boodschap", unit: null, amount: null, storeId: randomUUID() },
  });

  expect(failed.ok()).toBe(false);
  await expect(pageB.getByText("Operation failed").first()).toBeVisible();
  // Long enough for a household-scoped event to have reached A, were it one.
  await pageA.waitForTimeout(2_000);
  await expect(pageA.getByText("Operation failed")).toHaveCount(0);
});

/**
 * A fresh browser of A's on `path`, once `live` subscriptions listen, after `then` (opening a panel,
 * say) if given; closed with `context.close()`.
 */
async function openAs(
  path: string,
  live: string[],
  {
    cookies = [],
    then,
    options,
  }: {
    cookies?: Array<{ name: string; value: string }>;
    then?: (page: Page) => Promise<void>;
    options?: BrowserContextOptions;
  } = {}
) {
  const context = await stack.newContext("a", options);

  await context.addCookies(cookies.map((cookie) => ({ ...cookie, url: stack.baseURL })));
  const page = await context.newPage();
  const frames = recordFrames(page);

  await page.goto(path);
  await then?.(page);
  await waitForLive(frames, live);
  frames.stop();

  return { context, page };
}

test("a housemate filing the open recipe into a cookbook shows on its cookbooks card", async () => {
  const recipeId = await seedRecipe(stack.userIds.a, "realtime-ingelegd-recept");
  const created = await callMutation<{ id: string }>(pageB, stack.baseURL, "cookbooks.create", {
    title: "realtime-kookboek",
    recipeIds: [],
  });

  expect(created.ok).toBe(true);
  const { context, page } = await openAs(`/recipes/${recipeId}`, ["cookbooks.onMembershipChanged"]);

  try {
    await expect(page.getByRole("heading", { name: "realtime-ingelegd-recept" })).toBeVisible();
    await expect(page.getByTestId("cookbooks-row")).toHaveCount(0);

    const filed = await callMutation(pageB, stack.baseURL, "cookbooks.setMembership", {
      cookbookId: created.data!.id,
      recipeIds: [recipeId],
      isMember: true,
    });

    expect(filed.ok).toBe(true);
    await expect(
      page.locator('[data-cookbook-link="realtime-kookboek"]').filter({ visible: true })
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("a housemate's Pantry change reorders a Library sorted by pantry share", async () => {
  // Half of the first is in the Pantry and a third of the second; B's add makes it two thirds.
  await seedRecipe(stack.userIds.a, "realtime-voorraad-eerst", [
    "realtime-rijst",
    "realtime-bonen",
  ]);
  await seedRecipe(stack.userIds.a, "realtime-voorraad-tweede", [
    "realtime-linzen",
    "realtime-kikkererwten",
    "realtime-gerst",
  ]);
  for (const name of ["realtime-rijst", "realtime-linzen"]) {
    expect((await callMutation(pageA, stack.baseURL, "pantry.add", { name })).ok).toBe(true);
  }

  const { context, page } = await openAs("/", ["pantry.onAdded"], {
    cookies: [
      { name: "norish-recipe-filters", value: encodeURIComponent('{"showPantryOnly":true}') },
    ],
  });
  const order = async () =>
    (await page.locator("[data-recipe-card]").allTextContents()).flatMap((text) =>
      ["realtime-voorraad-eerst", "realtime-voorraad-tweede"].filter((name) => text.includes(name))
    );

  try {
    await expect.poll(order).toEqual(["realtime-voorraad-eerst", "realtime-voorraad-tweede"]);

    const added = await callMutation(pageB, stack.baseURL, "pantry.add", {
      name: "realtime-kikkererwten",
    });

    expect(added.ok).toBe(true);
    await expect.poll(order).toEqual(["realtime-voorraad-tweede", "realtime-voorraad-eerst"]);
  } finally {
    await context.close();
  }
});

test("a housemate renaming a planned recipe shows the new name on an open calendar", async () => {
  const recipeId = await seedRecipe(stack.userIds.a, "realtime-gepland-recept");
  const planned = await callMutation(pageA, stack.baseURL, "calendar.createItem", {
    date: dateKey(new Date()),
    slot: "Dinner",
    itemType: "recipe",
    recipeId,
  });

  expect(planned.ok).toBe(true);
  const { context, page } = await openAs("/calendar", ["recipes.onUpdated"]);

  try {
    await expect(page.getByText("realtime-gepland-recept").first()).toBeVisible();

    const recipe = (await readRecipe(stack.baseURL, stack.cookies.b, recipeId))!;
    const renamed = await callMutation(pageB, stack.baseURL, "recipes.update", {
      id: recipeId,
      version: recipe.version,
      data: { name: "realtime-hernoemd-recept" },
    });

    expect(renamed.ok).toBe(true);
    await expect(page.getByText("realtime-hernoemd-recept").first()).toBeVisible();
    await expect(page.getByText("realtime-gepland-recept")).toHaveCount(0);
  } finally {
    await context.close();
    await removePlans(stack.baseURL, stack.cookies.a, (plan) => plan.recipeId === recipeId);
  }
});

/** The recipe page's Add to Groceries panel. */
const addToGroceries = (page: Page) => page.getByRole("dialog", { name: "Add to Groceries" });

async function openAddToGroceries(page: Page) {
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(addToGroceries(page)).toBeVisible();
}

test("a housemate's grocery marks a kept line on the list in Add to Groceries on a recipe", async () => {
  const recipeId = await seedRecipe(stack.userIds.a, "realtime-boodschappen-recept", [
    "realtime-azijn",
  ]);

  expect(
    (await callMutation(pageA, stack.baseURL, "pantry.add", { name: "realtime-azijn" })).ok
  ).toBe(true);
  const { context, page } = await openAs(`/recipes/${recipeId}`, ["groceries.onCreated"], {
    then: openAddToGroceries,
  });

  try {
    const held = addToGroceries(page).getByTestId("pantry-section");

    await expect(held.getByRole("checkbox", { name: "realtime-azijn" })).toBeVisible();
    await expect(held.getByTestId("on-the-list")).toHaveCount(0);

    const created = await callMutation(pageB, stack.baseURL, "groceries.create", [
      { name: "realtime-azijn", amount: null, unit: null, isDone: false },
    ]);

    expect(created.ok).toBe(true);
    await expect(held.getByTestId("on-the-list")).toHaveCount(1);
  } finally {
    await context.close();
  }
});

test("a housemate's Pantry add while Add to Groceries is closed shows when it opens again", async () => {
  const recipeId = await seedRecipe(stack.userIds.a, "realtime-olijfolie-recept", [
    "realtime-olijfolie",
  ]);
  const { context, page } = await openAs(`/recipes/${recipeId}`, ["pantry.onAdded"], {
    then: openAddToGroceries,
  });
  const line = (section: string) =>
    addToGroceries(page).getByTestId(section).getByRole("checkbox", { name: "realtime-olijfolie" });

  try {
    await expect(line("to-buy-section")).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(addToGroceries(page)).toHaveCount(0);

    const kept = await callMutation(pageB, stack.baseURL, "pantry.add", {
      name: "realtime-olijfolie",
    });

    expect(kept.ok).toBe(true);
    await openAddToGroceries(page);
    await expect(line("pantry-section")).toBeVisible();
    await expect(line("pantry-section")).not.toBeChecked();
    await expect(line("to-buy-section")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("a housemate's Pantry add while the Library's Add to Groceries is away shows on return", async () => {
  const name = "realtime-roomboter-recept";
  const recipeId = await seedRecipe(stack.userIds.a, name, ["realtime-roomboter"]);
  // A phone: a card's actions open with a swipe.
  const { context, page } = await openAs("/", ["pantry.onAdded"], {
    options: { hasTouch: true, viewport: { width: 390, height: 1600 } },
  });
  const card = page.locator("[data-recipe-card]").filter({ hasText: name });
  const line = (section: string) =>
    addToGroceries(page).getByTestId(section).getByRole("checkbox", { name: "realtime-roomboter" });
  const openFromCard = async () => {
    await swipeOpenTo(page, card, "View groceries");
    await expect(addToGroceries(page)).toBeVisible();
  };

  try {
    await openFromCard();
    await expect(line("to-buy-section")).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(addToGroceries(page)).toHaveCount(0);
    // Past the tick in which a read forgets what kept it current, with the Library still mounted.
    await delay(500);

    await card.getByText(name).first().click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}`));
    await expect(page.getByRole("heading", { name })).toBeVisible();

    const kept = await callMutation(pageB, stack.baseURL, "pantry.add", {
      name: "realtime-roomboter",
    });

    expect(kept.ok).toBe(true);
    await expect
      .poll(async () =>
        (await callQuery<Array<{ name: string }>>(pageB, stack.baseURL, "pantry.entries")).map(
          (food) => food.name
        )
      )
      .toContain("realtime-roomboter");

    await page.goBack();
    await expect(card).toBeVisible();
    await openFromCard();
    await expect(line("pantry-section")).toBeVisible();
    await expect(line("pantry-section")).not.toBeChecked();
    await expect(line("to-buy-section")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("a browser back from a network gap gets what it missed through Resume, before Recovery's refetch answers", async () => {
  const frames = recordFrames(pageB);
  const before = await socketLedger(pageB);
  let releaseRefetch!: () => void;
  const refetchHeld = new Promise<void>((resolve) => {
    releaseRefetch = resolve;
  });
  const holdsRefetch = (url: URL) => url.pathname.includes("groceries.list");

  // Recovery's refetch is held until the row is on screen: if the row shows,
  // it came through the socket, not the list.
  await pageB.route(holdsRefetch, async (route) => {
    await refetchHeld;

    // The query client cancels a held refetch when it issues the next one;
    // a request that is gone by the time it is released is not a failure.
    await route.continue().catch(() => undefined);
  });

  try {
    // Chromium's offline emulation refuses new connections but leaves an open
    // socket be, so the gap is the two together: no network, and the socket gone.
    await contextB.setOffline(true);
    await dropSocket(pageB);
    await expect
      .poll(() => closeCodes(pageB).then((codes) => codes.length))
      .toBeGreaterThan(before.closes.length);

    await addGrocery(pageA, "tunnel-appel");
    await delay(5_000);

    await contextB.setOffline(false);
    await waitForSocket(pageB, before.opens + 1);
    await expect(rowFor(pageB, "tunnel-appel")).toBeVisible({ timeout: 30_000 });
  } finally {
    releaseRefetch();
    frames.stop();
    await pageB.unroute(holdsRefetch);
  }

  // The link resent the cursor, and the missed event — that row, by id —
  // rode the new socket.
  const missed = (await readGrocery(stack, "tunnel-appel"))!;
  const resubscribed = frames.frames.filter(
    (frame) =>
      frame.direction === "sent" &&
      frame.payload.includes("groceries.onCreated") &&
      frame.payload.includes("lastEventId")
  );
  const resumed = frames.frames.find(
    (frame) => frame.direction === "received" && frame.payload.includes(missed.id)
  );

  expect(resubscribed.length).toBeGreaterThan(0);
  expect(resumed).toBeDefined();
  expect(resumed!.socket).toBe(frames.sockets);
});

test("the server's Valkey connection count does not depend on how many browsers are open", async () => {
  const withTwo = await settledValkeyClientCount();
  const extra: BrowserContext[] = [];

  try {
    for (let index = 0; index < 5; index += 1) {
      const context = await stack.newContext("b");
      const page = await context.newPage();

      extra.push(context);
      await openGroceries(page);
      await waitForSocket(page, 1);
    }

    expect(await settledValkeyClientCount()).toBe(withTwo);
  } finally {
    await Promise.all(extra.map((context) => context.close()));
  }

  // The Resume Buffer behind the household's grocery channel lives a day at most.
  const ttl = Number(
    await stack.server.valkeyCli("ttl", `norish:stream:grocery:household:${household.id}:created`)
  );

  expect(ttl).toBeGreaterThan(0);
  expect(ttl).toBeLessThanOrEqual(RESUME_TTL_SECONDS);
});

test("a foreign Origin is refused, an absent one is accepted, and no session closes with 4401", async () => {
  await expect(
    rawSocket(stack, { origin: "https://evil.example", ...sessionHeaders(stack, "b") })
  ).rejects.toThrow(/403/);

  const accepted = await rawSocket(stack, sessionHeaders(stack, "b"));

  accepted.socket.close(1000);
  expect((await accepted.closed).code).toBe(1000);

  const anonymous = await rawSocket(stack, {});

  expect(await anonymous.closed).toEqual({ code: 4401, reason: "Unauthorized" });
});

const groceryList = (response: Response) =>
  response.url().includes("groceries.list") && response.ok();

test("both browsers converge when Valkey does not answer a restarting subscription in time", async () => {
  const refetched = [pageA, pageB].map((page) =>
    page.waitForResponse(groceryList, { timeout: 30_000 })
  );

  // Each restarted subscription then misses the household cache and writes it, which the pause
  // holds past the command timeout; killing the hub's connection ends every subscription Lagged.
  await stack.server.valkeyCli(
    "del",
    ...[stack.userIds.a, stack.userIds.b].map((id) => `norish:cache:household:user:${id}`)
  );
  stack.server.clearLogs();
  await stack.server.valkeyCli("client", "pause", "8000", "write");
  await stack.server.valkeyCli("client", "kill", "type", "pubsub");

  await expect.poll(() => serverLogged(["realtime.reconnected"]), { timeout: 30_000 }).toBe(true);
  await Promise.all(refetched);

  await addGrocery(pageA, "na-valkey-pauze");
  await expect(rowFor(pageB, "na-valkey-pauze")).toBeVisible({ timeout: 30_000 });
});

test("a Valkey restart is logged once and both browsers converge afterwards", async () => {
  const refetched = [pageA, pageB].map((page) =>
    page.waitForResponse(groceryList, { timeout: 30_000 })
  );

  stack.server.clearLogs();
  await stack.server.restartValkey();

  await expect.poll(() => serverLogged(["realtime.reconnected"]), { timeout: 30_000 }).toBe(true);
  // Every open subscription of both users ended Lagged with the one reason ...
  const laggedFor = (userId: string) =>
    stack.server
      .logs()
      .filter(
        (line) =>
          line.includes("Realtime subscription lagged") &&
          line.includes('"reason":"valkey-reconnect"') &&
          line.includes(userId)
      ).length;

  for (const userId of [stack.userIds.a, stack.userIds.b]) {
    await expect
      .poll(() => laggedFor(userId), { timeout: 30_000 })
      .toBeGreaterThanOrEqual(GROCERY_SUBSCRIPTIONS);
  }
  // ... and both browsers refetched the list.
  await Promise.all(refetched);

  await addGrocery(pageA, "na-valkey-herstart");
  await expect(rowFor(pageB, "na-valkey-herstart")).toBeVisible({ timeout: 30_000 });
});

test("a restart closes every socket with 1012 within seconds, and clients reconnect", async () => {
  const raw = await Promise.all(
    Array.from({ length: RAW_SOCKETS_AT_SHUTDOWN }, () =>
      rawSocket(stack, sessionHeaders(stack, "b"))
    )
  );
  const ledgerA = await socketLedger(pageA);
  const ledgerB = await socketLedger(pageB);

  const startedAt = Date.now();

  stack.server.clearLogs();
  await stack.server.stopServer();
  const shutdownMs = Date.now() - startedAt;

  // Right after the Valkey restart above, so no step waits on a connection the
  // restart left half-open.
  expect(stack.server.logs().filter((line) => line.includes("Shutdown step is slow"))).toEqual([]);

  const closes = await Promise.all(raw.map((socket) => socket.closed));

  expect(closes.map((close) => close.code)).toEqual(
    Array.from({ length: RAW_SOCKETS_AT_SHUTDOWN }, () => 1012)
  );
  expect(shutdownMs).toBeLessThan(SHUTDOWN_BUDGET_MS);

  await stack.server.startServer();

  await expect.poll(() => closeCodes(pageA)).toContain(1012);
  await expect.poll(() => closeCodes(pageB)).toContain(1012);
  await waitForSocket(pageA, ledgerA.opens + 1, 60_000);
  await waitForSocket(pageB, ledgerB.opens + 1, 60_000);

  await addGrocery(pageA, "na-server-herstart");
  await expect(rowFor(pageB, "na-server-herstart")).toBeVisible({ timeout: 30_000 });
});

test("a removed browser holds none of the former household's groceries or plan, shown or saved", async () => {
  const saved = async (fragment: string) =>
    JSON.stringify(await readOfflineStore(pageB, "keyval")).includes(fragment);
  const plan = "realtime-oud-plan";
  const grocery = "realtime-oude-boodschap";
  const planned = await callMutation(pageA, stack.baseURL, "calendar.createItem", {
    date: dateKey(new Date()),
    slot: "Dinner",
    itemType: "note",
    title: plan,
  });

  expect(planned.ok).toBe(true);
  await addGrocery(pageA, grocery);
  // B reads the plan in a tab it then closes: only B's saved copy still holds it.
  const calendar = await contextB.newPage();

  try {
    await calendar.goto("/calendar");
    await expect(calendar.getByText(plan).first()).toBeVisible();
    // The plan shows in the server's first frame, before this tab can save it; closed sooner, it never does.
    await expect.poll(() => saved(plan), { timeout: 30_000 }).toBe(true);
  } finally {
    await calendar.close();
  }
  await expect(rowFor(pageB, grocery)).toBeVisible();
  await expect.poll(() => saved(grocery), { timeout: 30_000 }).toBe(true);

  try {
    // A kick is made at the member's version, as the household card sends it.
    const { household: read } = await callQuery<{
      household: { users: { id: string; version: number }[] };
    }>(pageA, stack.baseURL, "households.get");
    const member = read.users.find((user) => user.id === stack.userIds.b)!;
    const removed = await callMutation(pageA, stack.baseURL, "households.kick", {
      householdId: household.id,
      userId: stack.userIds.b,
      version: member.version,
    });

    expect(removed.ok).toBe(true);
    await expect
      .poll(() => readHousehold(stack, "b").then((row) => row?.id))
      .not.toBe(household.id);

    await expect(rowFor(pageB, grocery)).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(() => saved(plan), { timeout: 30_000 }).toBe(false);
    await expect.poll(() => saved(grocery), { timeout: 30_000 }).toBe(false);

    const after = await contextB.newPage();

    try {
      await after.goto("/calendar");
      // The skeleton shows no plan either: absence counts only once the days are read.
      await expect(after.locator("[data-day-key]").first()).toBeVisible();
      await expect(after.locator("[data-calendar-skeleton]")).toHaveCount(0);
      await expect(after.getByText(plan)).toHaveCount(0);
    } finally {
      await after.close();
    }
  } finally {
    await removePlans(stack.baseURL, stack.cookies.a, (row) => row.title === plan);
  }
});

test("a revoked session ends at the sign-in page, not in a reconnect loop", async () => {
  await revokeSessions(stack, "b");
  // Only the next reconnect presents the cookie and is told 4401; a data request told 401 may
  // send the page to sign-in first, leaving nothing to drop.
  await dropSocket(pageB).catch((error: unknown) => {
    if (!String(error).includes("Execution context was destroyed")) throw error;
  });

  await expect(pageB).toHaveURL(/\/login\?callbackUrl=%2Fgroceries/, { timeout: 30_000 });

  // Either path ends here: at most one 4401, then no new socket and no further close.
  const atSignIn = await socketLedger(pageB);

  await delay(5_000);

  const later = await socketLedger(pageB);

  expect(later.closes.filter((close) => close.code === 4401).length).toBeLessThanOrEqual(1);
  expect(later.opens).toBe(atSignIn.opens);
  expect(later.closes.length).toBe(atSignIn.closes.length);
});
