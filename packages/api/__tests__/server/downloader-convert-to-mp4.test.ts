// @vitest-environment node
import { EventEmitter } from "events";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { convertToMp4 } from "@norish/shared-server/media/storage";

const mockState = vi.hoisted(() => ({
  fsStatMock: vi.fn(),
  fsUnlinkMock: vi.fn(),
  fsAccessMock: vi.fn(),
  spawnCalls: [] as Array<{ cmd: string; args: string[] }>,
  spawnMock: vi.fn(),
}));

vi.mock("@norish/config/env-config-server", () => ({
  SERVER_CONFIG: {
    UPLOADS_DIR: "/test/uploads",
    MAX_AVATAR_FILE_SIZE: 5 * 1024 * 1024,
    MAX_IMAGE_FILE_SIZE: 10 * 1024 * 1024,
    MAX_VIDEO_FILE_SIZE: 100 * 1024 * 1024,
  },
}));

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getMaxVideoFileSize: vi.fn().mockResolvedValue(100 * 1024 * 1024),
}));

vi.mock("@norish/shared-server/logger", () => ({
  serverLogger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("fs/promises", () => ({
  default: {
    stat: mockState.fsStatMock,
    unlink: mockState.fsUnlinkMock,
    access: mockState.fsAccessMock,
    mkdir: vi.fn(),
    writeFile: vi.fn(),
    copyFile: vi.fn(),
    rm: vi.fn(),
    readdir: vi.fn(),
  },
}));

vi.mock("sharp", () => ({
  default: vi.fn(),
}));

vi.mock("heic-convert", () => ({
  default: vi.fn(),
}));

/** What `ffmpeg -i` prints for a file; a probe names no output, so it exits with 1. */
const streams = (video: string, audio: string | null) => `Input #0, mov,mp4,m4a, from 'input.mp4':
  Metadata:
    title           : Stream #0:9: Video: vp9
  Duration: 00:01:02.60, start: 0.000000, bitrate: 48 kb/s
  Stream #0:0[0x1](und): Video: ${video} (High) (avc1 / 0x31637661), yuv420p, 64x64, 5 fps
${audio ? `  Stream #0:1[0x2](und): Audio: ${audio} (LC) (mp4a / 0x6134706D), 44100 Hz, mono` : ""}
At least one output file must be specified
`;

/** What the next probe prints. */
let probed = "";

mockState.spawnMock.mockImplementation((cmd: string, args: string[]) => {
  mockState.spawnCalls.push({ cmd, args });

  const proc = Object.assign(new EventEmitter(), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
  });
  const isProbe = args.at(-2) === "-i";

  setImmediate(() => {
    if (isProbe) proc.stderr.emit("data", Buffer.from(probed));
    proc.emit("close", isProbe ? 1 : 0);
  });

  return proc;
});

vi.mock("child_process", () => ({
  spawn: mockState.spawnMock,
}));

describe("convertToMp4", () => {
  const normalizePath = (value: string) => value.replaceAll("\\", "/");

  beforeEach(() => {
    mockState.spawnCalls.length = 0;
    probed = streams("h264", "aac");
    mockState.fsStatMock.mockResolvedValue({ size: 1234 });
    mockState.fsUnlinkMock.mockResolvedValue(undefined);
    mockState.fsAccessMock.mockRejectedValue(new Error("not found"));
  });

  it("keeps browser-compatible mp4 unchanged", async () => {
    const result = await convertToMp4("/tmp/input.mp4", "/usr/bin/ffmpeg");

    expect(result).toEqual({
      filePath: "/tmp/input.mp4",
      converted: false,
      method: "none",
      duration: 63,
      hasAudio: true,
    });
    expect(mockState.spawnCalls).toHaveLength(1);
    expect(mockState.spawnCalls[0].cmd).toBe("/usr/bin/ffmpeg");
    expect(mockState.fsStatMock).not.toHaveBeenCalled();
  });

  it("reports a video without an audio stream", async () => {
    probed = streams("h264", null);

    await expect(convertToMp4("/tmp/input.mp4", "/usr/bin/ffmpeg")).resolves.toMatchObject({
      method: "none",
      hasAudio: false,
    });
  });

  it("remuxes non-mp4 with compatible codecs", async () => {
    const result = await convertToMp4("/tmp/input.mkv", "/usr/bin/ffmpeg");

    expect(result).toEqual({
      filePath: path.join("/tmp", "input.mp4"),
      converted: true,
      method: "remux",
      duration: 63,
      hasAudio: true,
    });
    expect(mockState.spawnCalls).toHaveLength(2);
    expect(mockState.spawnCalls[0].cmd).toBe("/usr/bin/ffmpeg");
    expect(mockState.spawnCalls[1].cmd).toBe("/usr/bin/ffmpeg");
    expect(mockState.spawnCalls[1].args).toContain("-c");
    expect(mockState.spawnCalls[1].args).toContain("copy");
    expect(normalizePath(mockState.fsUnlinkMock.mock.calls[0][0])).toBe("/tmp/input.mkv");
  });

  it("transcodes mp4 when codecs are not browser-compatible", async () => {
    probed = streams("hevc", "aac");

    const result = await convertToMp4("/tmp/input.mp4", "/usr/bin/ffmpeg");

    expect(result).toEqual({
      filePath: path.join("/tmp", "input-normalized.mp4"),
      converted: true,
      method: "transcode",
      duration: 63,
      hasAudio: true,
    });
    expect(mockState.spawnCalls).toHaveLength(2);
    expect(mockState.spawnCalls[0].cmd).toBe("/usr/bin/ffmpeg");
    expect(mockState.spawnCalls[1].cmd).toBe("/usr/bin/ffmpeg");
    expect(mockState.spawnCalls[1].args).toContain("libx264");
    expect(mockState.spawnCalls[1].args).toContain("aac");
    expect(normalizePath(mockState.fsUnlinkMock.mock.calls[0][0])).toBe("/tmp/input.mp4");
  });

  it("transcodes when ffmpeg cannot read the file", async () => {
    probed = "moov atom not found";

    const result = await convertToMp4("/tmp/input.webm", "/usr/bin/ffmpeg");

    expect(result).toEqual({
      filePath: path.join("/tmp", "input.mp4"),
      converted: true,
      method: "transcode",
      duration: null,
      hasAudio: null,
    });
    expect(mockState.spawnCalls).toHaveLength(2);
    expect(mockState.spawnCalls[0].cmd).toBe("/usr/bin/ffmpeg");
    expect(mockState.spawnCalls[1].cmd).toBe("/usr/bin/ffmpeg");
    expect(mockState.spawnCalls[1].args).toContain("libx264");
  });
});
