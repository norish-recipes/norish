// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { GET } from "@/app/site-icons/[file]/route";
import { expect, it } from "vitest";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { siteIconsDir, storeIcon } from "@norish/shared-server/media/icon-file";

const read = (file: string) =>
  GET(new Request("http://localhost/site-icons/" + file), {
    params: Promise.resolve({ file }),
  });

it("serves only stored WebPs by hash, immutable and public", async () => {
  const uploads = SERVER_CONFIG.UPLOADS_DIR;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "site-icon-route-"));

  SERVER_CONFIG.UPLOADS_DIR = dir;
  try {
    const file = await storeIcon(siteIconsDir(), Buffer.from("icon"));
    const response = await read(file);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("icon");
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect((await read("../" + file)).status).toBe(400);
    const missing = await read("a".repeat(32) + ".webp");

    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
  } finally {
    SERVER_CONFIG.UPLOADS_DIR = uploads;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
