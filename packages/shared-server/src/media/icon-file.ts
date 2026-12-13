import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { SERVER_CONFIG } from "@norish/config/env-config-server";

export const ICON_SIZE = 64;
export const ICON_FILE_PATTERN = /^[a-f0-9]{32}\.webp$/;
export const siteIconsDir = () => path.join(SERVER_CONFIG.UPLOADS_DIR, "site-icons");

export function iconFileName(icon: Buffer): string {
  return `${createHash("sha256").update(icon).digest("hex").slice(0, 32)}.webp`;
}

/** Publish complete bytes even when two sites use the same picture. */
export async function storeIcon(dir: string, icon: Buffer): Promise<string> {
  const file = iconFileName(icon);
  const draft = path.join(dir, randomUUID());

  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(draft, icon);
    await fs.rename(draft, path.join(dir, file));
  } finally {
    await fs.rm(draft, { force: true });
  }

  return file;
}
