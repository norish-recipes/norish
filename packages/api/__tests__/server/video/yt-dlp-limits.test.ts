// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it, vi } from "vitest";

import { downloadVideo, execYtDlp, YT_DLP_TIMEOUT_MS } from "@norish/api/video/yt-dlp";

const fake = vi.hoisted(() => ({ dir: "" }));

// A yt-dlp that records its arguments, then either exits or hangs with a child of its own.
vi.mock("@norish/config/env-config-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@norish/config/env-config-server")>();
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");

  fake.dir = fs.mkdtempSync(path.join(os.tmpdir(), "yt-dlp-limits-"));
  fs.writeFileSync(
    path.join(fake.dir, "yt-dlp"),
    `#!/bin/sh
echo "$@" > "${fake.dir}/args"
case "$*" in
  *partial.example*)
    echo half > "$PWD/\${2%.%(ext)s}.mp4.part" ;;
  *hang.example*)
    sleep 300 &
    echo $! > "${fake.dir}/child-pid"
    wait ;;
esac
exit 0
`,
    { mode: 0o755 }
  );

  return {
    ...actual,
    SERVER_CONFIG: { ...actual.SERVER_CONFIG, YT_DLP_BIN_DIR: fake.dir, UPLOADS_DIR: fake.dir },
  };
});
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getVideoConfig: async () => ({}),
  getMaxVideoFileSize: async () => 52_428_800,
}));
vi.mock("@norish/shared-server/media/ffmpeg", () => ({ getFfmpegPath: () => null }));

describe("yt-dlp limits", () => {
  it("passes the configured video size as --max-filesize", async () => {
    await expect(downloadVideo("https://ok.example/v")).rejects.toThrow();

    const args = readFileSync(`${fake.dir}/args`, "utf8").split(" ");

    expect(args[args.indexOf("--max-filesize") + 1]).toBe("52428800");
  });

  it("treats a run that produced no file as a failed download", async () => {
    await expect(downloadVideo("https://ok.example/v")).rejects.toThrow(/not found|Failed/);
  });

  it("kills a hung run and its children at the timeout", async () => {
    const started = Date.now();

    await expect(execYtDlp("https://hang.example/v", [], fake.dir, 400)).rejects.toThrow(
      "timed out"
    );
    expect(Date.now() - started).toBeLessThan(5000);

    const child = Number(readFileSync(`${fake.dir}/child-pid`, "utf8"));

    await sleep(100);
    expect(() => process.kill(child, 0)).toThrow();
  });

  it("fails and removes the partial file when the download did not finish", async () => {
    await expect(downloadVideo("https://partial.example/v")).rejects.toThrow(/not found/);
    expect(readdirSync(`${fake.dir}/video-temp`)).toEqual([]);
  });

  it("allows a legitimate download ten minutes", () => {
    expect(YT_DLP_TIMEOUT_MS).toBe(600_000);
  });
});
