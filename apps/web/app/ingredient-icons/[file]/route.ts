import path from "node:path";
import { iconResponse } from "@/lib/icon-response";
import { serverPackage } from "@/lib/server-package";

const { iconSetDir, ownIconsDir } = await serverPackage<
  typeof import("@norish/shared-server/media/ingredient-icon")
>("@norish/shared-server/media/ingredient-icon");

export const runtime = "nodejs";

/**
 * Ingredient Icons, own and shipped, at one address each. A file is named for
 * its content, so the bytes behind an address never change and every cache
 * may keep them for good (ADR-0021). An icon is a generic picture of a food
 * and carries no household's data, so the route sits outside the auth proxy
 * and a shared recipe read signed out shows its icons too.
 */
export async function GET(_req: Request, { params }: RouteContext<"/ingredient-icons/[file]">) {
  const { file } = await params;

  return iconResponse(file, [ownIconsDir(), path.join(iconSetDir(), "icons")]);
}
