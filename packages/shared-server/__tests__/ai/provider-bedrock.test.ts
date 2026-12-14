// @vitest-environment node
/**
 * What reaches Amazon Bedrock when it is the configured AI provider.
 *
 * A Bedrock API key is a bearer token: the request must carry it as one and
 * must not fall back to AWS SigV4 signing, which would look for AWS
 * credentials a Norish server does not have.
 */

import { generateText } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createModelsFromConfig } from "@norish/shared-server/ai/runtime/providers";

const transport = vi.hoisted(() => ({ fetch: vi.fn<typeof fetch>() }));

vi.mock("@norish/shared-server/ai/runtime/transport", () => ({
  createFetchWithTimeout: () => transport.fetch,
}));

interface SentRequest {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

let sent: SentRequest[] = [];

function converseAnswer(): Response {
  return new Response(
    JSON.stringify({
      output: { message: { role: "assistant", content: [{ text: "ok" }] } },
      stopReason: "end_turn",
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
}

async function generate(config: { model: string; endpoint?: string }): Promise<SentRequest> {
  const { model } = createModelsFromConfig({
    provider: "bedrock",
    apiKey: "bedrock-api-key",
    timeoutMs: 5000,
    ...config,
  });

  await generateText({ model, prompt: "hi" });

  return sent.at(-1) as SentRequest;
}

beforeEach(() => {
  sent = [];
  transport.fetch.mockImplementation(async (url, init) => {
    sent.push({
      url: String(url),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
    });

    return converseAnswer();
  });
});

describe("Amazon Bedrock requests", () => {
  it("call the Converse API in us-east-1 with the API key as a bearer token", async () => {
    const request = await generate({ model: "global.anthropic.claude-sonnet-4-5-20250929-v1:0" });

    expect(request.url).toBe(
      `https://bedrock-runtime.us-east-1.amazonaws.com/model/${encodeURIComponent(
        "global.anthropic.claude-sonnet-4-5-20250929-v1:0"
      )}/converse`
    );
    expect(request.headers.get("authorization")).toBe("Bearer bedrock-api-key");
    expect(request.headers.has("x-amz-date")).toBe(false);
  });

  it("go to the configured endpoint's region", async () => {
    const request = await generate({
      model: "eu.amazon.nova-lite-v1:0",
      endpoint: "https://bedrock-runtime.eu-central-1.amazonaws.com/",
    });

    expect(
      request.url.startsWith("https://bedrock-runtime.eu-central-1.amazonaws.com/model/")
    ).toBe(true);
  });

  it("need an API key", () => {
    expect(() =>
      createModelsFromConfig({ provider: "bedrock", model: "amazon.nova-lite-v1:0", timeoutMs: 1 })
    ).toThrow("API Key is required for Amazon Bedrock provider");
  });
});
