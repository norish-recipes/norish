import { serveRecipeStepMedia } from "@/lib/recipe-media";
import { serveSharedRecipeMedia } from "@/lib/share-link-access";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: RouteContext<"/share/[token]/steps/[filename]">
) {
  const { token, filename } = await params;

  return serveSharedRecipeMedia(token, null, (recipeId, cacheControl) =>
    serveRecipeStepMedia(recipeId, filename, cacheControl)
  );
}
