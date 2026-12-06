import { serveRecipeMedia } from "@/lib/recipe-media";
import { serveSharedRecipeMedia } from "@/lib/share-link-access";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: RouteContext<"/share/[token]/media/[filename]">
) {
  const { token, filename } = await params;

  return serveSharedRecipeMedia(token, null, (recipeId, cacheControl) =>
    serveRecipeMedia(req, recipeId, filename, cacheControl)
  );
}
