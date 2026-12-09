/**
 * Arrange page, end to end: ordering and hiding sections, Save, Cancel and Reset, and a shared
 * link keeping the defaults. Desktop and phone.
 */
import type { Browser, BrowserContext, Page } from "@playwright/test";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";

import type { AIE2EStack } from "./fixture";
import { signedInContext } from "../harness/auth";
import {
  clearDevicePreferences,
  DESKTOP_USER_AGENT,
  IPHONE_USER_AGENT,
  readDevicePreferences,
  setDevicePreferences,
} from "../harness/device-preferences";
import { fingerFor, glide } from "../harness/pointer";
import { settled } from "../harness/settled";
import { callTrpc } from "../harness/trpc";
import { seedRecipe } from "./cookbooks-support";
import { expect, OWNER, test } from "./fixture";

const SECTIONS = ["Ingredients", "Steps", "Notes", "Nutrition", "Source"];

const DESKTOP = { width: 1280, height: 1000 };
const PHONE = { width: 390, height: 844 };

let stack: AIE2EStack;
let recipeId: string;
let shareUrl: string;

test.beforeAll(async ({ aiStack }) => {
  stack = aiStack;
  recipeId = await seedRecipe("Hearty Stew", ["Carrots", "Onions"], {
    url: "https://example.com/hearty-stew",
    notes: "Better the next day.",
    calories: 420,
    fat: "12",
    carbs: "50",
    protein: "20",
    steps: [
      { step: "Chop the carrots.", order: 0, systemUsed: "metric" },
      { step: "Simmer for an hour.", order: 1, systemUsed: "metric" },
    ],
  });
  ({ url: shareUrl } = await callTrpc<{ url: string }>(
    stack.baseURL,
    stack.ownerCookies,
    "shareLinks.create",
    { target: { kind: "recipe", id: recipeId }, expiresIn: "forever" }
  ));
});

test.beforeEach(async () => {
  await clearDevicePreferences();
});

async function readerOn(browser: Browser, kind: DeviceKind): Promise<BrowserContext> {
  return signedInContext(browser, stack.baseURL, OWNER, {
    viewport: kind === "desktop" ? DESKTOP : PHONE,
    userAgent: kind === "desktop" ? DESKTOP_USER_AGENT : IPHONE_USER_AGENT,
    hasTouch: kind === "phone",
  });
}

/** The visible section headings: a phone's one list, or a desktop's left and right column. */
async function pageSections(page: Page, kind: DeviceKind): Promise<string[][]> {
  const headings = page.locator("main h2:visible");

  await expect(headings.first()).toBeVisible();
  const placed = await headings.evaluateAll((nodes, split) => {
    return nodes.map((node) => ({
      text: node.textContent?.trim() ?? "",
      right: node.getBoundingClientRect().x > split,
    }));
  }, DESKTOP.width * 0.3);
  const named = placed.filter(({ text }) => SECTIONS.includes(text));

  return kind === "phone"
    ? [named.map(({ text }) => text)]
    : [false, true].map((right) =>
        named.filter((heading) => heading.right === right).map(({ text }) => text)
      );
}

const PHONE_DEFAULT = ["Ingredients", "Steps", "Notes", "Nutrition", "Source"];
const DEFAULTS: Record<DeviceKind, string[][]> = {
  phone: [PHONE_DEFAULT],
  desktop: [
    ["Ingredients", "Nutrition"],
    ["Notes", "Steps", "Source"],
  ],
};

async function openArrange(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Actions", exact: true }).locator("visible=true").click();
  await page.getByRole("menuitem", { name: "Arrange page" }).click();
  await expect(page.getByRole("dialog", { name: "Arrange page" })).toBeVisible();
}

const panel = (page: Page) => page.getByRole("dialog", { name: "Arrange page" });

/** The panel's rows, per column. */
async function panelRows(page: Page): Promise<string[][]> {
  return panel(page)
    .getByTestId("arrange-column")
    .evaluateAll((lists) =>
      lists.map((list) =>
        [...list.querySelectorAll<HTMLElement>("[data-section]")].map(
          (row) => row.dataset.section ?? ""
        )
      )
    );
}

const frame = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));

/** Lift a row by its handle with the keyboard, press the arrows, and drop it. */
async function keyboardDrag(page: Page, section: string, keys: string[]): Promise<void> {
  const handle = panel(page).getByRole("button", { name: `Drag ${section}` });

  await handle.focus();
  await page.keyboard.press("Space");
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  // The sensor listens for the arrows from the next task on.
  await frame(page);
  await frame(page);
  for (const key of keys) {
    await page.keyboard.press(key);
    await frame(page);
    await frame(page);
  }
  await page.keyboard.press("Space");
  await expect(handle).not.toHaveAttribute("aria-pressed", "true");
}

/** One of the reader's stored choices for this kind, as the server has it. */
const stored = async (kind: DeviceKind, key: string) =>
  (await readDevicePreferences(stack.baseURL, stack.ownerCookies))[kind][key];

const save = (page: Page) => panel(page).getByRole("button", { name: "Save" }).click();

for (const kind of ["desktop", "phone"] as const) {
  test.describe(kind, () => {
    let context: BrowserContext;
    let page: Page;

    test.beforeEach(async ({ browser }) => {
      context = await readerOn(browser, kind);
      page = await context.newPage();
      await page.goto(`/recipes/${recipeId}`);
      expect(await pageSections(page, kind)).toEqual(DEFAULTS[kind]);
    });

    test.afterEach(async () => {
      await context.close();
    });

    test("dragging Nutrition to the top shows it first, as the draft and after Save and a reload", async () => {
      await openArrange(page);
      await keyboardDrag(
        page,
        "Nutrition",
        kind === "desktop" ? ["ArrowUp"] : Array(5).fill("ArrowUp")
      );
      expect((await panelRows(page))[0]).toEqual(
        kind === "desktop"
          ? ["nutrition", "ingredients"]
          : [
              "nutrition",
              "ingredients",
              "steps",
              "notes",
              "rating",
              "cookbooks",
              "provenance",
              "source",
            ]
      );

      // The page behind follows before anything is saved.
      await expect.poll(() => pageSections(page, kind).then((s) => s[0]?.[0])).toBe("Nutrition");

      await save(page);
      await expect(panel(page)).toBeHidden();
      expect((await pageSections(page, kind))[0]?.[0]).toBe("Nutrition");

      // A reload before the write lands would drop it.
      await expect
        .poll(async () => {
          const order = (await stored(kind, "sectionOrder")) as Record<string, string[]>;

          return order?.[kind === "desktop" ? "left" : "list"]?.[0];
        })
        .toBe("nutrition");
      await page.reload();
      expect((await pageSections(page, kind))[0]?.[0]).toBe("Nutrition");
    });

    test("Cancel drops the draft: the page and a reload keep the stored arrangement", async () => {
      await openArrange(page);
      await panel(page).getByRole("switch", { name: "Show Notes" }).press("Space");
      await expect(page.locator("main h2:visible", { hasText: "Notes" })).toHaveCount(0);

      await panel(page).getByRole("button", { name: "Cancel" }).click();
      await expect(panel(page)).toBeHidden();

      expect(await pageSections(page, kind)).toEqual(DEFAULTS[kind]);
      await page.reload();
      expect(await pageSections(page, kind)).toEqual(DEFAULTS[kind]);
    });

    test("switching Notes off takes it off the page, keeps its row dimmed, and Save keeps it off", async () => {
      await openArrange(page);
      const toggle = panel(page).getByRole("switch", { name: "Show Notes" });

      // Keyboard, because the switch's visual control covers the input.
      await toggle.press("Space");
      await expect(page.locator("main h2:visible", { hasText: "Notes" })).toHaveCount(0);
      // Still listed, at its place.
      expect((await panelRows(page)).flat()).toContain("notes");
      await expect(toggle).not.toBeChecked();

      await save(page);
      await expect.poll(() => stored(kind, "hiddenItems")).toEqual(["notes"]);
      await page.reload();
      expect((await pageSections(page, kind)).flat()).not.toContain("Notes");
    });

    test("Reset to default brings the default order and every section back once saved", async () => {
      await setDevicePreferences(stack.baseURL, stack.ownerCookies, kind, {
        hiddenItems: ["notes", "favorites"],
        sectionOrder: {
          list: ["nutrition", "source", "steps"],
          left: ["source", "steps"],
          right: ["nutrition"],
        },
      });
      await page.reload();
      expect(await pageSections(page, kind)).not.toEqual(DEFAULTS[kind]);

      await openArrange(page);
      await panel(page).getByRole("button", { name: "Reset to default" }).click();
      await expect.poll(() => pageSections(page, kind)).toEqual(DEFAULTS[kind]);
      await save(page);
      // Only the section Hidden Items go: a favourites choice is not the panel's.
      await expect.poll(() => stored(kind, "hiddenItems")).toEqual(["favorites"]);

      await page.reload();
      expect(await pageSections(page, kind)).toEqual(DEFAULTS[kind]);
    });
  });
}

test("desktop: a section dragged to the other column sits there, live and after Save and a reload", async ({
  browser,
}) => {
  const context = await readerOn(browser, "desktop");
  const page = await context.newPage();

  try {
    await page.goto(`/recipes/${recipeId}`);
    await openArrange(page);

    const handle = panel(page).getByRole("button", { name: "Drag Steps" });
    const target = panel(page).getByRole("button", { name: "Drag Ingredients" });
    // The panel slides in; measure once it holds still.
    const from = await settled(page, () => handle.boundingBox());
    const to = await settled(page, () => target.boundingBox());
    const finger = await fingerFor(page, "mouse");
    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };

    await finger.down(start);
    await glide(page, finger, start, { x: start.x, y: start.y + 6 });
    await glide(
      page,
      finger,
      { x: start.x, y: start.y + 6 },
      {
        x: to.x + to.width / 2,
        y: to.y + to.height * 1.4,
      }
    );
    await finger.up();

    await expect.poll(() => panelRows(page).then(([left]) => left)).toContain("steps");
    await expect
      .poll(() => pageSections(page, "desktop").then(([left]) => left))
      .toContain("Steps");

    // dnd-kit swallows clicks for a moment after a drop: press Save until the panel closes.
    await expect(async () => {
      await save(page);
      await expect(panel(page)).toBeHidden({ timeout: 1000 });
    }).toPass();
    await expect
      .poll(async () => ((await stored("desktop", "sectionOrder")) as { left: string[] }).left)
      .toContain("steps");
    await page.reload();
    expect((await pageSections(page, "desktop"))[0]).toContain("Steps");
    expect((await pageSections(page, "desktop"))[1]).not.toContain("Steps");
  } finally {
    await context.close();
  }
});

test("a desktop reader on a phone-width window arranges the one list they see, in their own block", async ({
  browser,
}) => {
  const context = await signedInContext(browser, stack.baseURL, OWNER, {
    viewport: DESKTOP,
    userAgent: DESKTOP_USER_AGENT,
  });
  const page = await context.newPage();

  try {
    await page.goto(`/recipes/${recipeId}`);
    // A panel opened on the wide page closes, its draft dropped, once the window narrows.
    await openArrange(page);
    await panel(page).getByRole("switch", { name: "Show Notes" }).press("Space");
    await expect(page.locator("main h2:visible", { hasText: "Notes" })).toHaveCount(0);
    await page.setViewportSize(PHONE);
    await expect(panel(page)).toBeHidden();
    expect(await pageSections(page, "phone")).toEqual(DEFAULTS.phone);

    const before = (await stored("desktop", "sectionOrder")) as { left: string[]; right: string[] };

    await openArrange(page);
    expect(await panelRows(page)).toHaveLength(1);
    await keyboardDrag(page, "Nutrition", Array(5).fill("ArrowUp"));
    await expect
      .poll(() => pageSections(page, "phone").then(([list]) => list?.[0]))
      .toBe("Nutrition");

    await save(page);
    await expect(panel(page)).toBeHidden();
    await expect
      .poll(async () => ((await stored("desktop", "sectionOrder")) as { list: string[] }).list[0])
      .toBe("nutrition");
    const order = (await stored("desktop", "sectionOrder")) as { left: string[]; right: string[] };

    expect([order.left, order.right]).toEqual([before.left, before.right]);

    await page.reload();
    expect((await pageSections(page, "phone"))[0]?.[0]).toBe("Nutrition");
  } finally {
    await context.close();
  }
});

test("a shared link shows the defaults and offers no Arrange page, whatever the reader stored", async ({
  browser,
}) => {
  await setDevicePreferences(stack.baseURL, stack.ownerCookies, "desktop", {
    sectionOrder: { list: [], left: ["source"], right: ["nutrition", "steps"] },
  });
  const context = await browser.newContext({
    baseURL: stack.baseURL,
    viewport: DESKTOP,
    userAgent: DESKTOP_USER_AGENT,
  });
  const page = await context.newPage();

  try {
    await page.goto(shareUrl);
    // A link has no rating or cookbooks; the rest follows the default order.
    expect(await pageSections(page, "desktop")).toEqual([
      ["Ingredients", "Nutrition"],
      ["Notes", "Steps", "Source"],
    ]);
    await expect(page.getByRole("button", { name: "Actions" })).toHaveCount(0);
    await expect(page.getByText("Arrange page")).toHaveCount(0);
  } finally {
    await context.close();
  }
});
