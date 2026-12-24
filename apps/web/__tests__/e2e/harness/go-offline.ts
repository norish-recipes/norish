import type { Page } from "@playwright/test";

/** Cuts the network and has the app look again. Playwright cuts the page before its service worker,
 * and the app's own look goes through that worker: in between it still gets an answer. */
export async function goOffline(page: Page): Promise<void> {
  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
}
