import { describe, expect, it } from "vitest";

import {
  bedrockControlPlaneEndpoint,
  bedrockRegion,
  normalizeAzureEndpoint,
  normalizeBedrockRuntimeEndpoint,
  normalizeOllamaEndpoint,
  normalizeOpenAICompatibleEndpoint,
} from "@norish/shared-server/ai/runtime/endpoints";

describe("endpoint normalisation", () => {
  it("drops every trailing slash before adding the path a provider needs", () => {
    expect(normalizeAzureEndpoint("https://x.openai.azure.com//")).toBe(
      "https://x.openai.azure.com/openai"
    );
    expect(normalizeAzureEndpoint("https://x.openai.azure.com/openai/")).toBe(
      "https://x.openai.azure.com/openai"
    );
    expect(normalizeOpenAICompatibleEndpoint("http://localhost:1234///")).toBe(
      "http://localhost:1234/v1"
    );
    expect(normalizeOllamaEndpoint("http://localhost:11434/api//")).toBe("http://localhost:11434");
    expect(normalizeOllamaEndpoint("http://localhost:11434")).toBe("http://localhost:11434");
  });

  it("uses an OpenAI-compatible endpoint whose path already names a version as written", () => {
    for (const endpoint of [
      "https://openrouter.ai/api/v1",
      "https://open.bigmodel.cn/api/paas/v4",
      "https://generativelanguage.googleapis.com/v1beta/openai",
      "https://gateway.ai.cloudflare.com/v1/account/gateway/compat",
    ]) {
      expect(normalizeOpenAICompatibleEndpoint(`${endpoint}/`)).toBe(endpoint);
    }
    expect(normalizeOpenAICompatibleEndpoint("https://openrouter.ai/api")).toBe(
      "https://openrouter.ai/api/v1"
    );
    expect(normalizeOpenAICompatibleEndpoint("http://v1.example.com:8080")).toBe(
      "http://v1.example.com:8080/v1"
    );
  });

  it("reaches Bedrock in us-east-1 when no endpoint is configured", () => {
    expect(bedrockRegion()).toBe("us-east-1");
    expect(normalizeBedrockRuntimeEndpoint()).toBe(
      "https://bedrock-runtime.us-east-1.amazonaws.com"
    );
    expect(bedrockControlPlaneEndpoint()).toBe("https://bedrock.us-east-1.amazonaws.com");
  });

  it("lists Bedrock models in the region the runtime endpoint names", () => {
    for (const [endpoint, region] of [
      ["https://bedrock-runtime.eu-west-1.amazonaws.com/", "eu-west-1"],
      ["https://bedrock-runtime.ap-southeast-2.amazonaws.com", "ap-southeast-2"],
      ["https://bedrock-runtime-fips.us-gov-west-1.amazonaws.com", "us-gov-west-1"],
      ["https://vpce-0abc.bedrock-runtime.eu-central-1.vpce.amazonaws.com", "eu-central-1"],
    ]) {
      expect(bedrockRegion(endpoint)).toBe(region);
      expect(bedrockControlPlaneEndpoint(endpoint)).toBe(`https://bedrock.${region}.amazonaws.com`);
    }
    expect(
      normalizeBedrockRuntimeEndpoint("https://bedrock-runtime.eu-west-1.amazonaws.com//")
    ).toBe("https://bedrock-runtime.eu-west-1.amazonaws.com");
  });

  it("falls back to the default region for an endpoint that names none", () => {
    expect(bedrockRegion("https://bedrock.internal.example")).toBe("us-east-1");
    expect(bedrockRegion("not a url")).toBe("us-east-1");
  });
});
