import { serveRecipeMedia } from "@/lib/recipe-media";
import { serveSharedRecipeMedia } from "@/lib/share-link-access";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: RouteContext<"/share/[token]/recipes/[recipeId]/media/[filename]">
) {
  const { token, recipeId, filename } = await params;

  return serveSharedRecipeMedia(token, recipeId, (sharedRecipeId, cacheControl) =>
    serveRecipeMedia(req, sharedRecipeId, filename, cacheControl)
  );
}
