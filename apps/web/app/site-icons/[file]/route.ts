import { iconResponse } from "@/lib/icon-response";
import { serverPackage } from "@/lib/server-package";

const { siteIconsDir } = await serverPackage<
  typeof import("@norish/shared-server/media/icon-file")
>("@norish/shared-server/media/icon-file");

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: RouteContext<"/site-icons/[file]">) {
  const { file } = await params;

  return iconResponse(file, [siteIconsDir()]);
}
