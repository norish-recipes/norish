import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getFfmpegPath } from "@norish/shared-server/media/ffmpeg";

afterEach(() => vi.restoreAllMocks());

describe("getFfmpegPath", () => {
  it("finds the installed ffmpeg from any folder the server starts in", () => {
    vi.spyOn(process, "cwd").mockReturnValue(tmpdir());

    const found = getFfmpegPath();

    expect(found && existsSync(found)).toBe(true);
  });
});
