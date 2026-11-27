import { NextResponse } from "next/server";
import { serverPackage } from "@/lib/server-package";

const { getActiveShareLinkByToken, resolveSharedRecipeId } = await serverPackage<
  typeof import("@norish/db/repositories/share-links")
>("@norish/db/repositories/share-links");

/** The recipe an active link serves media of: its own, or with `recipeId` one in its cookbook now. */
export async function getSharedRecipeIdByToken(
  token: string,
  recipeId: string | null
): Promise<string | null> {
  const share = await getActiveShareLinkByToken(token, { touchLastAccessedAt: true });

  return share ? resolveSharedRecipeId(share, recipeId) : null;
}

/** The cookbook an active link names, whose cover it serves. */
export async function getSharedCookbookIdByToken(token: string): Promise<string | null> {
  return (
    (await getActiveShareLinkByToken(token, { touchLastAccessedAt: true }))?.cookbookId ?? null
  );
}

export function getSharedRecipeMediaCacheControl(): string {
  return "no-store";
}

/** A refusal or the media a shared recipe serves; each route names its own serving. */
export async function serveSharedRecipeMedia(
  token: string | undefined,
  recipeId: string | null,
  serve: (sharedRecipeId: string, cacheControl: string) => Promise<Response>
): Promise<Response> {
  const sharedRecipeId = token?.trim() ? await getSharedRecipeIdByToken(token, recipeId) : null;

  if (!sharedRecipeId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return serve(sharedRecipeId, getSharedRecipeMediaCacheControl());
}
