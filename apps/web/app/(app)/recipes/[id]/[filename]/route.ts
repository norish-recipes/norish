import { NextResponse } from "next/server";
import { refuseUnlessViewer } from "@/lib/auth/media-session";
import { serveRecipeMedia } from "@/lib/recipe-media";
import { serverPackage } from "@/lib/server-package";

import { mediaId } from "@norish/shared/lib/recipe-media";

const { getRecipeHouseholdIds } = await serverPackage<
  typeof import("@norish/db/repositories/recipes")
>("@norish/db/repositories/recipes");
const { recipeAccessOf } = await serverPackage<typeof import("@norish/auth/permissions")>(
  "@norish/auth/permissions"
);
const { pendingRecipeMediaUploader } = await serverPackage<
  typeof import("@norish/shared-server/media/pending-recipe-media")
>("@norish/shared-server/media/pending-recipe-media");

export const runtime = "nodejs";

export async function GET(req: Request, { params }: RouteContext<"/recipes/[id]/[filename]">) {
  const { id, filename } = await params;

  // Only the database's spelling of the id: another reaches the same folder on some disks.
  if (mediaId(id) !== id) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const refused = await refuseUnlessViewer(
    req,
    async () => (await getRecipeHouseholdIds([id])).get(id) ?? null,
    () => pendingRecipeMediaUploader(id),
    async (reader, row) => (await recipeAccessOf("view", reader, new Map([[id, row]]))).has(id)
  );

  if (refused) return refused;

  // Every file is named by its content, so a URL never changes meaning;
  // `private` keeps shared caches out, since only the recipe's readers are served.
  return serveRecipeMedia(req, id, filename, "private, max-age=31536000, immutable");
}
