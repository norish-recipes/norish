// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getRecipeFull } from "@norish/db/repositories/recipes";
import { getPublicRecipeView } from "@norish/db/repositories/share-links";
import {
  claimSiteIcon,
  confirmMissingSiteIcon,
  getSiteIconAddress,
  recipeSitesDue,
  saveSiteIcon,
} from "@norish/db/repositories/site-icons";

import { createTestRecipe, createTestUser } from "../../../helpers/db-test-helpers";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

const file = "0123456789abcdef0123456789abcdef.webp";
const first = new Date("2026-03-01T00:00:00Z");
const due = new Date("2026-03-31T00:00:00Z");

describe("site icons", () => {
  const base = new RepositoryTestBase("test_site_icons");

  beforeAll(() => base.setup());
  afterAll(() => base.teardown());

  it("remembers a miss and lets one worker try again exactly 30 days later", async () => {
    const host = "miss.test";
    const user = await createTestUser();
    const recipe = await createTestRecipe(user.id, { url: "https://www.miss.test/soup" });

    expect(await claimSiteIcon(host, first)).toBe(true);
    await confirmMissingSiteIcon(host, first);
    expect(await getSiteIconAddress(recipe.url)).toBeNull();
    const early = new Date(due.getTime() - 1);

    expect(await recipeSitesDue(recipe.id, early)).toEqual([]);
    expect(await claimSiteIcon(host, early)).toBe(false);
    expect(await recipeSitesDue(recipe.id, due)).toEqual(["https://www.miss.test"]);
    const claims = await Promise.all([claimSiteIcon(host, due), claimSiteIcon(host, due)]);

    expect(claims.sort()).toEqual([false, true]);
    expect(await claimSiteIcon(host, new Date("2026-04-01T00:00:00Z"))).toBe(true);
  });

  it("releases an unresolved claim after exactly one day", async () => {
    const user = await createTestUser();
    const recipe = await createTestRecipe(user.id, { url: "https://offline.test/loaf" });
    const tomorrow = new Date("2026-03-02T00:00:00Z");
    const early = new Date(tomorrow.getTime() - 1);

    expect(await claimSiteIcon("offline.test", first)).toBe(true);
    expect(await recipeSitesDue(recipe.id, early)).toEqual([]);
    expect(await claimSiteIcon("offline.test", early)).toBe(false);
    expect(await recipeSitesDue(recipe.id, tomorrow)).toEqual(["https://offline.test"]);
    expect(await claimSiteIcon("offline.test", tomorrow)).toBe(true);
  });

  it("gives full and shared readers the same local address only once the icon exists", async () => {
    const user = await createTestUser();
    const recipe = await createTestRecipe(user.id, { url: "https://www.bread.test/rye" });
    const read = () =>
      Promise.all([
        getRecipeFull(recipe.id),
        getPublicRecipeView(recipe.id, "/share/loaf", async () => new Map()),
      ]);

    await claimSiteIcon("bread.test");
    for (const view of await read()) expect(view?.siteIcon).toBeNull();
    await saveSiteIcon("bread.test", file);
    for (const view of await read()) expect(view?.siteIcon).toBe(`/site-icons/${file}`);
  });

  it("queues one origin per site, ignores non-web sources and never refreshes a hit", async () => {
    const user = await createTestUser();
    const recipe = await createTestRecipe(user.id, { url: "https://www.meals.test/a?q=1" });

    await createTestRecipe(user.id, { url: "https://meals.test/b" });
    const local = await createTestRecipe(user.id, { url: "file:///recipe" });
    const text = await createTestRecipe(user.id, { url: "handwritten" });

    expect(await recipeSitesDue(local.id)).toEqual([]);
    expect(await recipeSitesDue(text.id)).toEqual([]);
    expect(await recipeSitesDue(recipe.id)).toEqual(["https://www.meals.test"]);
    expect((await recipeSitesDue()).filter((site) => site.includes("meals.test"))).toHaveLength(1);
    expect(await claimSiteIcon("meals.test", first)).toBe(true);
    await saveSiteIcon("meals.test", file);
    expect(await getSiteIconAddress("https://meals.test/b")).toBe(`/site-icons/${file}`);
    expect(await claimSiteIcon("meals.test", due)).toBe(false);
    expect(await recipeSitesDue(recipe.id, due)).toEqual([]);
  });
});
