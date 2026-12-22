import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { refuseWithoutSession } from "@/lib/auth/media-session";

import { SERVER_CONFIG } from "@norish/config/env-config-server";

export const runtime = "nodejs";

const AVATARS_DISK_DIR = path.join(SERVER_CONFIG.UPLOADS_DIR, "avatars");
const VALID_FILENAME_PATTERN = /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/;

export async function GET(req: Request, { params }: RouteContext<"/avatars/[id]">) {
  const refused = await refuseWithoutSession(req);

  if (refused) return refused;

  const { id } = await params;

  // Validate filename format to prevent path traversal
  if (!id || !VALID_FILENAME_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
  }

  // Additional safety: ensure no path separators
  if (id.includes("/") || id.includes("\\") || id.includes("..")) {
    return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
  }

  const filePath = path.join(AVATARS_DISK_DIR, id);

  // Verify the resolved path is still within the avatars directory
  const resolvedPath = path.resolve(filePath);
  const resolvedDir = path.resolve(AVATARS_DISK_DIR);
  const relative = path.relative(resolvedDir, resolvedPath);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  try {
    const file = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const type =
      ext === ".png"
        ? "image/png"
        : ext === ".webp"
          ? "image/webp"
          : ext === ".avif"
            ? "image/avif"
            : "image/jpeg";

    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": type,
        // ADR-0021: every upload mints a new filename, so the content behind a
        // given URL never changes. `private` keeps shared caches out, since
        // only a signed-in reader is served.
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  } catch (_error) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }
}
