import { serveRecipeStepMedia } from "@/lib/recipe-media";
import { serveSharedRecipeMedia } from "@/lib/share-link-access";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: RouteContext<"/share/[token]/recipes/[recipeId]/steps/[filename]">
) {
  const { token, recipeId, filename } = await params;

  return serveSharedRecipeMedia(token, recipeId, (sharedRecipeId, cacheControl) =>
    serveRecipeStepMedia(sharedRecipeId, filename, cacheControl)
  );
}
