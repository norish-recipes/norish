import { NextResponse } from "next/server";
import { serveCookbookMedia } from "@/lib/recipe-media";
import {
  getSharedCookbookIdByToken,
  getSharedRecipeMediaCacheControl,
} from "@/lib/share-link-access";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: RouteContext<"/share/[token]/cover/[filename]">
) {
  const { token, filename } = await params;
  const cookbookId = token.trim() ? await getSharedCookbookIdByToken(token) : null;

  if (!cookbookId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return serveCookbookMedia(req, cookbookId, filename, getSharedRecipeMediaCacheControl());
}
