import { and, eq, inArray, isNotNull, isNull, lte, not, or } from "drizzle-orm";

import { db } from "@norish/db/drizzle";
import { recipes, siteIcons } from "@norish/db/schema";
import { urlHost } from "@norish/shared/lib/url-host";

const RETRY_AFTER_FAILURE_MS = 24 * 60 * 60_000;
const RETRY_AFTER_MISS_MS = 30 * RETRY_AFTER_FAILURE_MS;

function siteIconDue(now: Date) {
  return and(
    isNull(siteIcons.file),
    lte(siteIcons.triedAt, new Date(now.getTime() - RETRY_AFTER_FAILURE_MS)),
    or(
      eq(siteIcons.confirmedMissing, false),
      lte(siteIcons.triedAt, new Date(now.getTime() - RETRY_AFTER_MISS_MS))
    )
  );
}

function siteOrigin(url: string | null) {
  const site = url && URL.parse(url);

  return site && (site.protocol === "https:" || site.protocol === "http:") ? site.origin : null;
}

/** Keep the actual origin for fetching, but share the result across www and bare hosts. */
export async function recipeSitesDue(recipeId?: string, now = new Date()): Promise<string[]> {
  const sources = await db
    .select({ url: recipes.url })
    .from(recipes)
    .where(and(isNotNull(recipes.url), recipeId ? eq(recipes.id, recipeId) : undefined));
  const sites = new Map<string, string>();

  for (const { url } of sources) {
    const origin = siteOrigin(url);

    if (origin) sites.set(urlHost(origin), origin);
  }

  if (!sites.size) return [];
  const due = siteIconDue(now);
  const known = await db
    .select({ host: siteIcons.host })
    .from(siteIcons)
    .where(and(recipeId ? inArray(siteIcons.host, [...sites.keys()]) : undefined, due && not(due)));

  for (const { host } of known) sites.delete(host);

  return [...sites.values()];
}

/** An interrupted claim gets the short retry window even when the previous visit was a miss. */
export async function claimSiteIcon(host: string, triedAt = new Date()): Promise<boolean> {
  const claimed = await db
    .insert(siteIcons)
    .values({ host, triedAt })
    .onConflictDoUpdate({
      target: siteIcons.host,
      set: { triedAt, confirmedMissing: false },
      setWhere: siteIconDue(triedAt),
    })
    .returning({ host: siteIcons.host });

  return claimed.length > 0;
}

export async function confirmMissingSiteIcon(host: string, triedAt: Date): Promise<void> {
  await db
    .update(siteIcons)
    .set({ confirmedMissing: true })
    .where(and(eq(siteIcons.host, host), eq(siteIcons.triedAt, triedAt)));
}

export async function saveSiteIcon(host: string, file: string): Promise<void> {
  await db.update(siteIcons).set({ file }).where(eq(siteIcons.host, host));
}

export async function getSiteIconAddress(url: string | null): Promise<string | null> {
  const origin = siteOrigin(url);

  if (!origin) return null;
  const [icon] = await db
    .select({ file: siteIcons.file })
    .from(siteIcons)
    .where(eq(siteIcons.host, urlHost(origin)));

  return icon?.file ? `/site-icons/${icon.file}` : null;
}
