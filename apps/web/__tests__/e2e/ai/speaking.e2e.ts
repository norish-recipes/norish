/** Speaking in Add to pantry, the microphone playing two phrases with a pause between them, then
 * silence. Only the transcription and the AI are the harness's fake provider. */
import type { Browser, Locator, Page } from "@playwright/test";

import type { AIE2EStack } from "./fixture";
import { barcodeRecording, cameraBrowser } from "../harness/barcode-camera";
import { goOffline } from "../harness/go-offline";
import { openAddToPantry } from "../harness/pantry";
import { spokenRecording } from "../harness/spoken-recording";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";
import { resetCatalogueScenario } from "./ingredient-catalogue-support";
import { readPantryNames } from "./pantry-support";

test.describe.configure({ mode: "serial" });

let stack: AIE2EStack;
let browser: Browser;
let page: Page;

test.beforeAll(async ({ aiStack, playwright }) => {
  stack = aiStack;
  await resetCatalogueScenario();
  await callTrpc(stack.baseURL, stack.ownerCookies, "admin.updateTranscriptionConfig", {
    provider: "generic-openai",
    endpoint: stack.ai.url,
    model: "test-whisper",
  });
  const recording = spokenRecording([
    { speaks: false, seconds: 1 },
    { speaks: true, seconds: 1.2 },
    { speaks: false, seconds: 1.2 },
    { speaks: true, seconds: 1.2 },
    { speaks: false, seconds: 60 },
  ]);

  browser = await cameraBrowser(
    playwright.chromium,
    barcodeRecording([{ code: null, seconds: 1 }]),
    [`--use-file-for-fake-audio-capture=${recording}`]
  );
});

test.beforeEach(async () => {
  const context = await browser.newContext({
    baseURL: stack.baseURL,
    storageState: { cookies: stack.ownerCookies, origins: [] },
  });

  page = await context.newPage();
  // Every microphone the page opens, to see that each is off again.
  await page.addInitScript(() => {
    const opened: MediaStreamTrack[] = [];
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);

    navigator.mediaDevices.getUserMedia = async (wanted) => {
      const stream = await ask(wanted);

      opened.push(...stream.getAudioTracks());

      return stream;
    };
    Object.assign(window, { microphones: () => opened.map((track) => track.readyState) });
  });
  await page.goto("/groceries");
  await page.getByRole("tab", { name: "Pantry" }).click();
  await expect(page).toHaveURL(/\/groceries\/pantry$/);
});

test.afterEach(() => page.context().close());

test.afterAll(async () => {
  await browser?.close();
  await callTrpc(stack.baseURL, stack.ownerCookies, "admin.updateTranscriptionConfig", {
    provider: "disabled",
  });
});

/** Whether each microphone opened so far is `live` or has `ended`. */
const microphones = () =>
  page.evaluate(() => (window as unknown as { microphones: () => string[] }).microphones());

/** The clips the provider was asked to transcribe, as the multipart text of each request. */
const clips = () =>
  stack.ai.control.requests
    .filter(({ path }) => path.endsWith("/audio/transcriptions"))
    .map(({ body }) => String(body));

const says = (content: string) => ({ kind: "success", content }) as const;
const names = (...foods: string[]) => says(JSON.stringify({ foods }));

const refuses = { kind: "error", status: 400 } as const;

/** Add to pantry with the microphone on. */
async function speak(): Promise<Locator> {
  const panel = await openAddToPantry(page);

  await panel.getByRole("button", { name: "Speak" }).click();
  await expect(panel.getByRole("button", { name: "Stop listening" })).toBeVisible();

  return panel;
}

/** The words on screen that became a food. */
const green = (panel: Locator) => panel.getByTestId("heard-words").locator(".text-accent-text");
const row = (panel: Locator, name: string) => panel.locator(`[data-pantry-to-add="${name}"]`);

test("each phrase is transcribed, then read, and its foods land as rows in the order said", async ({
  ai,
}) => {
  ai.control.hold();
  ai.control.enqueueTranscript(
    says("Uh, I've got a liter of milk and two loaves of bread"),
    says("and some rice")
  );
  ai.control.enqueue(names("milk", "bread"), names("rice"));
  const panel = await speak();
  const words = panel.getByTestId("heard-words");

  await expect(panel.getByTestId("phrase-transcribing").first()).toBeVisible();
  // The provider hears the first clip, and is slow to name its foods.
  await expect.poll(() => clips().length).toBe(1);
  ai.control.release();
  ai.control.hold();
  await expect(words).toContainText("I've got a liter of milk and two loaves of bread");
  await expect(words).not.toContainText("Uh");
  await expect(panel.getByTestId("phrase-reading").first()).toBeVisible();
  await expect(green(panel)).toHaveCount(0);
  await expect(panel.locator("[data-pantry-to-add]")).toHaveCount(0);

  ai.control.release();
  await expect(row(panel, "rice")).toBeVisible();
  await expect(row(panel, "milk")).toContainText(/1 ?l/);
  await expect(row(panel, "bread")).toContainText("2");
  expect(
    await panel
      .locator("[data-pantry-to-add]")
      .evaluateAll((rows) => rows.map((one) => one.getAttribute("data-pantry-to-add")))
  ).toEqual(["milk", "bread", "rice"]);
  await expect(green(panel).filter({ hasText: "milk" })).toHaveCount(1);
  await expect(green(panel).filter({ hasText: "got" })).toHaveCount(0);

  // The silence after the second phrase sends no clip.
  await page.waitForTimeout(2_000);
  expect(clips()).toHaveLength(2);
  expect(clips()[0]).toMatch(/name="language"\s+en\s/);
  expect(await microphones()).toEqual(["live"]);

  await panel.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await microphones()).toEqual(["ended"]);
  await expect.poll(() => readPantryNames(stack)).toEqual(["bread", "milk", "rice"]);
});

for (const [how, close] of [
  ["Back", (panel: Locator) => panel.getByRole("button", { name: "Back" }).click()],
  ["Close", (panel: Locator) => panel.getByRole("button", { name: "Close panel" }).click()],
  ["Escape", () => page.keyboard.press("Escape")],
  ["leaving the page", () => page.goBack()],
] as const) {
  test(`the microphone is off after ${how}`, async () => {
    const panel = await speak();

    expect(await microphones()).toEqual(["live"]);
    await close(panel);
    await expect(page.getByTestId("listening-view")).toHaveCount(0);
    expect(await microphones()).toEqual(["ended"]);
  });
}

test("what was said just before Back still lands on the list", async ({ ai }) => {
  ai.control.hold();
  ai.control.enqueueTranscript(says("milk"));
  ai.control.enqueue(names("milk"));
  const panel = await speak();

  // In the middle of the first phrase.
  await page.waitForTimeout(1_700);
  expect(clips()).toHaveLength(0);
  await panel.getByRole("button", { name: "Back" }).click();
  await expect(panel.getByTestId("pantry-name")).toBeFocused();
  // Still out, so the list says so.
  await expect(panel.getByTestId("part-out")).toBeVisible();
  ai.control.release();
  await expect(row(panel, "milk")).toBeVisible();
  await expect(panel.getByTestId("part-out")).toHaveCount(0);
});

test("a clip that was not heard stays on the list after Back, to be tried again", async ({
  ai,
}) => {
  ai.control.enqueueTranscript(refuses, refuses, says("rice"));
  ai.control.enqueue(names("rice"));
  const panel = await speak();

  await expect(row(panel, "rice")).toBeVisible();
  await panel.getByRole("button", { name: "Back" }).click();
  await expect(panel.getByTestId("unread-part")).toHaveText(/^This part was not heard/);
  ai.control.enqueueTranscript(says("milk"));
  ai.control.enqueue(names("milk"));
  await panel.getByRole("button", { name: "Try again" }).click();
  await expect(row(panel, "milk")).toBeVisible();
  await expect(panel.getByTestId("unread-part")).toHaveCount(0);
});

test("a part that failed keeps its place and is tried again; no foods says so", async ({ ai }) => {
  // The server asks a refused clip a second time.
  ai.control.enqueueTranscript(refuses, refuses, says("some rice"));
  ai.control.failPermanently();
  const panel = await speak();
  const unread = panel.getByTestId("unread-part");

  await expect(unread).toHaveCount(2);
  await expect(unread.first()).toHaveText(/^This part was not heard/);
  await expect(unread.last()).toContainText("some rice");
  await panel.getByRole("button", { name: "Stop listening" }).click();
  expect(await microphones()).toEqual(["ended"]);
  // Offline neither can be tried again, and the line under the mic says why.
  await goOffline(page);
  await expect(unread.getByRole("button", { name: "Try again" }).first()).toBeDisabled();
  await expect(unread.getByRole("button", { name: "Try again" }).last()).toBeDisabled();
  await expect(panel.getByText("Speaking needs a connection")).toBeVisible();
  await page.context().setOffline(false);
  ai.control.succeedWith({ foods: ["rice"] });
  await unread.last().getByRole("button", { name: "Try again" }).click();
  await expect(row(panel, "rice")).toBeVisible();

  ai.control.succeedWith({ foods: [] });
  ai.control.enqueueTranscript(says("well, let me see"));
  await unread.getByRole("button", { name: "Try again" }).click();
  await expect(unread).toHaveCount(0);
  await expect(panel.getByTestId("heard-words")).toHaveText(/^well, let me see some rice\s*$/);

  await row(panel, "rice").getByRole("button", { name: "Don't add rice" }).click();
  ai.control.enqueueTranscript(says("well, let me see"));
  await panel.getByRole("button", { name: "Speak" }).click();
  await expect(panel.getByTestId("heard-words")).toHaveText(/^well, let me see\s*$/);
  await panel.getByRole("button", { name: "Stop listening" }).click();
  await expect(panel.getByTestId("listening-note")).toContainText("No foods heard");
});

test("the language chosen is spoken, and stays chosen on this device", async ({ ai }) => {
  const panel = await speak();
  const language = panel.getByTestId("spoken-language");

  await expect(language).toHaveText("EN");
  await language.click();
  await page.getByRole("menuitemradio", { name: "Nederlands" }).click();
  await expect(language).toHaveText("NL");
  expect(await microphones()).toEqual(["ended"]);

  await page.reload();
  const again = await speak();

  await expect(again.getByTestId("spoken-language")).toHaveText("NL");
  ai.control.enqueueTranscript(says("melk"));
  ai.control.enqueue(names("melk"));
  await expect(row(again, "melk")).toBeVisible();
  expect(clips().at(-1)).toMatch(/name="language"\s+nl\s/);
});

test("offline the mic is greyed and says why", async () => {
  await expect(page.getByTestId("add-to-pantry")).toBeEnabled();
  await goOffline(page);
  const panel = await openAddToPantry(page);

  await expect(panel.getByRole("button", { name: "Speak" })).toBeDisabled();
  await expect(panel.getByText("Scanning and speaking need a connection")).toBeVisible();
  await page.context().setOffline(false);
  await expect(panel.getByRole("button", { name: "Speak" })).toBeEnabled();
});

test("without transcription there is no mic", async () => {
  await callTrpc(stack.baseURL, stack.ownerCookies, "admin.updateTranscriptionConfig", {
    provider: "disabled",
  });
  await page.reload();
  const panel = await openAddToPantry(page);

  await expect(panel.getByRole("button", { name: "Scan or take a photo" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Speak" })).toHaveCount(0);
});
