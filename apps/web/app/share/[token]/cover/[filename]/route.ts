import { NextResponse } from "next/server";
import { serveCookbookMedia } from "@/lib/recipe-media";
import {
  getSharedCookbookCoverByToken,
  getSharedRecipeMediaCacheControl,
} from "@/lib/share-link-access";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: RouteContext<"/share/[token]/cover/[filename]">
) {
  const { token, filename } = await params;
  const cover = token.trim() ? await getSharedCookbookCoverByToken(token) : null;

  if (!cover || cover.filename !== filename) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return serveCookbookMedia(req, cover.cookbookId, filename, getSharedRecipeMediaCacheControl());
}
