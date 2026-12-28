/**
 * Backend-down browser suite (ADR-0009): production build, installed service
 * worker, real IndexedDB and Cache Storage, with the backend genuinely
 * stopped for the offline phases. Serial by design — the tests share one
 * browser context (one origin profile) and one server lifecycle.
 */
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { Page } from "@playwright/test";
import type { AddressInfo } from "node:net";

import type { OfflineHarness } from "./fixture";
import { readDevicePreferences, setDevicePreferences } from "../harness/device-preferences";
import { readOfflineStore } from "../harness/offline-store";
import { addTypedToPantry, openAddToPantry, tomorrowHere, typeExpiryDate } from "../harness/pantry";
import { callTrpc } from "../harness/trpc";
import {
  expect,
  persistedReadsHold,
  readOutbox,
  SEEDED_COOKBOOK_ID,
  SEEDED_COOKBOOK_TITLE,
  SEEDED_GROCERY_NAME,
  SEEDED_NOTE_TITLE,
  SEEDED_PANTRY_FOOD,
  SEEDED_RECIPE_ID,
  SEEDED_RECIPE_IMAGE,
  SEEDED_RECIPE_LINE,
  SEEDED_RECIPE_NAME,
  test,
  UNWARMED_RECIPE_ID,
} from "./fixture";

test.describe.configure({ mode: "serial" });

let offline: OfflineHarness;
let page: Page;

/**
 * A ticked row folds into its section's done row, which is closed on every
 * load; open every closed one so a done row can be looked at.
 */
async function openDoneRows(target: Page): Promise<void> {
  await expect(target.getByTestId("done-heading").first()).toBeVisible();
  for (const doneRow of await target
    .locator('[data-testid="done-heading"][data-state="closed"]')
    .all()) {
    await doneRow.getByRole("button").first().click();
  }
  await expect(target.locator('[data-testid="done-heading"][data-state="closed"]')).toHaveCount(0);
}

/** Whether the saved copy of the reads holds `name` ticked: saves are throttled behind the Outbox. */
async function persistedGroceryDone(target: Page, name: string): Promise<boolean> {
  const found = (value: unknown): boolean =>
    Array.isArray(value)
      ? value.some(found)
      : value !== null &&
        typeof value === "object" &&
        (((value as { name?: unknown }).name === name &&
          (value as { isDone?: unknown }).isDone === true) ||
          Object.values(value).some(found));

  return found(await readOfflineStore(target, "keyval"));
}

async function addGroceryViaUi(target: Page, name: string) {
  await target.getByRole("button", { name: "Add Item" }).click();
  await target.getByPlaceholder("e.g., 2 lbs chicken breast").fill(name);
  await target.getByRole("button", { name: "Add", exact: true }).click();
  await expect(target.getByText(name).first()).toBeVisible();
}

test.beforeAll(async ({ offlineHarness }) => {
  offline = offlineHarness;
  page = offline.page;
});

// eslint-disable-next-line sonarjs/assertions-in-tests -- the expect.poll below asserts the warm image landed
test("a Live visit installs the app shell and warms the Warm Set", async () => {
  // /settings is deliberately NOT a Warm Set surface: every later offline
  // navigation below is a genuinely unseen route in this browser profile.
  await page.goto("/settings/account");

  await page.waitForFunction(() => navigator.serviceWorker?.controller != null, undefined, {
    timeout: 60_000,
  });

  // The Cache Warmer runs on the first Live render; the warmed recipe's
  // primary image landing in the bounded image cache marks completion.
  await expect
    .poll(
      () =>
        page.evaluate(async (imageUrl) => {
          const cache = await caches.open("norish-images");

          return (await cache.match(imageUrl)) !== undefined;
        }, SEEDED_RECIPE_IMAGE),
      { timeout: 60_000 }
    )
    .toBe(true);
  // Reads save on a throttle after the warm; going offline before then finds no saved copy.
  await expect.poll(() => persistedReadsHold(page, SEEDED_RECIPE_NAME)).toBe(true);
});

test("a picture on another site loads past the service worker", async () => {
  const otherSite = createServer((_, response) => {
    response.writeHead(200, { "Content-Type": "image/svg+xml" });
    response.end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
  });

  await new Promise<void>((resolve) => otherSite.listen(0, "127.0.0.1", resolve));

  try {
    const { port } = otherSite.address() as AddressInfo;
    const outcome = await page.evaluate(
      (src) =>
        new Promise<string>((resolve) => {
          const image = new Image();

          image.onload = () => resolve("loaded");
          image.onerror = () => resolve("failed");
          image.src = src;
        }),
      `http://127.0.0.1:${port}/me.svg`
    );

    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    expect(outcome).toBe("loaded");
  } finally {
    otherSite.close();
  }
});

test("backend-down unseen navigation boots every Warm Set surface", async () => {
  await offline.transition("stopped");

  // Dashboard.
  await page.goto("/");
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(SEEDED_NOTE_TITLE).first()).toBeVisible();

  // Warmed recipe detail, with its primary image served from Cache Storage.
  await page.goto(`/recipes/${SEEDED_RECIPE_ID}`);
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
  const image = page.locator(`img[src*="${SEEDED_RECIPE_ID}"]`).filter({ visible: true }).first();

  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate(
        (el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0
      )
    )
    .toBe(true);

  // Groceries and calendar.
  await page.goto("/groceries");
  await expect(page.getByText(SEEDED_GROCERY_NAME).first()).toBeVisible();
  await page.goto("/calendar");
  await expect(page.getByText(SEEDED_NOTE_TITLE).first()).toBeVisible();

  // A cookbook, with the members it held under the page's default filters.
  await page.goto(`/cookbooks/${SEEDED_COOKBOOK_ID}`);
  await expect(page.getByRole("heading", { name: SEEDED_COOKBOOK_TITLE })).toBeVisible();
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();

  // Unwarmed recipe id and unsupported route: the explicit unavailable state.
  await page.goto(`/recipes/${UNWARMED_RECIPE_ID}`);
  await expect(page.getByTestId("offline-unavailable")).toBeVisible();
  await page.goto("/import");
  await expect(page.getByTestId("offline-unavailable")).toBeVisible();

  // Do not hand the next serial scenario an OfflineUnavailable page: when it
  // restores Live, that component intentionally reloads its own URL and can
  // race the next scenario's navigation. Park on a cached Warm Set surface.
  await page.goto("/");
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
});

test("the Dish Colour tint is present while Offline (ADR-0023)", async () => {
  // Still backend-down from the previous scenario. The colour travelled
  // with the warmed recipe data, so the page tints before — and without —
  // any network.
  await page.goto(`/recipes/${SEEDED_RECIPE_ID}`);
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();

  const scope = page.locator("[data-dish-tint]");

  await expect(scope).toHaveCount(1);
  await expect(scope).toHaveAttribute("style", /--dish-h/);
});

test("a reader who declined the tint never renders a tinted frame offline", async () => {
  // The choice is made on another desktop; this browser's copy of the
  // profile learns it on its next Live visit.
  await offline.transition("live");
  await setDevicePreferences(offline.baseURL, await offline.context.cookies(), "desktop", {
    recipePageColor: "theme",
  });
  await page.goto("/");
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
  await expect
    .poll(() => persistedReadsHold(page, '"recipePageColor":"theme"'), { timeout: 15_000 })
    .toBe(true);
  await offline.transition("stopped");

  // The observer records the tint attribute ever attaching, so a
  // tinted-then-corrected frame fails this test even though the corrected
  // state would look right.
  await offline.context.addInitScript(() => {
    (window as unknown as { __dishTintSeen: boolean }).__dishTintSeen = false;
    const record = () => {
      (window as unknown as { __dishTintSeen: boolean }).__dishTintSeen ||=
        document.querySelector("[data-dish-tint]") != null;
    };

    // The document itself: an init script runs before <html> exists.
    new MutationObserver(record).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-dish-tint"],
    });
  });

  await page.goto(`/recipes/${SEEDED_RECIPE_ID}`);
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
  await expect(page.locator("[data-dish-tint]")).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { __dishTintSeen: boolean }).__dishTintSeen)
  ).toBe(false);

  // A second document load through the bootstrap surface behaves the same.
  await page.goto("/");
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
  await page.goto(`/recipes/${SEEDED_RECIPE_ID}`);
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
  await expect(page.locator("[data-dish-tint]")).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { __dishTintSeen: boolean }).__dishTintSeen)
  ).toBe(false);

  // Hand the next scenario a cached surface to start from.
  await page.goto("/");
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
});

test("a hanging network observes the Reachability Deadline (ADR-0013)", async () => {
  // Before the deadline handler, this scenario hung on whatever was on screen
  // indefinitely: NetworkFirst had no timeout for documents and the fallback
  // only fired on a network *error*, which a crawling network never raises.
  //
  // Cache one real document under service-worker control first: the suite's
  // initial Live visit predates the worker claiming the page, so the pages
  // cache is still empty.
  await offline.transition("live");
  await page.goto("/settings/account");
  await offline.transition("unresponsive");

  // An uncached route must fail over to the offline shell at the deadline.
  let startedAt = Date.now();

  await page.goto("/import");
  await expect(page.getByTestId("offline-unavailable")).toBeVisible();
  expect(Date.now() - startedAt).toBeLessThan(20_000);

  // A route visited while Live serves its cached document at the deadline
  // instead of the shell.
  startedAt = Date.now();
  await page.goto("/settings/account");
  expect(Date.now() - startedAt).toBeLessThan(20_000);
  await expect(page.getByTestId("offline-unavailable")).not.toBeVisible();

  await offline.transition("stopped");

  // Park on a Warm Set surface so no auto-reload candidate is mounted when a
  // later test brings the backend back.
  await page.goto("/");
});

test("the Offline-unavailable card reloads its page once when Live returns", async () => {
  // Parked on an unwarmed recipe with the backend down…
  await page.goto(`/recipes/${UNWARMED_RECIPE_ID}`);
  await expect(page.getByTestId("offline-unavailable")).toBeVisible();

  // …the backend returning must resolve the dead end without any user action:
  // the card reloads the originally requested URL once. The id is not seeded,
  // so the Live render is the recipe's not-found state — what matters is that
  // the offline card is gone without a manual reload.
  await offline.transition("live");
  await expect(page.getByTestId("offline-unavailable")).toBeHidden({ timeout: 90_000 });

  // The reload spent its once-per-path shot and recorded it.
  await expect
    .poll(() =>
      page.evaluate(
        (id) => sessionStorage.getItem(`norish.offline-unavailable.reloaded:/recipes/${id}`),
        UNWARMED_RECIPE_ID
      )
    )
    .toBe("1");

  await offline.transition("stopped");
});

test("an offline grocery toggle survives navigation and a document cold launch", async () => {
  // Visit /groceries once while Live first. That is what a real user does, and
  // it is what gives this test teeth: the page's own query batch is a
  // same-origin GET, so any HTTP-level cache the worker keeps now holds a
  // pre-toggle copy of it, ready to answer the next Offline refetch with a
  // stale success. See ADR-0006.
  await offline.transition("live");
  await page.goto("/groceries");
  await expect(page.getByText(SEEDED_GROCERY_NAME).first()).toBeVisible();
  await offline.transition("stopped");

  await page.goto("/groceries");
  const groceryCheckbox = page.getByRole("checkbox", { name: SEEDED_GROCERY_NAME });

  await expect(groceryCheckbox).not.toBeChecked();
  await groceryCheckbox.press("Space");
  // A ticked row folds into its section's done row, closed on every load;
  // open it to look at the row.
  await openDoneRows(page);
  await expect(page.getByRole("checkbox", { name: SEEDED_GROCERY_NAME })).toBeChecked();
  await expect.poll(() => readOutbox(page)).toHaveLength(1);
  // A load before the throttled save lands would read the pre-tick copy.
  await expect.poll(() => persistedGroceryDone(page, SEEDED_GROCERY_NAME)).toBe(true);

  await page.goto("/calendar");
  await page.goto("/groceries");
  await openDoneRows(page);
  await expect(page.getByRole("checkbox", { name: SEEDED_GROCERY_NAME })).toBeChecked();

  await page.reload();
  await openDoneRows(page);
  await expect(page.getByRole("checkbox", { name: SEEDED_GROCERY_NAME })).toBeChecked();

  const [entry] = await readOutbox(page);

  expect(entry?.path).toBe("groceries.toggle");
  expect(entry?.status).toBe("pending");
});

test("no Offline API read is answered from a stale cache", async () => {
  // The cause behind the test above, asserted deterministically: whether the
  // revert reproduces through the UI depends on which query batch URLs the
  // worker happens to hold, which is why the suite missed it for so long.
  //
  // Offline reads come from the persisted query cache (ADR-0001). An HTTP-level
  // copy of the same responses is both a second source of truth and a liar: it
  // turns a failed Offline refetch into a *success* carrying pre-mutation data,
  // and it would answer the connectivity probe with a cached 200. With the
  // backend down, no API GET may be answered by anything.
  const { cachedApiUrls, otherCachedEntries, answered } = await page.evaluate(async () => {
    const cachedApiUrls: string[] = [];
    let otherCachedEntries = 0;

    for (const name of await caches.keys()) {
      const cache = await caches.open(name);

      for (const request of await cache.keys()) {
        if (new URL(request.url).pathname.startsWith("/api/")) {
          cachedApiUrls.push(request.url);
        } else {
          otherCachedEntries += 1;
        }
      }
    }

    const outcomes = await Promise.all(
      cachedApiUrls.map(async (url) => {
        try {
          const response = await fetch(url);

          return `${new URL(url).pathname} answered ${response.status}`;
        } catch {
          return null;
        }
      })
    );

    return {
      cachedApiUrls,
      otherCachedEntries,
      answered: outcomes.filter((outcome) => outcome !== null),
    };
  });

  // Arming check: an empty API set only means something if the worker is
  // caching at all. Without this, a change that stopped the suite exercising
  // the worker would leave the assertion below passing on nothing.
  expect(otherCachedEntries).toBeGreaterThan(0);
  expect(cachedApiUrls).toEqual([]);
  expect(answered).toEqual([]);
});

test("an offline grocery add is durably queued for its owner", async () => {
  await page.goto("/groceries");
  await addGroceryViaUi(page, "E2E Dormant Milk");

  await expect.poll(() => readOutbox(page)).toHaveLength(2);
  const entry = (await readOutbox(page)).find(({ path }) => path === "groceries.create");

  expect(entry?.path).toBe("groceries.create");
  expect(entry?.status).toBe("pending");
});

test("a bypassed identity change isolates the incoming account and keeps the queue dormant", async () => {
  await offline.selectIdentity("b");
  await offline.transition("live");

  await page.goto("/groceries");

  // B's session boots the app Live (fresh account, so the page itself may
  // stay in its empty/loading state) and none of A's data is visible — not
  // the seeded grocery, not the queued one.
  await expect(page.getByRole("button", { name: "Open user menu" })).toBeVisible();
  await expect(page.getByText(SEEDED_GROCERY_NAME)).toHaveCount(0);
  await expect(page.getByText("E2E Dormant Milk")).toHaveCount(0);

  // A's entries are retained dormant under A — never replayed as B.
  const entries = await readOutbox(page);

  expect(entries).toHaveLength(2);
  expect(entries.map(({ path }) => path)).toEqual(["groceries.toggle", "groceries.create"]);
});

test("the dormant queue replays only once its owner signs in again", async () => {
  await offline.selectIdentity("a");
  await page.goto("/groceries");

  // Reconnect sequence as A: the dormant create drains from the queue…
  await expect.poll(() => readOutbox(page), { timeout: 30_000 }).toHaveLength(0);

  // …and landed on the server, not just in optimistic state: a fresh load
  // shows it from server truth.
  await page.reload();
  await expect(page.getByText("E2E Dormant Milk").first()).toBeVisible();
  // Same for the queued toggle: the row is done because the server says so, so
  // the Offline check-off survived the whole round trip and applied once.
  await openDoneRows(page);
  await expect(page.getByRole("checkbox", { name: SEEDED_GROCERY_NAME })).toBeChecked();
});

test("a clear and its Undo made offline replay in order", async () => {
  await offline.transition("stopped");
  await page.goto("/groceries");
  await expect(page.getByText("E2E Dormant Milk").first()).toBeVisible();
  await page.getByRole("button", { name: "View Mode" }).click();
  await page.getByRole("menuitem", { name: "Clear list" }).click();
  await expect(page.getByText("E2E Dormant Milk")).toHaveCount(0);
  await page.locator("[data-action-toast]").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("E2E Dormant Milk").first()).toBeVisible();
  await expect
    .poll(async () => (await readOutbox(page)).map(({ path }) => path))
    .toEqual(["groceries.clear", "groceries.undoClear"]);

  await offline.transition("live");
  await page.goto("/groceries");
  await expect.poll(() => readOutbox(page), { timeout: 30_000 }).toHaveLength(0);
  await page.reload();
  await expect(page.getByText("E2E Dormant Milk").first()).toBeVisible();
  await openDoneRows(page);
  await expect(page.getByRole("checkbox", { name: SEEDED_GROCERY_NAME })).toBeChecked();
});

test("a recipe page the service worker kept is gone once another account signs in", async () => {
  // A full load of a recipe page carries the recipe, and the worker keeps the document.
  const keptRecipePage = () =>
    page.evaluate(
      async ({ path, name }) => {
        const kept = await (await caches.open("pages")).match(path);

        return kept ? (await kept.text()).includes(name) : false;
      },
      { path: `/recipes/${SEEDED_RECIPE_ID}`, name: SEEDED_RECIPE_NAME }
    );

  await page.goto(`/recipes/${SEEDED_RECIPE_ID}`);
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
  await expect.poll(keptRecipePage).toBe(true);

  await offline.selectIdentity("b");
  await page.goto("/groceries");
  await expect(page.getByRole("button", { name: "Open user menu" })).toBeVisible();
  await expect.poll(keptRecipePage).toBe(false);

  // Back to A for the tests after this one.
  await offline.selectIdentity("a");
  await page.goto("/groceries");
  await expect(page.getByRole("button", { name: "Open user menu" })).toBeVisible();
});

test("a link copied while the backend is down is offered, and Import is Queued", async () => {
  // Chromium hands the clipboard over without a gesture once allowed; the
  // link is copied from inside the page and the focus event is the return.
  await offline.context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/groceries");
  await expect(page.getByRole("button", { name: "Add Item" })).toBeVisible();
  await offline.transition("stopped");

  await page.evaluate(async (text) => {
    await navigator.clipboard.writeText(text);
    window.dispatchEvent(new Event("focus"));
  }, "https://norish-test.invalid/recipes/offline-soup");

  const ask = page.getByText("Import a recipe from the link you copied?");

  await expect(ask).toBeVisible();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(ask).toBeHidden();

  // Queued, not lost: the import sits in the Outbox for its owner…
  await expect.poll(() => readOutbox(page)).toHaveLength(1);
  expect((await readOutbox(page))[0]).toMatchObject({
    path: "recipes.importFromUrl",
    status: "pending",
  });

  // …and drains once the server is back, leaving the queue as it was found.
  await offline.transition("live");
  await page.goto("/");
  await expect.poll(() => readOutbox(page), { timeout: 30_000 }).toHaveLength(0);
});

test("the Pantry boots from a cold offline start, and Put on the list is Queued", async () => {
  // The account switch above dropped A's saved reads: wait for the Live re-warm to save what the
  // offline scenarios below read, the Pantry, the list and the warmed recipe.
  await expect
    .poll(() =>
      persistedReadsHold(page, SEEDED_PANTRY_FOOD, SEEDED_GROCERY_NAME, SEEDED_RECIPE_LINE)
    )
    .toBe(true);
  await offline.transition("stopped");

  // An address never visited in this profile: the offline shell boots it.
  await page.goto("/groceries/pantry");
  const row = page.locator(`[data-pantry-ingredient="${SEEDED_PANTRY_FOOD}"]`);

  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Add to groceries" }).click();
  // The kept food is handled on this screen before the server has heard of it.
  await expect(row.getByTestId("on-the-list")).toBeVisible();
  await expect.poll(() => readOutbox(page)).toHaveLength(1);
  expect((await readOutbox(page))[0]).toMatchObject({
    path: "groceries.create",
    status: "pending",
  });

  // Drained once the server is back, leaving the queue as it was found.
  await offline.transition("live");
  await page.goto("/");
  await expect.poll(() => readOutbox(page), { timeout: 30_000 }).toHaveLength(0);
});

test("offline, typed foods and Add to pantry join the Pantry queued, and sync when back", async () => {
  await offline.transition("stopped");
  await page.goto("/groceries/pantry");

  // The pantry panel needs only the cached Pantry and groceries, so a row opens offline.
  const honey = page.locator(`[data-pantry-ingredient="${SEEDED_PANTRY_FOOD}"]`);

  await expect(honey).toBeVisible();
  await honey.getByRole("button", { name: SEEDED_PANTRY_FOOD, exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: SEEDED_PANTRY_FOOD }).getByTestId("pantry-food-keep")
  ).toContainText("In your pantry");
  await page.getByRole("button", { name: "Close panel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Typed text joins the Pantry at once and is resolved once synced.
  await addTypedToPantry(page, "warm set oats");
  await expect(page.locator('[data-pantry-ingredient="warm set oats"]')).toBeVisible();
  // Queued before anything navigates, or the navigation can abort the add.
  await expect
    .poll(async () => (await readOutbox(page)).map(({ path }) => path))
    .toEqual(["pantry.addFood"]);

  // A text of two foods is neither until the server splits it, so it opens nothing meanwhile.
  await addTypedToPantry(page, "warm set rye, warm set spelt");
  const both = page.locator('[data-pantry-ingredient="warm set rye and warm set spelt"]');

  await expect(both).toBeVisible();
  await expect(both.getByRole("button", { name: /^warm set rye/ })).toHaveCount(0);
  await expect
    .poll(async () => (await readOutbox(page)).map(({ path }) => path))
    .toEqual(["pantry.addFood", "pantry.addFood"]);

  // Add to pantry, while adding the warmed recipe: the line moves under In your pantry.
  await page.goto(`/recipes/${SEEDED_RECIPE_ID}`);
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  const panel = page.getByRole("dialog", { name: "Add to Groceries" });

  await panel.getByRole("button", { name: "Add to pantry", exact: true }).click();
  await expect(
    panel.getByTestId("pantry-section").getByRole("checkbox", { name: SEEDED_RECIPE_LINE })
  ).not.toBeChecked();
  await expect
    .poll(async () => (await readOutbox(page)).map(({ path }) => path))
    .toEqual(["pantry.addFood", "pantry.addFood", "pantry.addFood"]);

  // Unsynced, a row of one food already opens its panel.
  await page.goto("/groceries/pantry");
  for (const name of ["warm set oats", SEEDED_RECIPE_LINE]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await page.getByRole("button", { name: "Close panel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

  // All reach the server once it is back, and the rows open, each of the two foods its own.
  await offline.transition("live");
  await page.goto("/");
  await expect.poll(() => readOutbox(page), { timeout: 30_000 }).toHaveLength(0);
  await page.goto("/groceries/pantry");
  await expect(both).toHaveCount(0);
  for (const name of ["warm set oats", "warm set rye", "warm set spelt"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await page.getByRole("button", { name: "Close panel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect(page.getByRole("button", { name: SEEDED_RECIPE_LINE, exact: true })).toBeVisible();
});

test("offline, Remove from the Pantry and Save leaves it at once, and syncs when back", async () => {
  const name = "warm set oats";
  const serverNames = async () =>
    (
      await callTrpc<{ name: string }[]>(
        offline.baseURL,
        await offline.context.cookies(),
        "pantry.entries"
      )
    ).map((food) => food.name);

  expect(await serverNames()).toContain(name);
  await offline.transition("stopped");
  await page.goto("/groceries/pantry");
  await page.getByRole("button", { name, exact: true }).click();
  const panel = page.getByRole("dialog", { name });

  await panel.getByTestId("pantry-food-keep").getByRole("button", { name: "Remove" }).click();
  await panel.getByTestId("pantry-food-save").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(`[data-pantry-ingredient="${name}"]`)).toHaveCount(0);
  await expect
    .poll(async () => (await readOutbox(page)).map(({ path }) => path))
    .toEqual(["pantry.saveFood"]);

  await offline.transition("live");
  await page.goto("/");
  await expect.poll(() => readOutbox(page), { timeout: 30_000 }).toHaveLength(0);
  await expect.poll(serverNames).not.toContain(name);
});

test("offline, an entry is added with a date, thrown away, run out, bought and restocked", async () => {
  const name = "warm set plum";
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const server = async () =>
    callTrpc<{ name: string; amount: number | null; runOut: boolean }[]>(
      offline.baseURL,
      await offline.context.cookies(),
      "pantry.entries"
    );
  const card = page.locator(`[data-pantry-ingredient="${name}"]`);

  await callTrpc(offline.baseURL, await offline.context.cookies(), "pantry.add", {
    id: randomUUID(),
    name,
    expiryDate: yesterday,
  });
  await page.goto("/groceries/pantry");
  await expect(card).toContainText("Expired");
  await expect.poll(() => persistedReadsHold(page, yesterday)).toBe(true);
  await offline.transition("stopped");
  await page.goto("/groceries/pantry");

  const add = await openAddToPantry(page);

  await add.getByTestId("pantry-name").fill("3 warm set pears");
  await typeExpiryDate(add, tomorrowHere());
  await add.getByTestId("add-pantry-ingredient").click();
  const pears = page.locator('[data-pantry-ingredient="warm set pears"]');

  await expect(pears).toContainText("3×");
  await expect(pears).toContainText("Expires tomorrow");

  // The entry added offline is edited and used up before the server has seen it.
  const pearsPanel = page.getByRole("dialog", { name: "warm set pears" });
  const openPears = () => pears.getByRole("button", { name: /^warm set pears, / }).click();

  await openPears();
  await pearsPanel.getByRole("button", { name: /^Edit / }).click();
  await pearsPanel.getByLabel("Amount").fill("4");
  await pearsPanel.getByRole("button", { name: "Done" }).click();
  await pearsPanel.getByTestId("pantry-food-save").click();
  await expect(pears).toContainText("4×");
  await openPears();
  await pearsPanel.getByRole("button", { name: "Used" }).click();
  await pearsPanel.getByTestId("pantry-food-save").click();
  await expect(pears).toContainText("Run out");

  await card.getByRole("button", { name: /^warm set plum, Expired/ }).click();
  const panel = page.getByRole("dialog", { name });

  await panel.getByRole("button", { name: "Thrown away" }).click();
  await panel.getByTestId("pantry-food-save").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(card).toContainText("Run out");

  await card.getByRole("button", { name: "Add to groceries" }).click();
  await expect(card.getByTestId("on-the-list")).toBeVisible();
  await card.getByRole("button", { name: "Restock" }).click();
  await panel.getByTestId("pantry-food-save").click();
  await expect(card).not.toContainText("Run out");
  await expect
    .poll(async () => (await readOutbox(page)).map(({ path }) => path))
    .toEqual([
      "pantry.addFood",
      "pantry.saveFood",
      "pantry.saveFood",
      "pantry.saveFood",
      "groceries.create",
      "pantry.saveFood",
    ]);

  await offline.transition("live");
  await page.goto("/");
  await expect.poll(() => readOutbox(page), { timeout: 30_000 }).toHaveLength(0);
  await expect
    .poll(async () => (await server()).find((food) => food.name === name)?.runOut)
    .toBe(false);
  await expect
    .poll(async () => (await server()).find((food) => food.name === "warm set pears"))
    .toMatchObject({ amount: 4, runOut: true });
});

/**
 * Record every grocery view the page draws from the moment it starts, so a
 * frame drawn with the wrong view fails a test even once it is corrected.
 */
async function watchGroceryViews(): Promise<void> {
  await offline.context.addInitScript(() => {
    const seen: string[] = [];

    (window as unknown as { __groceryViews: string[] }).__groceryViews = seen;
    new MutationObserver(() => {
      const view = document.querySelector("[data-grocery-view]")?.getAttribute("data-grocery-view");

      if (view && seen[seen.length - 1] !== view) seen.push(view);
      // The document itself: an init script runs before <html> exists.
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-grocery-view"],
    });
  });
}

function groceryViewsSeen(target: Page): Promise<string[]> {
  return target.evaluate(() => (window as unknown as { __groceryViews: string[] }).__groceryViews);
}

test("a grocery view changed Offline applies at once, and is on the profile once Live", async () => {
  // A Live visit caches this document as it is now, by store; the next
  // scenario is served that copy.
  await offline.transition("live");
  await page.goto("/groceries");
  await expect(page.getByRole("button", { name: "View Mode" })).toBeVisible();
  await expect(page.locator('[data-grocery-view="store"]').first()).toBeAttached();
  await offline.transition("stopped");

  await page.goto("/groceries");
  await page.getByRole("button", { name: "View Mode" }).click();
  await page.getByRole("menuitem", { name: "By Recipe" }).click();
  await expect(page.locator('[data-grocery-view="recipe"]').first()).toBeAttached();
  await expect
    .poll(async () => (await readOutbox(page)).map(({ path }) => path))
    .toEqual(["user.setDevicePreferences"]);

  // A reload while the change still waits in the Outbox settles on it.
  await page.reload();
  await expect(page.getByRole("button", { name: "View Mode" })).toBeVisible();
  await expect(page.locator('[data-grocery-view="recipe"]').first()).toBeAttached();

  await offline.transition("live");
  await expect.poll(() => readOutbox(page), { timeout: 30_000 }).toHaveLength(0);
  // The suite's browser is a desktop.
  const preferences = await readDevicePreferences(offline.baseURL, await offline.context.cookies());

  expect(preferences.desktop).toMatchObject({ groceryViewMode: "recipe" });
  expect(preferences.phone).toMatchObject({ groceryViewMode: "store" });
});

test("a page the service worker cached before the change settles on the profile's view", async () => {
  await watchGroceryViews();
  await offline.transition("stopped");

  await page.goto("/groceries");
  await expect(page.locator('[data-grocery-view="recipe"]').first()).toBeAttached();
  // Arming check: the copy served was the one drawn by store.
  expect(await groceryViewsSeen(page)).toEqual(["store", "recipe"]);
});

test("Offline start-up on a page it never saved draws the stored view from the first frame", async () => {
  // Forget the saved copy, so the offline shell boots the page itself.
  await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);

      for (const request of await cache.keys()) {
        if (new URL(request.url).pathname === "/groceries") await cache.delete(request);
      }
    }
  });

  await page.goto("/groceries");
  await expect(page.getByRole("button", { name: "View Mode" })).toBeVisible();
  await expect(page.locator('[data-grocery-view="recipe"]').first()).toBeAttached();
  expect(await groceryViewsSeen(page)).toEqual(["recipe"]);

  // Hand the next scenario what it inherited: Live, the view by store,
  // parked on a cached surface.
  await offline.transition("live");
  await setDevicePreferences(offline.baseURL, await offline.context.cookies(), "desktop", {
    groceryViewMode: "store",
  });
  await page.goto("/");
  await expect(page.getByText(SEEDED_RECIPE_NAME).filter({ visible: true }).first()).toBeVisible();
});

/**
 * A Parked entry is the stable "unsynced work while Live" state (it never
 * auto-replays), exactly what survives a reconnect after retries exhausted.
 */
function injectParkedEntry(target: Page) {
  return target.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const owner = localStorage.getItem("norish.offline.cache-owner");

        if (!owner) {
          reject(new Error("no boot owner"));

          return;
        }

        const open = indexedDB.open("norish-offline");

        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("outbox", "readwrite");

          tx.objectStore("outbox").add({
            id: crypto.randomUUID(),
            ownerId: owner,
            path: "groceries.toggle",
            input: { groceries: [{ id: crypto.randomUUID(), version: 1 }], isDone: true },
            entityId: null,
            operationId: null,
            headers: {},
            createdAt: new Date().toISOString(),
            attempts: 3,
            status: "parked",
            parkedReason: "retries-exhausted",
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error ?? new Error("tx failed"));
          };
        };
        open.onerror = () => reject(open.error ?? new Error("open failed"));
      })
  );
}

test("sign-out with unsynced work asks first; Cancel preserves everything", async () => {
  await injectParkedEntry(page);
  await expect.poll(() => readOutbox(page)).toHaveLength(1);

  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByText("Discard unsynced changes?")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Discard unsynced changes?")).toHaveCount(0);

  // Session, queue, and caches stay exactly as they were.
  await expect.poll(() => readOutbox(page)).toHaveLength(1);
  await expect(page.getByRole("button", { name: "Open user menu" })).toBeVisible();
});

test("a confirmed sign-out discards the queue and completes", async () => {
  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByText("Discard unsynced changes?")).toBeVisible();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();

  await expect(page).toHaveURL(/\/login\?logout=true$/, { timeout: 30_000 });

  // The queue was discarded and the personalized caches are gone.
  await expect.poll(() => readOutbox(page)).toHaveLength(0);
  await expect.poll(() => page.evaluate(() => caches.has("norish-images"))).toBe(false);
});
