// @vitest-environment node
/**
 * Transcription's settings, which releases before 0.29 kept in the encrypted video block, against a
 * real database: they move once, key included, and a video's speech goes where it went before.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { seedServerConfig } from "@norish/api/startup/seed-config";
import { upgradeSettingsFromOlderReleases } from "@norish/api/startup/upgrades";
import { processVideoRecipe } from "@norish/api/video/processor";
import { decrypt } from "@norish/config/crypto";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { ServerConfigKeys } from "@norish/config/zod/server-config";
import {
  readTestConfigRow,
  storeTestSecretConfig,
} from "@norish/db/__tests__/helpers/db-test-helpers";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { deleteConfig, setConfig } from "@norish/db/repositories/server-config";
import { listKeyRejections } from "@norish/shared-server/ai/runtime/key-rejections";
import { transcribe } from "@norish/shared-server/ai/runtime/runtime";
import { serverLogger } from "@norish/shared-server/logger";

const MASK = "••••••••";
const VIDEO = ServerConfigKeys.VIDEO_CONFIG;
const TRANSCRIPTION = ServerConfigKeys.TRANSCRIPTION_CONFIG;

/** The video block without transcription, as this release fills it in. */
const VIDEO_NOW = {
  enabled: true,
  maxLengthSeconds: 300,
  maxVideoFileSize: 100 * 1024 * 1024,
  selectThumbnail: true,
};
/** Each shape the block has had, by the first release that stored it. */
const SHAPES: [string, Record<string, unknown>][] = [
  ["0.9", { maxLengthSeconds: 300, ytDlpVersion: "2025.11.12" }],
  ["0.15.6", { maxLengthSeconds: 300, maxVideoFileSize: 104857600, ytDlpVersion: "2025.11.12" }],
  ["0.20", { maxLengthSeconds: 300, maxVideoFileSize: 104857600 }],
  ["a 0.29 RC", { maxLengthSeconds: 300, maxVideoFileSize: 104857600, selectThumbnail: true }],
];
const OWN = {
  transcriptionProvider: "groq",
  transcriptionApiKey: "groq-key",
  transcriptionModel: "whisper-large-v3",
};
const AI = { enabled: true, model: "m", temperature: 1, maxTokens: 1000, apiKey: "ai-key" };

async function boot() {
  await upgradeSettingsFromOlderReleases();
  await seedServerConfig();
}

/** A stored block: what its secret column opens to, and what the plain one shows. */
async function stored(key: typeof VIDEO | typeof TRANSCRIPTION) {
  const row = await readTestConfigRow(key);

  return { secret: JSON.parse(decrypt(row!.valueEnc!)), shown: row!.value, row: row! };
}

describe("the upgrade of transcription settings from before 0.29", () => {
  const testBase = new RepositoryTestBase("test_upgrade_transcription");
  const env = { ...SERVER_CONFIG };

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    await testBase.beforeEachTest();
    for (const key of [VIDEO, TRANSCRIPTION, ServerConfigKeys.AI_CONFIG]) await deleteConfig(key);
    // What the environment would seed, so a move that came too late shows.
    Object.assign(SERVER_CONFIG, {
      TRANSCRIPTION_PROVIDER: "openai",
      TRANSCRIPTION_API_KEY: "env-key",
      TRANSCRIPTION_MODEL: "env-model",
    });
  });

  afterAll(async () => {
    Object.assign(SERVER_CONFIG, {
      TRANSCRIPTION_PROVIDER: env.TRANSCRIPTION_PROVIDER,
      TRANSCRIPTION_API_KEY: env.TRANSCRIPTION_API_KEY,
      TRANSCRIPTION_MODEL: env.TRANSCRIPTION_MODEL,
    });
    await testBase.teardown();
  });

  it.each(SHAPES.flatMap(([from, shape]) => [true, false].map((on) => ({ from, shape, on }))))(
    "moves them out of the block of $from, key encrypted, video imports on: $on",
    async ({ shape, on }) => {
      await storeTestSecretConfig(VIDEO, { enabled: on, ...shape, ...OWN });

      await boot();

      const moved = await stored(TRANSCRIPTION);

      expect(moved.secret).toEqual({
        provider: "groq",
        apiKey: "groq-key",
        model: "whisper-large-v3",
      });
      expect(moved.shown).toEqual({ ...moved.secret, apiKey: MASK });
      expect(moved.row.isSensitive).toBe(true);
      expect(JSON.stringify(moved.row)).not.toContain("groq-key");

      const video = await stored(VIDEO);

      expect(video.secret).toEqual({ ...VIDEO_NOW, enabled: on });
      expect(video.shown).toEqual(video.secret);
    }
  );

  it("moves a block that had transcription off", async () => {
    await storeTestSecretConfig(VIDEO, {
      ...VIDEO_NOW,
      enabled: false,
      transcriptionProvider: "disabled",
      transcriptionModel: "whisper-1",
    });

    await boot();

    expect((await stored(TRANSCRIPTION)).secret).toEqual({
      provider: "disabled",
      model: "whisper-1",
    });
    expect((await stored(VIDEO)).secret).toEqual({ ...VIDEO_NOW, enabled: false });
  });

  it("seeds the block from the environment where none was ever saved", async () => {
    await boot();

    expect((await stored(TRANSCRIPTION)).secret).toEqual({
      provider: "openai",
      apiKey: "env-key",
      model: "env-model",
    });
  });

  it("runs once: a later boot keeps what an administrator saved since", async () => {
    await storeTestSecretConfig(VIDEO, { ...VIDEO_NOW, ...OWN });
    await boot();
    await setConfig(TRANSCRIPTION, { provider: "mistral", apiKey: "new-key" }, null, true);

    await boot();

    expect((await stored(TRANSCRIPTION)).secret).toEqual({
      provider: "mistral",
      apiKey: "new-key",
    });
  });

  it("finishes a move that stopped after the new block was written", async () => {
    await storeTestSecretConfig(VIDEO, { ...VIDEO_NOW, ...OWN });
    await setConfig(TRANSCRIPTION, { provider: "groq", apiKey: "groq-key" }, null, true);

    await boot();

    expect((await stored(TRANSCRIPTION)).secret).toMatchObject({
      apiKey: "groq-key",
      model: "whisper-large-v3",
    });
    expect((await stored(VIDEO)).secret).toEqual(VIDEO_NOW);
  });

  it("keeps the endpoint it borrowed from another AI provider, never that provider's key", async () => {
    await storeTestSecretConfig(ServerConfigKeys.AI_CONFIG, {
      ...AI,
      provider: "lm-studio",
      endpoint: "http://ai.lan:1234",
    });
    await storeTestSecretConfig(VIDEO, {
      ...VIDEO_NOW,
      transcriptionProvider: "generic-openai",
      transcriptionModel: "whisper-1",
    });

    await boot();

    expect((await stored(TRANSCRIPTION)).secret).toEqual({
      provider: "generic-openai",
      endpoint: "http://ai.lan:1234",
      model: "whisper-1",
    });
  });

  it.each([
    ["generic-openai", "openai", {}, true],
    ["groq", "openai", {}, true],
    ["groq", "openai", { transcriptionApiKey: "groq-key" }, false],
    ["groq", "groq", {}, false],
    ["ollama", "openai", {}, false],
    ["disabled", "openai", {}, false],
  ])("warns once where %s leaves the key of %s behind, with %j: %s", async (to, ai, own, warns) => {
    const warn = vi.spyOn(serverLogger, "warn");
    const left = () => warn.mock.calls.filter(([fields]) => Object(fields).aiProvider === ai);

    await storeTestSecretConfig(ServerConfigKeys.AI_CONFIG, { ...AI, provider: ai });
    await storeTestSecretConfig(VIDEO, {
      ...VIDEO_NOW,
      transcriptionProvider: to,
      transcriptionModel: "whisper-1",
      ...own,
    });
    await boot();
    await boot();

    expect(left()).toHaveLength(warns ? 1 : 0);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("ai-key");
    warn.mockRestore();
  });

  it("reads a saved key as present and an absent one as missing, off the masked column", async () => {
    await setConfig(TRANSCRIPTION, { provider: "groq", apiKey: "groq-key" }, null, true);
    expect(await listKeyRejections()).toEqual([]);

    await setConfig(TRANSCRIPTION, { provider: "groq", apiKey: "" }, null, true, {
      dropSecrets: ["apiKey"],
    });
    expect(await listKeyRejections()).toEqual([{ block: TRANSCRIPTION, reason: "missing" }]);

    await setConfig(ServerConfigKeys.AI_CONFIG, { ...AI, provider: "groq" }, null, true);
    expect(await listKeyRejections()).toEqual([]);
  });

  describe("and a video's speech", () => {
    const asked: { url?: string; authorization?: string; body: string }[] = [];
    let server: Server;
    let dir: string;

    beforeAll(async () => {
      dir = mkdtempSync(join(tmpdir(), "norish-upgrade-transcription-"));
      writeFileSync(join(dir, "speech.mp3"), "speech");
      server = createServer((req, res) => {
        const chunks: Buffer[] = [];

        req.on("data", (chunk: Buffer) => chunks.push(chunk));
        req.on("end", () => {
          asked.push({
            url: req.url,
            authorization: req.headers.authorization,
            body: Buffer.concat(chunks).toString("latin1"),
          });
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ text: "warm the milk" }));
        });
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    });

    afterAll(async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      rmSync(dir, { recursive: true });
    });

    it("goes to the same endpoint, key and model, while an import still asks for video on", async () => {
      await storeTestSecretConfig(ServerConfigKeys.AI_CONFIG, { ...AI, provider: "openai" });
      await storeTestSecretConfig(VIDEO, {
        ...VIDEO_NOW,
        enabled: false,
        transcriptionProvider: "generic-openai",
        transcriptionEndpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        transcriptionApiKey: "own-key",
        transcriptionModel: "faster-whisper",
      });
      await boot();

      await expect(transcribe(join(dir, "speech.mp3"))).resolves.toBe("warm the milk");
      expect(asked).toMatchObject([
        { url: "/v1/audio/transcriptions", authorization: "Bearer own-key" },
      ]);
      expect(asked[0]!.body).toContain("faster-whisper");
      await expect(
        processVideoRecipe("https://youtu.be/x", "recipe", undefined, [])
      ).rejects.toThrow("Video processing is not enabled.");
    });
  });
});
