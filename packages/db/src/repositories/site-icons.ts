import { and, eq, gt, inArray, isNotNull, isNull, lte, or } from "drizzle-orm";

import { db } from "@norish/db/drizzle";
import { recipes, siteIcons } from "@norish/db/schema";
import { urlHost } from "@norish/shared/lib/url-host";

function retryBefore(now: Date) {
  return new Date(now.getTime() - 30 * 24 * 60 * 60_000);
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
  const known = await db
    .select({ host: siteIcons.host })
    .from(siteIcons)
    .where(
      and(
        recipeId ? inArray(siteIcons.host, [...sites.keys()]) : undefined,
        or(isNotNull(siteIcons.file), gt(siteIcons.triedAt, retryBefore(now)))
      )
    );

  for (const { host } of known) sites.delete(host);

  return [...sites.values()];
}

/** Claim before fetching so two workers cannot visit the same site. A miss needs no further write. */
export async function claimSiteIcon(host: string, triedAt = new Date()): Promise<boolean> {
  const claimed = await db
    .insert(siteIcons)
    .values({ host, triedAt })
    .onConflictDoUpdate({
      target: siteIcons.host,
      set: { triedAt },
      setWhere: and(isNull(siteIcons.file), lte(siteIcons.triedAt, retryBefore(triedAt))),
    })
    .returning({ host: siteIcons.host });

  return claimed.length > 0;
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
