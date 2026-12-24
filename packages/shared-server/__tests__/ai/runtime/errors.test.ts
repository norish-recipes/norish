// @vitest-environment node
/**
 * AI Runtime failure classification.
 *
 * Provider failures are classified from the SDK's structured error type —
 * status codes and the SDK's own retryability — never by searching error
 * messages, so a provider rewording a message cannot change how Norish
 * reacts to it. Each typed error carries whether a retry could succeed.
 */

import { APICallError, NoObjectGeneratedError, RetryError } from "ai";
import { APIError } from "openai";
import { describe, expect, it } from "vitest";

import {
  AIConfigurationError,
  AIDisabledError,
  AIProviderError,
  AIResponseError,
  isCredentialRejection,
  rateLimitWaitMs,
  toAIError,
} from "@norish/shared-server/ai/runtime/errors";

function apiCallError(statusCode: number, message = "provider said no"): APICallError {
  return new APICallError({
    message,
    url: "https://provider.example/v1/chat/completions",
    requestBodyValues: {},
    statusCode,
    responseBody: "{}",
    isRetryable:
      statusCode === 408 || statusCode === 409 || statusCode === 429 || statusCode >= 500,
  });
}

describe("toAIError", () => {
  it("passes an AIError through unchanged", () => {
    const original = new AIDisabledError();

    expect(toAIError(original)).toBe(original);
  });

  it("marks a schema-mismatch response as retryable and keeps the SDK error as cause", () => {
    const sdkError = new NoObjectGeneratedError({
      message: "No object generated",
      text: "not json",
      response: { id: "resp", timestamp: new Date(0), modelId: "test-model" },
      usage: {
        inputTokens: undefined,
        inputTokenDetails: {
          noCacheTokens: undefined,
          cacheReadTokens: undefined,
          cacheWriteTokens: undefined,
        },
        outputTokens: undefined,
        outputTokenDetails: { textTokens: undefined, reasoningTokens: undefined },
        totalTokens: undefined,
      },
      finishReason: "stop",
    });

    const error = toAIError(sdkError);

    expect(error).toBeInstanceOf(AIResponseError);
    expect(error.retryable).toBe(true);
    expect(error.cause).toBe(sdkError);
  });

  it("marks an authentication failure as not retryable, from the status code", () => {
    const error = toAIError(apiCallError(401));

    expect(error).toBeInstanceOf(AIProviderError);
    expect(error.retryable).toBe(false);
    expect(error.message).toContain("API key");
  });

  it("marks a rate limit as retryable, from the status code", () => {
    const error = toAIError(apiCallError(429));

    expect(error.retryable).toBe(true);
    expect(error.message).toContain("rate-limited");
  });

  it("classifies the last attempt once the SDK's own retries give up on a rate limit (#645)", () => {
    const rateLimited = apiCallError(429);
    const exhausted = new RetryError({
      message: "Failed after 3 attempts.",
      reason: "maxRetriesExceeded",
      errors: [apiCallError(429), apiCallError(429), rateLimited],
    });

    const error = toAIError(exhausted);

    expect(error).toBeInstanceOf(AIProviderError);
    expect(error.message).toBe("The AI provider rate-limited the request.");
    expect(error.cause).toBe(rateLimited);
    expect(rateLimitWaitMs(error)).toBe(15_000);
    expect(rateLimitWaitMs(exhausted)).toBe(15_000);
  });

  it("reads a refused key through the SDK's RetryError", () => {
    const exhausted = new RetryError({
      message: "Failed after 2 attempts.",
      reason: "errorNotRetryable",
      errors: [apiCallError(503), apiCallError(401)],
    });

    expect(isCredentialRejection(exhausted)).toBe(true);
    expect(toAIError(exhausted).retryable).toBe(false);
  });

  it("marks a provider 5xx as retryable", () => {
    const error = toAIError(apiCallError(503));

    expect(error.retryable).toBe(true);
  });

  it("keeps the provider's own message for a plain 400, without inspecting it", () => {
    const error = toAIError(apiCallError(400, "temperature is not supported"));

    expect(error).toBeInstanceOf(AIProviderError);
    expect(error.retryable).toBe(false);
    expect(error.message).toBe("temperature is not supported");
  });

  it("marks a timeout as retryable", () => {
    const timeout = new DOMException("The operation timed out.", "TimeoutError");

    const error = toAIError(timeout);

    expect(error).toBeInstanceOf(AIProviderError);
    expect(error.retryable).toBe(true);
    expect(error.message).toContain("timed out");
  });

  it("treats an unclassified failure as retryable", () => {
    const error = toAIError(new Error("socket hang up"));

    expect(error).toBeInstanceOf(AIProviderError);
    expect(error.retryable).toBe(true);
    expect(error.message).toBe("socket hang up");
  });
});

describe("isCredentialRejection", () => {
  it.each([
    [401, true],
    [403, true],
    [400, false],
  ])("reads the OpenAI client's own %s too: %s", (status, refused) => {
    const error = APIError.generate(status, undefined, "refused", new Headers());

    expect(isCredentialRejection(error)).toBe(refused);
  });
});

describe("the hierarchy's retryability", () => {
  it("never retries AI having been switched off or misconfigured", () => {
    expect(new AIDisabledError().retryable).toBe(false);
    expect(new AIConfigurationError("no key").retryable).toBe(false);
  });

  it("always retries an unusable response", () => {
    expect(new AIResponseError("empty").retryable).toBe(true);
  });
});
