import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { serverPackage } from "@/lib/server-package";

const { ICON_FILE_PATTERN } = await serverPackage<
  typeof import("@norish/shared-server/media/icon-file")
>("@norish/shared-server/media/icon-file");

/** Only complete, content-addressed WebPs are public and immutable. */
export async function iconResponse(file: string, directories: string[]) {
  if (!ICON_FILE_PATTERN.test(file)) {
    return NextResponse.json({ error: "Invalid icon" }, { status: 400 });
  }

  for (const dir of directories) {
    try {
      const bytes = await fs.readFile(path.join(dir, file));

      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    } catch {
      // A shipped set may also supply the icon.
    }
  }

  return NextResponse.json(
    { error: "Not found" },
    { status: 404, headers: { "Cache-Control": "no-store" } }
  );
}
