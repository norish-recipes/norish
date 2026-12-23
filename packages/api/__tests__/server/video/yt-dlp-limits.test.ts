// @vitest-environment node
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, describe, expect, it, vi } from "vitest";

import { downloadVideo, downloadVideoAudio, execYtDlp } from "@norish/api/video/yt-dlp";

const fake = vi.hoisted(() => ({ dir: "", limit: 52_428_800 }));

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
echo run >> "${fake.dir}/runs"
prev=; for a in "$@"; do [ "$prev" = -o ] && out=$a; prev=$a; done
case "$*" in
  *partial.example*)
    echo half > "$PWD/\${out%.%(ext)s}.mp4.part" ;;
  *component.example*)
    echo data > "$PWD/\${out%.%(ext)s}.f137.mp4" ;;
  *grow.example*)
    echo $$ > "${fake.dir}/pid"
    i=0; while [ $i -lt 40 ]; do head -c 100000 /dev/zero >> "$PWD/$out.part"; sleep 0.1; i=$((i+1)); done ;;
  *quick.example*)
    head -c 400000 /dev/zero > "$PWD/$out.mp4" ;;
  *merge.example*)
    head -c 200000 /dev/zero > "$PWD/$out.f137.mp4"
    head -c 200000 /dev/zero > "$PWD/$out.f140.m4a"
    sleep 1.5 ;;
  *flood.example*)
    yes | head -c 70000000 ;;
  *fail.example*)
    exit 1 ;;
  *hang.example*)
    sleep 5 &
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
  getMaxVideoFileSize: async () => fake.limit,
}));
vi.mock("@norish/shared-server/media/ffmpeg", () => ({ getFfmpegPath: () => null }));

it("gives yt-dlp the server's own Node to solve YouTube's signatures", async () => {
  await execYtDlp("https://example.com/v", []);

  expect(readFileSync(`${fake.dir}/args`, "utf8")).toContain(
    `--js-runtimes node:${process.execPath}`
  );
});

describe("yt-dlp limits", () => {
  afterAll(() => rmSync(fake.dir, { recursive: true, force: true }));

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
    expect(Date.now() - started).toBeLessThan(2500);

    const child = Number(readFileSync(`${fake.dir}/child-pid`, "utf8"));

    await sleep(100);
    expect(() => process.kill(child, 0)).toThrow();
  });

  it("fails and removes the partial file when the download did not finish", async () => {
    await expect(downloadVideo("https://partial.example/v")).rejects.toThrow(/not found/);
    expect(readdirSync(`${fake.dir}/video-temp`)).toEqual([]);
  });

  it("kills a run whose files pass the size limit, even without a reported length", async () => {
    fake.limit = 300_000;

    const started = Date.now();

    try {
      await expect(downloadVideo("https://grow.example/v")).rejects.toThrow(/size limit/);
    } finally {
      fake.limit = 52_428_800;
    }

    expect(Date.now() - started).toBeLessThan(3000);
    await sleep(100);
    expect(() => process.kill(Number(readFileSync(`${fake.dir}/pid`, "utf8")), 0)).toThrow();
    expect(readdirSync(`${fake.dir}/video-temp`)).toEqual([]);
  });

  it("lets files that are each under the limit but together over it finish", async () => {
    const guard = { prefix: "merge-out", maxBytes: 300_000 };

    await expect(
      execYtDlp("https://merge.example/v", ["-o", "merge-out"], fake.dir, 10_000, guard)
    ).resolves.toBeDefined();
  });

  it("fails a run that passes the size limit between two checks", async () => {
    const guard = { prefix: "quick-out", maxBytes: 300_000 };

    await expect(
      execYtDlp("https://quick.example/v", ["-o", "quick-out"], fake.dir, 10_000, guard)
    ).rejects.toThrow(/size limit/);
  });

  it("does not take a per-format component file for the finished video", async () => {
    await expect(downloadVideo("https://component.example/v")).rejects.toThrow(/not found/);
    expect(readdirSync(`${fake.dir}/video-temp`)).toEqual([]);
  });

  it("stops audio extraction at once when a limit kills the run", async () => {
    fake.limit = 300_000;
    writeFileSync(`${fake.dir}/runs`, "");

    try {
      await expect(downloadVideoAudio("https://grow.example/v")).rejects.toThrow(/size limit/);
    } finally {
      fake.limit = 52_428_800;
    }

    expect(readFileSync(`${fake.dir}/runs`, "utf8").trim().split("\n")).toHaveLength(1);
  });

  it("tries the next audio format after an ordinary failure", async () => {
    writeFileSync(`${fake.dir}/runs`, "");

    await expect(downloadVideoAudio("https://fail.example/v")).rejects.toThrow();
    expect(readFileSync(`${fake.dir}/runs`, "utf8").trim().split("\n")).toHaveLength(3);
  });

  it("rejects with the output bound when a stream overflows", async () => {
    await expect(execYtDlp("https://flood.example/v", [], fake.dir)).rejects.toThrow(
      /output passed/
    );
  });
});
