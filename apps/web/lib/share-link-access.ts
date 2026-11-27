import { serverPackage } from "@/lib/server-package";

const { getActiveShareLinkByToken } = await serverPackage<
  typeof import("@norish/db/repositories/share-links")
>("@norish/db/repositories/share-links");

export async function getSharedRecipeByToken(token: string) {
  return getActiveShareLinkByToken(token, { touchLastAccessedAt: true });
}

export function getSharedRecipeMediaCacheControl(): string {
  return "no-store";
}
