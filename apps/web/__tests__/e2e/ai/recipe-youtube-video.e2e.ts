/**
 * A recipe's YouTube video, end to end (ADR-0046).
 *
 * A cook pastes a YouTube link into the recipe form and saves; the recipe's
 * hero then leads with the video. It never plays by itself: until the reader
 * presses play the slide is YouTube's still and no player exists on the page.
 * Clearing the field and saving takes the slide away again, and a link that
 * names no video is refused before anything is saved.
 *
 * YouTube itself is never reached: the still and the player are answered by
 * stubs, so the run proves what the page asks for, not what YouTube serves.
 */
import type { Page } from "@playwright/test";

import { waitForRecipe } from "../harness/recipes";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

test.describe.configure({ mode: "serial" });

const NAME = "Smashed Cucumber Salad";
const VIDEO_ID = "dQw4w9WgXcQ";
const STEP = "Smash the cucumbers and dress them.";
const EMBED_URL = `https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&playsinline=1&rel=0`;

/** A 1x1 transparent PNG, standing in for YouTube's still. */
const STILL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64"
);

let recipeId: string;
let page: Page;

test.beforeAll(async ({ aiStack }) => {
  recipeId = await callTrpc<string>(aiStack.baseURL, aiStack.ownerCookies, "recipes.create", {
    name: NAME,
    description: null,
    url: null,
    servings: 2,
    systemUsed: "metric",
    recipeIngredients: [
      { ingredientName: "Cucumber", ingredientId: null, amount: 2, unit: null, order: 0 },
    ],
    steps: [{ step: STEP, order: 0, systemUsed: "metric" }],
    tags: [],
    cuisines: [],
    categories: ["Snack"],
    images: [],
    videos: [],
  });
  await waitForRecipe(aiStack.baseURL, aiStack.ownerCookies, recipeId);
});

test.beforeEach(async ({ page: fixturePage }) => {
  page = fixturePage;
  // On the context, not the page: the service worker fetches the still, and a
  // page route never sees a request the worker makes.
  await page
    .context()
    .route("https://i.ytimg.com/**", (route) =>
      route.fulfill({ status: 200, contentType: "image/png", body: STILL })
    );
  await page
    .context()
    .route("https://www.youtube-nocookie.com/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<p>player</p>" })
    );
});

/** A recipe page renders its phone and desktop layouts both; only one is visible. */
function poster() {
  return page.getByTestId("youtube-poster").filter({ visible: true }).first();
}

function youtubeField() {
  return page.getByRole("textbox", { name: /YouTube video/ });
}

async function openEditor() {
  await page.goto(`/recipes/edit/${recipeId}`);
  await expect(page.getByLabel("Recipe Name")).toHaveValue(NAME);
  // The form fills its lines once units load; typing before that is overwritten.
  await expect
    .poll(() =>
      page
        .locator("textarea")
        .evaluateAll((all) => all.map((el) => (el as HTMLTextAreaElement).value))
    )
    .toContain(STEP);
}

async function save() {
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
}

test("a link that names no video is refused, and nothing is saved", async () => {
  await openEditor();
  await youtubeField().fill("https://www.youtube.com/playlist?list=PL123");
  await page.getByRole("button", { name: "Save Changes" }).click();

  await expect(page.getByText("That isn't a link to a YouTube video")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/recipes/edit/${recipeId}$`));
});

test("a saved link leads the hero as a still, and no player loads until play", async () => {
  const playerRequests: string[] = [];

  page.on("request", (request) => {
    if (request.url().startsWith("https://www.youtube-nocookie.com/")) {
      playerRequests.push(request.url());
    }
  });

  await openEditor();
  await youtubeField().fill(`https://youtu.be/${VIDEO_ID}?si=shared`);
  await expect(youtubeField()).toHaveValue(`https://youtu.be/${VIDEO_ID}?si=shared`);
  await save();

  await expect(poster()).toBeVisible();
  // The still has to arrive, not just its button: the service worker answers
  // the request, so its own CSP has to let it reach YouTube.
  await expect
    .poll(() =>
      poster()
        .locator("img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth)
    )
    .toBeGreaterThan(0);
  await expect(page.locator("iframe")).toHaveCount(0);
  expect(playerRequests).toEqual([]);

  await poster().click();

  const player = page.locator("iframe").filter({ visible: true }).first();

  await expect(player).toHaveAttribute("src", EMBED_URL);
  await expect.poll(() => playerRequests).toContain(EMBED_URL);
});

test("the editor shows the saved video as a link, and clearing it takes the slide away", async () => {
  await openEditor();
  await expect(youtubeField()).toHaveValue(`https://www.youtube.com/watch?v=${VIDEO_ID}`);

  await youtubeField().fill("");
  await save();

  await expect(page.getByRole("heading", { name: NAME }).first()).toBeVisible();
  await expect(page.getByTestId("youtube-poster")).toHaveCount(0);
});
