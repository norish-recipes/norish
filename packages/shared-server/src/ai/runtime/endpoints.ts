/**
 * Endpoint normalization — each rule exists exactly once.
 *
 * A configured endpoint is typed by a human, so it arrives in whichever shape
 * that provider's own documentation happens to print: with or without the
 * trailing slash, with or without the version segment. Every code path that
 * addresses the same endpoint has to agree on what it means, or the model
 * request and the connection test end up talking to different URLs — which is
 * exactly how a working OpenRouter configuration came to fail its own test
 * with a 404 while every real request succeeded (#537).
 *
 * So these live apart from the clients that use them: the provider factory, the
 * model listing, and the admin connection test all normalize through here
 * rather than each repeating the rule, and a package that only needs the rule
 * does not have to pull the AI SDK in behind it.
 */

import { withoutTrailingSlashes } from "@norish/shared/lib/helpers";

/** The Azure SDK expects the /openai path suffix on a configured endpoint. */
export function normalizeAzureEndpoint(endpoint: string): string {
  const baseUrl = withoutTrailingSlashes(endpoint);

  return baseUrl.endsWith("/openai") ? baseUrl : `${baseUrl}/openai`;
}

/**
 * OpenAI-compatible endpoints are addressed under a version segment.
 *
 * `/v1` is added when the endpoint's path names no version. One that does is
 * used as written: `…/paas/v4`, or Google's `…/v1beta/openai`.
 *
 * Both conventions people write are accepted and mean the same thing:
 * `https://openrouter.ai/api` and `https://openrouter.ai/api/v1` both address
 * `…/api/v1`, and a trailing slash never doubles the segment.
 */
export function normalizeOpenAICompatibleEndpoint(endpoint: string): string {
  const baseUrl = withoutTrailingSlashes(endpoint);

  return /\/v\d+(?:[a-z]+\d*)?(?=\/|$)/.test(baseUrl) ? baseUrl : `${baseUrl}/v1`;
}

/** Ollama is addressed at its host root, without a trailing slash or /api. */
export function normalizeOllamaEndpoint(endpoint: string): string {
  return withoutTrailingSlashes(endpoint).replace(/\/api$/, "");
}

/**
 * The region Bedrock is reached in when no endpoint is configured. A Bedrock
 * API key is not tied to a region, and the `global.` inference profiles route
 * across regions from here.
 */
export const DEFAULT_BEDROCK_REGION = "us-east-1";

/** An AWS region as it appears in a hostname: `us-east-1`, `eu-central-2`, `us-gov-west-1`. */
const AWS_REGION_IN_HOST = /(?:^|\.)([a-z]{2}(?:-gov|-iso[a-z]?)?-[a-z]+-\d+)(?:\.|$)/;

/**
 * The region a configured Bedrock endpoint names, such as `eu-west-1` for
 * `https://bedrock-runtime.eu-west-1.amazonaws.com`, or the default region
 * when there is no endpoint or its host names none.
 */
export function bedrockRegion(endpoint?: string): string {
  if (!endpoint) return DEFAULT_BEDROCK_REGION;

  try {
    return AWS_REGION_IN_HOST.exec(new URL(endpoint).hostname)?.[1] ?? DEFAULT_BEDROCK_REGION;
  } catch {
    return DEFAULT_BEDROCK_REGION;
  }
}

/** Bedrock Runtime, where models answer: the configured endpoint, or the default region's. */
export function normalizeBedrockRuntimeEndpoint(endpoint?: string): string {
  return endpoint
    ? withoutTrailingSlashes(endpoint)
    : `https://bedrock-runtime.${DEFAULT_BEDROCK_REGION}.amazonaws.com`;
}

/**
 * Bedrock's control plane, which lists models: in the configured endpoint's
 * region. A runtime endpoint is never the control plane, so this is built from
 * the region rather than from the endpoint itself.
 */
export function bedrockControlPlaneEndpoint(endpoint?: string): string {
  return `https://bedrock.${bedrockRegion(endpoint)}.amazonaws.com`;
}
