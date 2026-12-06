/*
 * Takes the desktop recipe capture, in both themes, from a running Norish
 * instance and writes it into `assets/screenshots`, ready for
 * `pnpm --filter @norish/landing shots`. Phone captures come from the iOS app
 * (see assets/screenshots/README.md).
 *
 *   NORISH_URL=http://localhost:3000 \
 *   NORISH_EMAIL=demo@example.test NORISH_PASSWORD=... \
 *   NORISH_SCALE_RECIPE_ID=<uuid of the recipe shown scaled on the desktop> \
 *   node scripts/capture-shots.mjs
 *
 * Playwright resolves from the monorepo root. The account should already hold
 * the story described in assets/screenshots/README.md. The recipe is shown at
 * NORISH_SERVINGS (default 16). Every page is shot from its top with the pointer in a corner.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const BASE = process.env.NORISH_URL ?? "http://localhost:3000";
const EMAIL = process.env.NORISH_EMAIL;
const PASSWORD = process.env.NORISH_PASSWORD;
const SCALE_RECIPE_ID = process.env.NORISH_SCALE_RECIPE_ID;
const SERVINGS = Number(process.env.NORISH_SERVINGS ?? 16);

if (!EMAIL || !PASSWORD || !SCALE_RECIPE_ID) {
  console.error("Set NORISH_EMAIL, NORISH_PASSWORD and NORISH_SCALE_RECIPE_ID (see file header).");
  process.exit(1);
}

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "screenshots");

/** Dev-only chrome that must never end up in a capture. */
const hideDevUi = `
  nextjs-portal, next-route-announcer, #next-build-watcher, [data-nextjs-toast],
  [data-next-badge-root], [data-nextjs-dev-tools-button] { display: none !important; }
`;

const DESKTOP = { width: 1760, height: 1300 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/*
 * A screen is only worth capturing once it has stopped being a skeleton. Falls
 * through with a warning rather than throwing, so one slow screen cannot strand
 * a run, but a warning means that capture wants checking before it is committed.
 */
async function settle(page, label) {
  await page
    .waitForFunction(
      () =>
        !document.querySelector(".skeleton") &&
        [...document.images].every((image) => image.complete),
      undefined,
      { timeout: 45_000, polling: 250 }
    )
    .catch(() => console.warn(`  ! ${label} was still loading when the wait ran out`));

  // Reveal animations and image decode land just after the data does.
  await sleep(1200);
}

async function signIn(context) {
  // Auth sign-in is rate limited; wait it out rather than fail halfway.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const login = await context.request.post(`${BASE}/api/auth/sign-in/email`, {
      data: { email: EMAIL, password: PASSWORD },
    });

    if (login.status() === 200) return;
    await sleep(15_000);
  }
  throw new Error("sign-in kept failing; check credentials or rate limit");
}

const browser = await chromium.launch();

for (const theme of ["light", "dark"]) {
  {
    const viewport = DESKTOP;
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
      extraHTTPHeaders: { origin: BASE },
    });

    await signIn(context);

    const page = await context.newPage();

    await page.addInitScript((value) => window.localStorage.setItem("theme", value), theme);

    const open = async (path, label) => {
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" }).catch(() => {});
      await settle(page, label);
    };

    const shoot = async (name) => {
      await page.addStyleTag({ content: hideDevUi }).catch(() => {});
      await page.mouse.move(1, viewport.height - 1);
      await sleep(400);
      await page.screenshot({
        path: join(outDir, `${name}-${theme}.jpg`),
        type: "jpeg",
        quality: 92,
      });
      console.log("captured", `${name}-${theme}`);
    };

    await open(`/recipes/${SCALE_RECIPE_ID}`, `recipe-web-${theme}`);

    const servings = page.getByRole("button", { name: /^\d+ servings$/ }).first();

    for (let tries = 0; tries < 40; tries += 1) {
      const now = Number((await servings.textContent())?.trim());

      if (now === SERVINGS) break;
      await page
        .getByRole("button", { name: now < SERVINGS ? "More servings" : "Fewer servings" })
        .first()
        .click();
      await sleep(250);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(800);
    await shoot("recipe-web");

    await context.close();
  }
}

await browser.close();
console.log("done; now run: pnpm --filter @norish/landing shots");
