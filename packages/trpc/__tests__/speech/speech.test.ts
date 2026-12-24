// @vitest-environment node
/** The two speech procedures through the real features and ffmpeg; only the model is mocked. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { inspect } from "node:util";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { AIProviderError, EmptyTranscriptError } from "@norish/shared-server/ai/runtime/errors";
import { getFfmpegPath } from "@norish/shared-server/media/ffmpeg";
import { SPOKEN_CLIP_MAX_BYTES, SPOKEN_CLIP_MAX_SECONDS } from "@norish/shared/contracts/uploads";

import { speechRouter } from "../../src/routers/speech";
import { router } from "../../src/trpc";
import {
  createMockAuthedContext,
  createMockCallerContext,
  createMockHousehold,
  createMockUser,
} from "../calendar/test-utils";
import { isAIEnabled } from "../mocks/permissions";

const mocks = vi.hoisted(() => ({
  generateStructured: vi.fn(),
  transcribe: vi.fn(),
  transcribes: vi.fn(),
  valkey: vi.fn(),
  runFfmpeg: vi.fn(),
  insertApiLog: vi.fn(async () => undefined),
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("@norish/shared-server/ai/runtime/runtime", () => ({
  generateStructured: mocks.generateStructured,
  transcribe: mocks.transcribe,
}));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  isTranscriptionConfigured: mocks.transcribes,
}));
vi.mock("@norish/shared-server/media/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@norish/shared-server/media/storage")>();

  mocks.runFfmpeg.mockImplementation(actual.runFfmpeg);

  return { ...actual, runFfmpeg: mocks.runFfmpeg };
});
vi.mock("@norish/db/repositories/api-logs", () => ({ insertApiLog: mocks.insertApiLog }));
vi.mock("@norish/shared-server/valkey/client", () => ({ getPublisherClient: mocks.valkey }));
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: mocks.log,
  serverLogger: mocks.log,
  videoLogger: mocks.log,
  createLogger: () => mocks.log,
}));

const PHRASE = "nog twee broden en hagelslag";

const caller = speechRouter.createCaller(
  createMockCallerContext(createMockAuthedContext(createMockUser(), createMockHousehold()))
);

/** Everything handed to any log, at every level. */
const logged = () =>
  inspect(
    Object.values(mocks.log).flatMap((level) => level.mock.calls),
    { depth: null }
  );

const uploads = mkdtempSync(join(tmpdir(), "norish-speech-uploads-"));
/** Where the scheduled cleanup sweeps what a killed process left behind. */
const sweptFolder = join(uploads, "video-temp");

SERVER_CONFIG.UPLOADS_DIR = uploads;

const leftovers = () => (existsSync(sweptFolder) ? readdirSync(sweptFolder) : []);

beforeEach(() => {
  Object.values(mocks.log).forEach((level) => level.mockClear());
  mocks.generateStructured.mockReset().mockResolvedValue({ foods: [] });
  mocks.transcribe.mockReset().mockResolvedValue(PHRASE);
  mocks.transcribes.mockReset().mockResolvedValue(true);
  isAIEnabled.mockReset().mockResolvedValue(true);
});

it("stores no answer under an operation id", async () => {
  const ctx = createMockAuthedContext(createMockUser(), createMockHousehold());
  const replayable = router({ speech: speechRouter }).createCaller({
    ...createMockCallerContext(ctx),
    operationId: "0a0b0c0d-0000-4000-8000-000000000000",
  });

  await replayable.speech.readPhrase({ phrase: PHRASE, locale: "nl" });
  expect(mocks.valkey).not.toHaveBeenCalled();
});

it("logs no word of a phrase whose request could not be read", async () => {
  const response = await fetchRequestHandler({
    endpoint: "/trpc",
    router: router({ speech: speechRouter }),
    req: new Request("http://localhost/trpc/speech.readPhrase", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"phrase":hagelslag en brood}',
    }),
    createContext: () => createMockCallerContext(createMockAuthedContext()),
  });

  expect(response.status).toBe(400);
  expect(mocks.insertApiLog).toHaveBeenCalledWith(
    expect.objectContaining({ procedure: "speech.readPhrase", errorCode: "BAD_REQUEST" })
  );
  expect(inspect(mocks.insertApiLog.mock.calls)).not.toContain("hagelslag");
  expect(logged()).toContain("BAD_REQUEST");
  expect(logged()).not.toContain("hagelslag");
});

describe("speech.readPhrase", () => {
  const read = () => caller.readPhrase({ phrase: PHRASE, locale: "nl" });

  it("answers the foods, short ones only and no more than fifty", async () => {
    mocks.generateStructured.mockResolvedValue({
      foods: [" broden ", "", "x".repeat(101), ...Array(60).fill("hagelslag")],
    });

    const foods = await read();

    expect(foods).toHaveLength(50);
    expect(foods.slice(0, 2)).toEqual(["broden", "hagelslag"]);
    expect(mocks.generateStructured).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: "spoken-foods",
        sections: ["LANGUAGE: Dutch", `THEY SAID: ${PHRASE}`],
        unlogged: true,
      })
    );
    expect(logged()).not.toContain("hagelslag");
  });

  it("answers nothing where nothing was found", async () => {
    await expect(read()).resolves.toEqual([]);
  });

  it("asks no model with AI off", async () => {
    isAIEnabled.mockResolvedValue(false);

    await expect(read()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(mocks.generateStructured).not.toHaveBeenCalled();
    expect(logged()).not.toContain("hagelslag");
  });

  it("logs no word of a failed read", async () => {
    mocks.generateStructured.mockRejectedValue(
      new AIProviderError("Model not found", { retryable: false, cause: new Error(PHRASE) })
    );

    await expect(read()).rejects.toMatchObject({ message: "Model not found" });
    expect(logged()).toContain("Model not found");
    expect(logged()).not.toContain("hagelslag");
  });
});

it.each([
  ["nl", "Dutch"],
  ["de-formal", "German"],
  ["de-informal", "German"],
  ["pt-BR", "Brazilian Portuguese"],
])("names the language of %s to the model as a photo's reading does", async (locale, language) => {
  await caller.readPhrase({ phrase: PHRASE, locale });

  expect(mocks.generateStructured.mock.calls[0]![0].sections[0]).toBe(`LANGUAGE: ${language}`);
});

describe("speech.hear", () => {
  const folder = mkdtempSync(join(tmpdir(), "norish-speech-test-"));

  /** A real clip as a browser records one. */
  function record(name: string, seconds: number, ...codec: string[]) {
    const path = join(folder, name);
    const tone = `sine=duration=${seconds}`;

    execFileSync(getFfmpegPath()!, ["-v", "error", "-f", "lavfi", "-i", tone, ...codec, path]);

    return new Uint8Array(readFileSync(path));
  }

  let webm: Uint8Array<ArrayBuffer>;

  beforeAll(() => {
    webm = record("clip.webm", 2, "-c:a", "libopus");
  });

  function form(bytes: Uint8Array<ArrayBuffer>, locale = "nl") {
    const data = new FormData();

    data.append("clip", new File([bytes], "clip", { type: "text/plain" }));
    data.append("locale", locale);

    return data;
  }

  it.each([
    ["WebM", () => webm],
    ["Ogg", () => record("clip.ogg", 2, "-c:a", "libopus")],
    ["MP4", () => record("clip.mp4", 2, "-c:a", "aac")],
  ])("hears a %s clip as MP3, with AI off too, and leaves no file", async (_type, clip) => {
    isAIEnabled.mockResolvedValue(false);
    mocks.transcribe.mockImplementation(async (path: string) => {
      expect(dirname(path)).toBe(sweptFolder);
      expect(leftovers()).toHaveLength(2);

      return PHRASE;
    });

    await expect(caller.hear(form(clip()))).resolves.toBe(PHRASE);
    expect(mocks.transcribe).toHaveBeenCalledWith(expect.stringMatching(/\.mp3$/), "nl", true);
    expect(leftovers()).toEqual([]);
    expect(logged()).not.toContain("hagelslag");
  });

  it("answers no words where none were heard", async () => {
    mocks.transcribe.mockRejectedValue(new EmptyTranscriptError());

    await expect(caller.hear(form(webm))).resolves.toBe("");
    expect(leftovers()).toEqual([]);
  });

  it.each([
    ["[BLANK_AUDIO]", ""],
    ["(silence)", ""],
    [" [Music] (applause)\n[BLANK_AUDIO] ", ""],
    // With words beside it a marker stays, as the provider wrote it.
    ["[Music] twee broden", "[Music] twee broden"],
    ["melk (halfvol)", "melk (halfvol)"],
  ])("hears %j as %j", async (transcript, words) => {
    mocks.transcribe.mockResolvedValue(transcript);

    await expect(caller.hear(form(webm))).resolves.toBe(words);
  });

  it("leaves no file and no words after a failure", async () => {
    mocks.transcribe.mockRejectedValue(
      new AIProviderError("Model not found", { retryable: false, cause: new Error(PHRASE) })
    );

    await expect(caller.hear(form(webm))).rejects.toMatchObject({ message: "Model not found" });
    expect(leftovers()).toEqual([]);
    expect(logged()).not.toContain("hagelslag");
  });

  it("refuses a clip over the size cap, one too long, and bytes that are no audio", async () => {
    const large = new Uint8Array(SPOKEN_CLIP_MAX_BYTES + 1);
    large.set(webm);
    const long = record("long.webm", SPOKEN_CLIP_MAX_SECONDS + 5, "-c:a", "libopus");

    await expect(caller.hear(form(large))).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    await expect(caller.hear(form(long))).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    await expect(caller.hear(form(new Uint8Array([1, 2, 3, 4])))).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    // A WebM by its first bytes that ffmpeg can't read.
    await expect(caller.hear(form(webm.slice(0, 8)))).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "The clip could not be read",
    });
    expect(mocks.transcribe).not.toHaveBeenCalled();
    expect(leftovers()).toEqual([]);
  });

  it("leaves no file after a conversion that times out", async () => {
    mocks.runFfmpeg.mockImplementationOnce(async (_ffmpeg: string, args: string[]) => {
      writeFileSync(args.at(-1)!, "half an MP3");
      throw new Error("ffmpeg exited with code null");
    });

    await expect(caller.hear(form(webm))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.runFfmpeg).toHaveBeenCalled();
    expect(leftovers()).toEqual([]);
  });

  it("converts nothing without transcription set up", async () => {
    mocks.transcribes.mockResolvedValue(false);

    await expect(caller.hear(form(webm))).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(mocks.transcribe).not.toHaveBeenCalled();
  });
});
