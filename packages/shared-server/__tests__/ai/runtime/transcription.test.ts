// @vitest-environment node
/**
 * What actually reaches each transcription provider.
 *
 * Transcription is tested at the provider-construction level: each provider is
 * pointed at a local HTTP server (or, for the two whose base URL is fixed, a
 * stub in place of the shared transport's fetch) and the assertion is that the
 * request arrives at the correct URL in the correct shape, through the shared
 * transport, with the AI timeout applied.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import type { IncomingMessage, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { TranscriptionConfig } from "@norish/config/zod/server-config";

/** When set, the shared transport's fetch is this stub instead of the network. */
const transport = vi.hoisted(() => ({ stub: null as typeof fetch | null }));

vi.mock("@norish/shared-server/ai/runtime/transport", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@norish/shared-server/ai/runtime/transport")>();

  return {
    ...actual,
    createFetchWithTimeout: (timeoutMs: number): typeof fetch => {
      const network = actual.createFetchWithTimeout(timeoutMs);

      return (url, init) => (transport.stub ?? network)(url, init);
    },
  };
});

const mockGetTranscriptionConfig = vi.fn();
const mockGetAIConfig = vi.fn();

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getTranscriptionConfig: mockGetTranscriptionConfig,
  getAIConfig: mockGetAIConfig,
}));

vi.mock("@norish/shared-server/logger", () => {
  const logger = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() };

  return { aiLogger: logger, videoLogger: logger, createLogger: vi.fn(() => logger) };
});

const { transcribe } = await import("@norish/shared-server/ai/runtime/runtime");
const { getFfmpegPath } = await import("@norish/shared-server/media/ffmpeg");
const { createModelUseLedger, runWithModelUseLedger } =
  await import("@norish/shared-server/ai/runtime/model-use-ledger");
const { forgetKeyRejection, listKeyRejections } =
  await import("@norish/shared-server/ai/runtime/key-rejections");
const { AIConfigurationError, AIDisabledError, AIResponseError, EmptyTranscriptError } =
  await import("@norish/shared-server/ai/runtime/errors");

interface CapturedRequest {
  method: string;
  url: string;
  contentType: string;
  authorization?: string;
  body: Buffer;
}

let server: Server;
let baseUrl: string;
let captured: CapturedRequest[] = [];
/** JSON body the local server answers with; set per test. */
let reply: unknown = { text: "local transcript" };
/** When set, the server records the request but never answers it. */
let holdResponses = false;
/** When set, the server answers every request with this status. */
let failStatus: number | null = null;
/** When set, the server refuses any upload that is not WAV, as mlx-serve does (#690). */
let wavOnly = false;

let audioPath: string;
/** A real, decodable MP3, for the uploads ffmpeg converts. */
let realMp3Path: string;

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "norish-transcription-"));

  audioPath = join(dir, "sample.mp3");
  writeFileSync(audioPath, Buffer.from("not real audio, providers upload bytes verbatim"));

  realMp3Path = join(dir, "tone.mp3");
  execFileSync(getFfmpegPath()!, [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "sine=duration=1",
    realMp3Path,
  ]);

  server = createServer((req: IncomingMessage, res) => {
    const chunks: Buffer[] = [];

    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      captured.push({
        method: req.method ?? "",
        url: req.url ?? "",
        contentType: req.headers["content-type"] ?? "",
        authorization: req.headers.authorization,
        body: Buffer.concat(chunks),
      });

      if (holdResponses) return;

      const refusedAsMp3 = wavOnly && !Buffer.concat(chunks).includes("WAVE");

      if (failStatus || refusedAsMp3) {
        res.writeHead(failStatus ?? 400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "`file` must be a WAV file" } }));

        return;
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(reply));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve()))
  );
});

function config(overrides: Partial<TranscriptionConfig>): TranscriptionConfig {
  return { provider: "openai", model: "whisper-1", ...overrides };
}

beforeEach(() => {
  captured = [];
  reply = { text: "local transcript" };
  holdResponses = false;
  failStatus = null;
  wavOnly = false;
  mockGetAIConfig.mockResolvedValue(null);
});

afterEach(() => {
  transport.stub = null;
});

describe("transcription requests reach the provider correctly", () => {
  it("generic-openai posts multipart form data to <endpoint>/v1/audio/transcriptions", async () => {
    mockGetTranscriptionConfig.mockResolvedValue(
      config({
        provider: "generic-openai",
        endpoint: baseUrl,
        model: "faster-whisper",
      })
    );

    const transcript = await transcribe(audioPath);

    expect(transcript).toBe("local transcript");
    expect(captured).toHaveLength(1);
    expect(captured[0]!.method).toBe("POST");
    expect(captured[0]!.url).toBe("/v1/audio/transcriptions");
    expect(captured[0]!.contentType).toMatch(/^multipart\/form-data/);

    const body = captured[0]!.body.toString("latin1");

    expect(body).toContain('name="model"');
    expect(body).toContain("faster-whisper");
    expect(body).toContain('name="file"');
    // MP3 first: the extracted audio goes up untouched.
    expect(body).toContain("not real audio, providers upload bytes verbatim");
    // No key configured means no Authorization header - not a placeholder one.
    expect(captured[0]!.authorization).toBeUndefined();
  });

  it("generic-openai sends a 16 kHz mono WAV when the endpoint refuses the MP3 (#690)", async () => {
    wavOnly = true;
    mockGetTranscriptionConfig.mockResolvedValue(
      config({
        provider: "generic-openai",
        endpoint: baseUrl,
        model: "qwen3-asr",
      })
    );

    const transcript = await transcribe(realMp3Path);

    expect(transcript).toBe("local transcript");
    expect(captured).toHaveLength(2);

    const body = captured[1]!.body;
    const wav = body.subarray(body.indexOf("RIFF"));

    expect(wav.toString("latin1", 8, 12)).toBe("WAVE");
    expect(wav.readUInt16LE(22)).toBe(1); // mono
    expect(wav.readUInt32LE(24)).toBe(16_000); // 16 kHz
    // The converted copy is removed once the endpoint has answered.
    expect(existsSync(`${realMp3Path}.16k.wav`)).toBe(false);
  });

  it("generic-openai reports the MP3's refusal when the WAV is refused too", async () => {
    failStatus = 400;
    mockGetTranscriptionConfig.mockResolvedValue(
      config({ provider: "generic-openai", endpoint: baseUrl })
    );

    await expect(transcribe(realMp3Path)).rejects.toThrow("must be a WAV file");
    expect(captured).toHaveLength(2);
  });

  it("generic-openai does not retry as WAV on a refusal that is not about the format", async () => {
    failStatus = 401;
    mockGetTranscriptionConfig.mockResolvedValue(
      config({ provider: "generic-openai", endpoint: baseUrl })
    );

    await expect(transcribe(realMp3Path)).rejects.toThrow();
    expect(captured).toHaveLength(1);
  });

  it("records the transcription model on the job's ledger", async () => {
    mockGetTranscriptionConfig.mockResolvedValue(
      config({
        provider: "generic-openai",
        endpoint: baseUrl,
        model: "faster-whisper",
      })
    );
    const ledger = createModelUseLedger();

    await runWithModelUseLedger(ledger, () => transcribe(audioPath));

    reply = { text: "" };
    await runWithModelUseLedger(ledger, () => transcribe(audioPath).catch(() => undefined));

    expect(ledger.uses).toEqual([
      { provider: "generic-openai", model: "faster-whisper", outcome: "completed" },
      { provider: "generic-openai", model: "faster-whisper", outcome: "failed" },
    ]);
  });

  it("azure posts multipart form data under the endpoint's /openai path", async () => {
    mockGetTranscriptionConfig.mockResolvedValue(
      config({
        provider: "azure",
        endpoint: baseUrl,
        apiKey: "azure-key",
        model: "whisper-deployment",
      })
    );

    const transcript = await transcribe(audioPath);

    expect(transcript).toBe("local transcript");
    expect(captured).toHaveLength(1);
    expect(captured[0]!.method).toBe("POST");
    // The /openai path suffix is appended to the configured endpoint; the
    // deployment travels in the form body, not the path.
    expect(captured[0]!.url).toBe("/openai/audio/transcriptions");
    expect(captured[0]!.contentType).toMatch(/^multipart\/form-data/);
    expect(captured[0]!.body.toString("latin1")).toContain("whisper-deployment");
  });

  it("ollama posts JSON with base64 input_audio to <endpoint>/api/generate", async () => {
    reply = { model: "whisper-audio", response: "ollama transcript", done: true };
    mockGetTranscriptionConfig.mockResolvedValue(
      config({
        provider: "ollama",
        endpoint: `${baseUrl}/`,
        model: "whisper-audio",
      })
    );

    const transcript = await transcribe(audioPath);

    expect(transcript).toBe("ollama transcript");
    expect(captured).toHaveLength(1);
    expect(captured[0]!.method).toBe("POST");
    // The trailing slash on the configured endpoint is stripped, not doubled.
    expect(captured[0]!.url).toBe("/api/generate");
    expect(captured[0]!.contentType).toMatch(/^application\/json/);

    const body = JSON.parse(captured[0]!.body.toString()) as Record<string, unknown>;

    expect(body.model).toBe("whisper-audio");
    expect(body.stream).toBe(false);
    expect(Array.isArray(body.input_audio)).toBe(true);

    const [audio] = body.input_audio as { format: string; data: string }[];

    expect(audio!.format).toBe("mp3");
    expect(Buffer.from(audio!.data, "base64").toString()).toContain("not real audio");
  });

  it("openai posts multipart form data to api.openai.com with the bearer key", async () => {
    const sent: { url: string; init?: RequestInit }[] = [];

    transport.stub = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), init });

      return new Response(JSON.stringify({ text: "openai transcript" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    mockGetTranscriptionConfig.mockResolvedValue(
      config({ provider: "openai", apiKey: "openai-key" })
    );

    const transcript = await transcribe(audioPath);

    expect(transcript).toBe("openai transcript");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe("https://api.openai.com/v1/audio/transcriptions");

    const headers = new Headers(sent[0]!.init?.headers);

    expect(headers.get("authorization")).toBe("Bearer openai-key");
    expect(sent[0]!.init?.body).toBeInstanceOf(FormData);

    const form = sent[0]!.init?.body as FormData;

    expect(form.get("model")).toBe("whisper-1");
    expect(form.get("file")).toBeInstanceOf(Blob);
  });

  it("groq posts multipart form data to api.groq.com with the bearer key", async () => {
    const sent: { url: string; init?: RequestInit }[] = [];

    transport.stub = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), init });

      return new Response(JSON.stringify({ text: "groq transcript", x_groq: { id: "req_1" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    mockGetTranscriptionConfig.mockResolvedValue(
      config({
        provider: "groq",
        apiKey: "groq-key",
        model: "whisper-large-v3",
      })
    );

    const transcript = await transcribe(audioPath);

    expect(transcript).toBe("groq transcript");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toContain("api.groq.com");
    expect(sent[0]!.url).toContain("/audio/transcriptions");

    const headers = new Headers(sent[0]!.init?.headers);

    expect(headers.get("authorization")).toBe("Bearer groq-key");

    const form = sent[0]!.init?.body as FormData;

    expect(form.get("model")).toBe("whisper-large-v3");
  });

  it("mistral posts multipart form data to api.mistral.ai with the bearer key (#644)", async () => {
    const sent: { url: string; init?: RequestInit }[] = [];

    transport.stub = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), init });

      return new Response(
        JSON.stringify({ model: "voxtral-mini-latest", text: "mistral transcript", segments: [] }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });
    mockGetTranscriptionConfig.mockResolvedValue(
      config({
        provider: "mistral",
        apiKey: "mistral-key",
        model: "voxtral-mini-latest",
      })
    );

    const transcript = await transcribe(audioPath);

    expect(transcript).toBe("mistral transcript");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe("https://api.mistral.ai/v1/audio/transcriptions");
    expect(new Headers(sent[0]!.init?.headers).get("authorization")).toBe("Bearer mistral-key");
    expect((sent[0]!.init?.body as FormData).get("model")).toBe("voxtral-mini-latest");
  });

  it("reuses the AI configuration's endpoint and key for the same provider", async () => {
    mockGetTranscriptionConfig.mockResolvedValue(config({ provider: "generic-openai" }));
    mockGetAIConfig.mockResolvedValue({
      provider: "generic-openai",
      endpoint: baseUrl,
      apiKey: "ai-config-key",
    });

    await expect(transcribe(audioPath)).resolves.toBe("local transcript");
    expect(captured).toHaveLength(1);
    expect(captured[0]!.url).toBe("/v1/audio/transcriptions");
    expect(captured[0]!.authorization).toBe("Bearer ai-config-key");
  });

  it("never sends another provider's AI key", async () => {
    mockGetAIConfig.mockResolvedValue({ provider: "openai", apiKey: "ai-config-key" });

    mockGetTranscriptionConfig.mockResolvedValue(
      config({ provider: "generic-openai", endpoint: baseUrl })
    );
    await transcribe(audioPath);
    expect(captured[0]!.authorization).toBeUndefined();

    mockGetTranscriptionConfig.mockResolvedValue(config({ provider: "groq" }));
    await expect(transcribe(audioPath)).rejects.toBeInstanceOf(AIConfigurationError);
    expect(captured).toHaveLength(1);
  });

  it.each(["openai", "groq", "mistral", "azure"] as const)(
    "tells %s the spoken language as its code, and nothing when none is given",
    async (provider) => {
      const languages: unknown[] = [];

      transport.stub = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        languages.push((init?.body as FormData).get("language"));

        return new Response(
          JSON.stringify({ text: "hi", model: "m", segments: [], x_groq: { id: "r" } }),
          {
            headers: { "content-type": "application/json" },
          }
        );
      });
      mockGetTranscriptionConfig.mockResolvedValue(
        config({ provider, apiKey: "key", endpoint: baseUrl })
      );

      await transcribe(audioPath, "pt-BR");
      await transcribe(audioPath);

      expect(languages).toEqual(["pt", null]);
    }
  );

  it("tells a generic endpoint the spoken language, in the WAV retry too", async () => {
    wavOnly = true;
    mockGetTranscriptionConfig.mockResolvedValue(
      config({ provider: "generic-openai", endpoint: baseUrl })
    );

    await transcribe(realMp3Path, "nl");
    await transcribe(realMp3Path);

    expect(
      captured.map(({ body }) => /name="language"\r\n\r\n(\w+)/.exec(body.toString("latin1"))?.[1])
    ).toEqual(["nl", "nl", undefined, undefined]);
  });

  it("remembers a refused key on its own block, from a generic endpoint too", async () => {
    mockGetTranscriptionConfig.mockResolvedValue(
      config({ provider: "generic-openai", endpoint: baseUrl, apiKey: "revoked" })
    );
    failStatus = 401;
    await transcribe(audioPath).catch(() => undefined);
    expect(await listKeyRejections()).toEqual([
      { block: "transcription_config", reason: "refused", since: expect.any(String) },
    ]);

    failStatus = null;
    await transcribe(audioPath);
    expect(await listKeyRejections()).toEqual([]);
  });

  it("says a key is missing when a generic endpoint refuses a request without one", async () => {
    const local = config({ provider: "generic-openai", endpoint: baseUrl });

    mockGetTranscriptionConfig.mockResolvedValue(local);
    mockGetAIConfig.mockResolvedValue({ provider: "openai", apiKey: "ai-config-key" });
    // Many local servers need no key, so nothing is said until one refuses.
    expect(await listKeyRejections()).toEqual([]);

    failStatus = 401;
    await transcribe(audioPath).catch(() => undefined);
    expect(await listKeyRejections()).toEqual([
      { block: "transcription_config", reason: "missing" },
    ]);

    // The AI provider's key is reused from now on, and no request has refused that one.
    mockGetAIConfig.mockResolvedValue({ provider: "generic-openai", apiKey: "ai-config-key" });
    expect(await listKeyRejections()).toEqual([]);
    await transcribe(audioPath).catch(() => undefined);
    expect(await listKeyRejections()).toMatchObject([{ reason: "refused" }]);

    // The refused key is gone, and no request without one has been refused.
    mockGetAIConfig.mockResolvedValue({ provider: "openai", apiKey: "ai-config-key" });
    expect(await listKeyRejections()).toEqual([]);

    mockGetTranscriptionConfig.mockResolvedValue({ ...local, provider: "disabled" });
    expect(await listKeyRejections()).toEqual([]);
    forgetKeyRejection("transcription_config");
  });

  it("reports an empty transcript instead of storing one", async () => {
    reply = { text: "   " };
    mockGetTranscriptionConfig.mockResolvedValue(
      config({
        provider: "generic-openai",
        endpoint: baseUrl,
      })
    );

    await expect(transcribe(audioPath)).rejects.toBeInstanceOf(EmptyTranscriptError);
  });

  it.each([
    ["generic-openai", { error: "invalid token" }],
    ["generic-openai", { text: null }],
    ["ollama", { error: "model not found" }],
  ] as const)(
    "reports an answer without a text from %s as a failure, not silence: %j",
    async (provider, body) => {
      reply = body;
      mockGetTranscriptionConfig.mockResolvedValue(
        config({ provider: provider, endpoint: baseUrl })
      );

      const error = await transcribe(audioPath).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(AIResponseError);
      expect(error).not.toBeInstanceOf(EmptyTranscriptError);
    }
  );

  it("reports no speech when the endpoint reads only the WAV and hears nothing in it", async () => {
    wavOnly = true;
    reply = { text: "" };
    mockGetTranscriptionConfig.mockResolvedValue(
      config({ provider: "generic-openai", endpoint: baseUrl })
    );

    await expect(transcribe(realMp3Path)).rejects.toBeInstanceOf(EmptyTranscriptError);
    expect(captured).toHaveLength(2);
  });

  it.each([null, config({ provider: "disabled" })])(
    "refuses without a provider call when transcription is off: %j",
    async (off) => {
      mockGetTranscriptionConfig.mockResolvedValue(off);

      await expect(transcribe(audioPath)).rejects.toBeInstanceOf(AIDisabledError);
      expect(captured).toHaveLength(0);
    }
  );

  it("refuses a cloud provider without an API key, as a non-retryable configuration error", async () => {
    mockGetTranscriptionConfig.mockResolvedValue(config({ provider: "openai", apiKey: undefined }));

    const error = await transcribe(audioPath).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(AIConfigurationError);
    expect((error as InstanceType<typeof AIConfigurationError>).retryable).toBe(false);
    expect(captured).toHaveLength(0);
  });

  it("asks Ollama on the server itself when no URL is saved, as 0.28 did", async () => {
    const asked: string[] = [];

    transport.stub = vi.fn(async (url: string | URL | Request) => {
      asked.push(String(url));

      return new Response(JSON.stringify({ response: "hi", done: true }));
    });
    mockGetTranscriptionConfig.mockResolvedValue(config({ provider: "ollama" }));

    await expect(transcribe(audioPath)).resolves.toBe("hi");
    expect(asked).toEqual(["http://localhost:11434/api/generate"]);
  });

  it("gives up on a hung endpoint within the configured AI timeout", async () => {
    // A server that accepts the connection and never answers. Before the
    // shared transport, four of the five providers would wait forever here.
    holdResponses = true;
    mockGetTranscriptionConfig.mockResolvedValue(
      config({
        provider: "generic-openai",
        endpoint: baseUrl,
      })
    );
    mockGetAIConfig.mockResolvedValue({ timeoutMs: 300 });

    const started = Date.now();
    const error = await transcribe(audioPath).catch((err: unknown) => err);

    expect(Date.now() - started).toBeLessThan(5_000);
    expect(error).toBeInstanceOf(Error);
    expect((error as { retryable?: boolean }).retryable).toBe(true);
  });
});

describe("what a transcription logs", () => {
  it.each([
    ["the provider's refusal", 400, "application/json"],
    ["an answer that is no transcript", 200, "application/json"],
  ])("never holds the audio or the answer after %s", async (_after, status) => {
    const { aiLogger } = await import("@norish/shared-server/logger");

    vi.clearAllMocks();
    mockGetTranscriptionConfig.mockResolvedValue(config({ provider: "openai", apiKey: "sk-test" }));
    transport.stub = async () =>
      new Response(status === 200 ? "hagelslag en brood {" : '{"error":{"message":"No model"}}', {
        status,
        headers: { "content-type": "application/json" },
      });

    await expect(transcribe(audioPath, "nl", true)).rejects.toThrow();

    const calls = [aiLogger.debug, aiLogger.info, aiLogger.warn, aiLogger.error].flatMap(
      (level) => vi.mocked(level).mock.calls
    );
    const logged = inspect(calls, { depth: null, showHidden: true });

    expect(logged).toContain("Transcription failed");
    expect(logged).not.toContain("hagelslag");
    expect(logged).not.toContain("requestBodyValues");
  });
});

describe("what a spoken clip's failed transcription logs", () => {
  it.each(["generic-openai", "ollama"] as const)(
    "%s: the status, and none of the provider's words",
    async (provider) => {
      const { aiLogger } = await import("@norish/shared-server/logger");

      vi.clearAllMocks();
      mockGetTranscriptionConfig.mockResolvedValue(config({ provider, endpoint: baseUrl }));
      transport.stub = async () =>
        new Response('{"error":{"message":"Heard \\"hagelslag\\""}}', {
          status: 418,
          headers: { "content-type": "application/json" },
        });

      const failure = await transcribe(audioPath, "nl", true).catch((error: Error) => error);

      const logged = inspect(
        [aiLogger.debug, aiLogger.info, aiLogger.warn, aiLogger.error].flatMap(
          (level) => vi.mocked(level).mock.calls
        ),
        { depth: null, showHidden: true }
      );

      expect(logged).toContain("statusCode: 418");
      expect(logged).not.toContain("hagelslag");
      expect((failure as Error).message).not.toContain("hagelslag");
    }
  );
});

it("keeps the provider's reason for a video's failed transcription", async () => {
  mockGetTranscriptionConfig.mockResolvedValue(config({ provider: "ollama", endpoint: baseUrl }));
  failStatus = 418;

  await expect(transcribe(audioPath)).rejects.toThrow("must be a WAV file");
});
