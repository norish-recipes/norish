/**
 * Amazon Bedrock model listing: the models a Bedrock API key can call.
 *
 * Newer models answer only through a cross-region inference profile, so a
 * list of foundation models alone would leave out exactly the models an
 * administrator is most likely to want. These pin the merge of the two lists.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { listModels, ModelListingError } from "../../../src/ai/providers/listing";

const FOUNDATION_MODELS = {
  modelSummaries: [
    {
      modelId: "amazon.nova-lite-v1:0",
      modelName: "Nova Lite",
      inputModalities: ["TEXT", "IMAGE", "VIDEO"],
      outputModalities: ["TEXT"],
      inferenceTypesSupported: ["ON_DEMAND", "INFERENCE_PROFILE"],
      modelLifecycle: { status: "ACTIVE" },
    },
    {
      modelId: "anthropic.claude-sonnet-4-5-20250929-v1:0",
      modelName: "Claude Sonnet 4.5",
      inputModalities: ["TEXT", "IMAGE"],
      outputModalities: ["TEXT"],
      inferenceTypesSupported: ["INFERENCE_PROFILE"],
      modelLifecycle: { status: "ACTIVE" },
    },
    {
      modelId: "mistral.mistral-7b-instruct-v0:2",
      modelName: "Mistral 7B Instruct",
      inputModalities: ["TEXT"],
      outputModalities: ["TEXT"],
      inferenceTypesSupported: ["ON_DEMAND"],
      modelLifecycle: { status: "ACTIVE" },
    },
    {
      modelId: "anthropic.claude-v2",
      modelName: "Claude",
      inputModalities: ["TEXT"],
      outputModalities: ["TEXT"],
      inferenceTypesSupported: ["ON_DEMAND"],
      modelLifecycle: { status: "LEGACY" },
    },
  ],
};

const INFERENCE_PROFILES = {
  inferenceProfileSummaries: [
    {
      inferenceProfileId: "global.anthropic.claude-sonnet-4-5-20250929-v1:0",
      inferenceProfileName: "Global Claude Sonnet 4.5",
      status: "ACTIVE",
      models: [
        {
          modelArn: "arn:aws:bedrock::foundation-model/anthropic.claude-sonnet-4-5-20250929-v1:0",
        },
      ],
    },
    {
      inferenceProfileId: "us.amazon.nova-lite-v1:0",
      inferenceProfileName: "US Nova Lite",
      status: "ACTIVE",
      models: [{ modelArn: "arn:aws:bedrock:us-east-1::foundation-model/amazon.nova-lite-v1:0" }],
    },
    {
      // Routes to an image model, which the TEXT listing does not return.
      inferenceProfileId: "us.stability.sd3-5-large-v1:0",
      inferenceProfileName: "US Stable Diffusion 3.5 Large",
      status: "ACTIVE",
      models: [
        { modelArn: "arn:aws:bedrock:us-west-2::foundation-model/stability.sd3-5-large-v1:0" },
      ],
    },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Answers the two Bedrock listing calls; records what was asked and with which headers. */
function stubBedrock(overrides: { foundation?: Response; profiles?: Response[] } = {}) {
  const profilePages = overrides.profiles ?? [json(INFERENCE_PROFILES)];
  const mock = vi.fn(async (url: string | URL, _init?: RequestInit) => {
    const href = String(url);

    if (href.includes("/foundation-models")) return overrides.foundation ?? json(FOUNDATION_MODELS);
    if (href.includes("/inference-profiles")) return profilePages.shift() ?? json({});

    return json({}, 404);
  });

  vi.stubGlobal("fetch", mock);

  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Amazon Bedrock model listing", () => {
  it("lists on-demand models and the inference profiles of text models", async () => {
    stubBedrock();

    const models = await listModels("bedrock", { apiKey: "bedrock-key" });

    expect(models).toEqual([
      { id: "amazon.nova-lite-v1:0", name: "Nova Lite", supportsVision: true },
      {
        id: "global.anthropic.claude-sonnet-4-5-20250929-v1:0",
        name: "Global Claude Sonnet 4.5",
        supportsVision: true,
      },
      {
        id: "mistral.mistral-7b-instruct-v0:2",
        name: "Mistral 7B Instruct",
        supportsVision: false,
      },
      { id: "us.amazon.nova-lite-v1:0", name: "US Nova Lite", supportsVision: true },
    ]);
  });

  it("leaves out a model that answers only through a profile, and legacy models", async () => {
    stubBedrock();

    const ids = (await listModels("bedrock", { apiKey: "bedrock-key" })).map((m) => m.id);

    expect(ids).not.toContain("anthropic.claude-sonnet-4-5-20250929-v1:0");
    expect(ids).not.toContain("anthropic.claude-v2");
    expect(ids).not.toContain("us.stability.sd3-5-large-v1:0");
  });

  it("asks the control plane in the endpoint's region with the key as a bearer token", async () => {
    const mock = stubBedrock();

    await listModels("bedrock", {
      apiKey: "bedrock-key",
      endpoint: "https://bedrock-runtime.eu-west-1.amazonaws.com",
    });

    const urls = mock.mock.calls.map(([url]) => String(url));

    expect(urls).toContain(
      "https://bedrock.eu-west-1.amazonaws.com/foundation-models?byOutputModality=TEXT"
    );
    expect(urls).toContain(
      "https://bedrock.eu-west-1.amazonaws.com/inference-profiles?type=SYSTEM_DEFINED&maxResults=1000"
    );
    for (const [, init] of mock.mock.calls) {
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer bedrock-key");
    }
  });

  it("follows the inference profiles' pages", async () => {
    const [first, second] = INFERENCE_PROFILES.inferenceProfileSummaries;
    const mock = stubBedrock({
      profiles: [
        json({ inferenceProfileSummaries: [first], nextToken: "page-2" }),
        json({ inferenceProfileSummaries: [second] }),
      ],
    });

    const ids = (await listModels("bedrock", { apiKey: "bedrock-key" })).map((m) => m.id);

    expect(ids).toContain(first?.inferenceProfileId);
    expect(ids).toContain(second?.inferenceProfileId);
    expect(mock.mock.calls.map(([url]) => String(url))).toContain(
      "https://bedrock.us-east-1.amazonaws.com/inference-profiles?type=SYSTEM_DEFINED&maxResults=1000&nextToken=page-2"
    );
  });

  it("reports a rejected key rather than an empty list", async () => {
    stubBedrock({ foundation: json({ message: "Invalid API Key format" }, 403) });

    const error = await listModels("bedrock", { apiKey: "bad-key" }).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ModelListingError);
    expect((error as ModelListingError).status).toBe(403);
    expect((error as ModelListingError).provider).toBe("Amazon Bedrock");
  });

  it("asks nothing without a key", async () => {
    const mock = stubBedrock();

    expect(await listModels("bedrock", {})).toEqual([]);
    expect(mock).not.toHaveBeenCalled();
  });
});
