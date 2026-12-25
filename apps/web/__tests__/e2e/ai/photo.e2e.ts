/** Photos in Add to pantry, by file and by the scanner's shutter. Only the AI is the harness's fake
 * provider, which answers what each photo shows and where. */
import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";

import type { AIE2EStack } from "./fixture";
import { barcodeRecording, cameraBrowser } from "../harness/barcode-camera";
import { goOffline } from "../harness/go-offline";
import { openAddToPantry } from "../harness/pantry";
import { expect, test } from "./fixture";
import { resetCatalogueScenario } from "./ingredient-catalogue-support";
import { readPantryNames } from "./pantry-support";

test.describe.configure({ mode: "serial" });

let stack: AIE2EStack;

test.beforeAll(async ({ aiStack }) => {
  stack = aiStack;
  await resetCatalogueScenario();
});

const TOMATOES = { left: 0.05, top: 0.1, right: 0.45, bottom: 0.6 };
const MILK = { left: 0.6, top: 0.1, right: 0.9, bottom: 0.4 };
const RED = "#d22020";
const BLUE = "#2030d2";

/** A photo of two blocks, red over blue, as wide and high as it is to be seen. */
async function photo(width: number, height: number): Promise<Buffer> {
  const half = Math.round(height / 2);

  return await sharp({ create: { width, height, channels: 3, background: BLUE } })
    .composite([
      { input: { create: { width, height: half, channels: 3, background: RED } }, top: 0, left: 0 },
    ])
    .jpeg()
    .toBuffer();
}

const file = (buffer: Buffer) => ({ name: "groceries.jpg", mimeType: "image/jpeg", buffer });
const shows = (...items: Array<{ name: string; amount?: string; box?: object }>) =>
  ({
    kind: "success",
    content: JSON.stringify({
      items: items.map(({ name, amount = null, box = null }) => ({ name, amount, box })),
    }),
  }) as const;

/** The photos the provider was sent. */
const sent = () =>
  stack.ai.control.requests.flatMap(({ body }) =>
    [...JSON.stringify(body).matchAll(/data:image\/jpeg;base64,([\w+/=]+)/g)].map(([, data]) =>
      Buffer.from(data!, "base64")
    )
  );

async function openPantry(page: Page): Promise<Locator> {
  await page.goto("/groceries/pantry");
  await openAddToPantry(page);

  return page.getByRole("dialog");
}

/** Picks a photo through the browser's own file dialog. */
async function pick(page: Page, button: string, buffer: Buffer): Promise<void> {
  const chooser = page.waitForEvent("filechooser");

  await page.getByRole("button", { name: button }).click();
  await (await chooser).setFiles(file(buffer));
}

const row = (panel: Locator, name: string) => panel.locator(`[data-pantry-to-add="${name}"]`);
const box = (panel: Locator, name: string) => panel.locator(`[data-photo-find="${name}"]`);

/** A box's edges as shares of the photo on screen. */
async function shareOf(panel: Locator, name: string) {
  const [around, on] = await Promise.all([
    box(panel, name).boundingBox(),
    panel.getByRole("img", { name: /^Photo/ }).boundingBox(),
  ]);

  if (!around || !on) throw new Error("Nothing to measure");

  return {
    left: (around.x - on.x) / on.width,
    top: (around.y - on.y) / on.height,
    right: (around.x + around.width - on.x) / on.width,
    bottom: (around.y + around.height - on.y) / on.height,
  };
}

test("a picked photo is read into boxes and rows, which light each other by pointer and keyboard", async ({
  ai,
  page,
}) => {
  const panel = await openPantry(page);

  ai.control.hold();
  ai.control.enqueue(
    shows(
      { name: "tomatoes", amount: "3", box: TOMATOES },
      { name: "milk", amount: "1 l", box: MILK },
      // In pixels: a place that can't be right, whose thing keeps its row.
      { name: "bread", box: { left: 10, top: 20, right: 300, bottom: 200 } }
    )
  );
  await pick(page, "Pick or take a photo", await photo(3000, 2000));
  await expect(panel.getByTestId("grocery-photo").getByText("Reading the photo…")).toBeVisible();
  await expect(panel.locator("[data-pantry-to-add]")).toHaveCount(0);
  await expect.poll(() => sent().length).toBe(1);
  ai.control.release();

  await expect(row(panel, "tomatoes")).toContainText("3");
  await expect(row(panel, "milk")).toContainText(/1 ?l/);
  await expect(row(panel, "bread")).toBeVisible();
  await expect(panel.locator("[data-photo-find]")).toHaveCount(2);
  expect(await sharp(sent()[0]).metadata()).toMatchObject({ width: 1568, height: 1045 });
  const at = await shareOf(panel, "tomatoes");

  for (const edge of ["left", "top", "right", "bottom"] as const)
    expect(at[edge]).toBeCloseTo(TOMATOES[edge], 2);

  await box(panel, "milk").click();
  await expect(box(panel, "milk")).toHaveAttribute("aria-current", "true");
  await expect(row(panel, "milk")).toHaveAttribute("data-lit", "true");
  await expect(row(panel, "milk")).toBeInViewport();
  await row(panel, "tomatoes").hover();
  await expect(box(panel, "tomatoes")).toHaveAttribute("aria-current", "true");
  await expect(row(panel, "milk")).not.toHaveAttribute("data-lit");

  // By the keyboard alone: to the next box, on to its row, and off the list with its X.
  await box(panel, "tomatoes").focus();
  await page.keyboard.press("Tab");
  await expect(box(panel, "milk")).toBeFocused();
  await expect(row(panel, "milk")).toHaveAttribute("data-lit", "true");
  await row(panel, "tomatoes").getByRole("button", { name: "Don't add tomatoes" }).focus();
  await page.keyboard.press("Tab");
  await expect(row(panel, "milk").getByRole("button", { name: /^Edit milk/ })).toBeFocused();
  await expect(box(panel, "milk")).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(row(panel, "milk")).toHaveCount(0);
  await expect(box(panel, "milk")).toHaveCount(0);

  await panel.getByTestId("add-pantry-ingredient").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => readPantryNames(stack)).toEqual(expect.arrayContaining(["bread"]));
  expect(await readPantryNames(stack)).not.toContain("milk");
});

test("a phone's photo is sent and shown the way up it was taken, and whole", async ({
  ai,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/groceries/pantry");
  await page.getByRole("button", { name: "Add to pantry" }).click();
  const panel = page.getByRole("dialog");

  // Stored on its side, with the turn in its EXIF data, as a phone held upright does.
  const upright = await photo(1500, 2000);
  const onItsSide = await sharp(upright).rotate(270).withMetadata({ orientation: 6 }).toBuffer();

  expect(await sharp(onItsSide).metadata()).toMatchObject({ width: 2000, height: 1500 });
  ai.control.enqueue(shows({ name: "tomatoes", box: TOMATOES }));
  await pick(page, "Pick or take a photo", onItsSide);
  await expect(box(panel, "tomatoes")).toBeVisible();

  const { data, info } = await sharp(sent()[0]).raw().toBuffer({ resolveWithObject: true });

  expect([info.width, info.height]).toEqual([1176, 1568]);
  // Red on top.
  expect(data[0]!).toBeGreaterThan(150);
  expect(data[2]!).toBeLessThan(100);
  const [stage, shown] = await Promise.all([
    panel.getByTestId("grocery-photo").boundingBox(),
    panel.getByRole("img", { name: "Photo 1" }).boundingBox(),
  ]);

  expect(shown!.width / shown!.height).toBeCloseTo(3 / 4, 1);
  expect(shown!.y).toBeGreaterThanOrEqual(stage!.y);
  expect(shown!.y + shown!.height).toBeLessThanOrEqual(stage!.y + stage!.height);
});

test("a picture's clear parts are sent white", async ({ ai, page }) => {
  await openPantry(page);
  ai.control.enqueue(shows({ name: "tomatoes" }));
  const clear = await sharp({
    create: { width: 60, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .png()
    .toBuffer();

  await pick(page, "Pick or take a photo", clear);
  await expect.poll(() => sent().length).toBe(1);
  const { channels } = await sharp(sent()[0]).stats();

  for (const { min } of channels) expect(min).toBeGreaterThan(250);
});

test("without a camera, the button beside the field goes back to the photo being read", async ({
  ai,
  page,
}) => {
  const panel = await openPantry(page);
  const beside = panel.getByRole("button", { name: "Pick or take a photo" });
  let pickers = 0;

  ai.control.hold();
  ai.control.enqueue(shows({ name: "tomatoes", box: TOMATOES }), shows({ name: "milk" }));
  await pick(page, "Pick or take a photo", await photo(600, 400));
  await expect.poll(() => sent().length).toBe(1);
  page.on("filechooser", () => (pickers += 1));
  await panel.getByRole("button", { name: "Back" }).click();
  await beside.click();
  await expect(panel.getByTestId("grocery-photo").getByText("Reading the photo…")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Pick a photo" })).toHaveCount(0);
  ai.control.release();
  await expect(row(panel, "tomatoes")).toBeVisible();

  // Read, it is still there after Back.
  await panel.getByRole("button", { name: "Back" }).click();
  await beside.click();
  await expect(box(panel, "tomatoes")).toBeVisible();
  expect(pickers).toBe(0);
  await pick(page, "Pick a photo", await photo(600, 400));
  await expect(panel.getByRole("button", { name: "Photo 2" })).toBeVisible();
  await expect(row(panel, "milk")).toBeVisible();
  await expect(row(panel, "tomatoes")).toBeVisible();
});

test("a photo without groceries, a failed one and a model that reads none each say so", async ({
  ai,
  page,
}) => {
  const panel = await openPantry(page);
  const stage = panel.getByTestId("grocery-photo");
  const small = await photo(300, 200);

  ai.control.enqueue(shows());
  await pick(page, "Pick or take a photo", small);
  await expect(stage.getByText("No groceries found in this photo")).toBeVisible();
  // Not made larger.
  expect(await sharp(sent()[0]).metadata()).toMatchObject({ width: 300, height: 200 });

  ai.control.failPermanently("something else");
  await pick(page, "Pick a photo", small);
  await expect(stage.getByText("This photo could not be read")).toBeVisible();
  ai.control.succeedWith({ items: [{ name: "rice", amount: null, box: null }] });
  await stage.getByRole("button", { name: "Try again" }).click();
  await expect(row(panel, "rice")).toBeVisible();
  // No usable place: the photo stays plain.
  await expect(panel.locator("[data-photo-find]")).toHaveCount(0);

  ai.control.failPermanently("Image input is not enabled for this model");
  await pick(page, "Pick a photo", small);
  await expect(stage.getByText("Your server's AI model may not read photos")).toBeVisible();

  await goOffline(page);
  await expect(stage.getByRole("button", { name: "Pick a photo" })).toBeDisabled();
  await expect(panel.getByText("Photos need a connection")).toBeVisible();
  await stage.getByRole("button", { name: "Cancel" }).click();
  // Let go of, it keeps the panel open no more.
  await panel.getByTestId("add-pantry-ingredient").click();
  await expect(panel).toHaveCount(0);
});

test("offline a photo already read opens again, and no other can be picked", async ({
  ai,
  page,
}) => {
  const panel = await openPantry(page);
  const beside = panel.getByRole("button", { name: "Pick or take a photo" });

  ai.control.enqueue(shows({ name: "tomatoes", box: TOMATOES }));
  await pick(page, "Pick or take a photo", await photo(600, 400));
  await expect(row(panel, "tomatoes")).toBeVisible();
  await panel.getByRole("button", { name: "Back" }).click();
  await goOffline(page);
  await expect(panel.getByText("Photos need a connection")).toBeVisible();
  await beside.click();
  await box(panel, "tomatoes").click();
  await expect(box(panel, "tomatoes")).toHaveAttribute("aria-current", "true");
  await expect(row(panel, "tomatoes")).toHaveAttribute("data-lit", "true");
  await expect(panel.getByRole("button", { name: "Pick a photo" })).toBeDisabled();
});

test("the shutter takes the camera's frame, and the camera goes on for a second photo", async ({
  ai,
  playwright,
}) => {
  const browser = await cameraBrowser(
    playwright.chromium,
    barcodeRecording([{ code: null, seconds: 1 }])
  );

  try {
    const context = await browser.newContext({
      baseURL: stack.baseURL,
      storageState: { cookies: stack.ownerCookies, origins: [] },
    });
    const panel = await openPantry(await context.newPage());
    const shutter = panel.getByRole("button", { name: "Take a photo", exact: true });

    ai.control.enqueue(shows({ name: "tomatoes", box: TOMATOES }), shows({ name: "milk" }));
    await panel.getByRole("button", { name: "Scan or take a photo" }).click();
    await shutter.click();
    await expect(box(panel, "tomatoes")).toBeVisible();
    await expect(panel.locator("video")).toHaveCount(0);
    expect((await sharp(sent()[0]).metadata()).width).toBeGreaterThan(0);

    // Scrolled down its rows, the panel shows the whole camera again.
    await row(panel, "tomatoes").evaluate((element) => {
      element.style.marginBottom = "100vh";
      element.scrollIntoView({ block: "start" });
    });
    await panel.getByRole("button", { name: "Take another" }).click();
    await expect(panel.locator("video")).toBeInViewport({ ratio: 1 });
    await shutter.click();
    await expect(row(panel, "milk")).toBeVisible();
    await expect(row(panel, "tomatoes")).toBeVisible();
    await panel.getByRole("button", { name: "Photo 1" }).click();
    await expect(box(panel, "tomatoes")).toBeVisible();
  } finally {
    await browser.close();
  }
});
