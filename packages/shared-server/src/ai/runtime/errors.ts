/**
 * AI Runtime failures.
 *
 * Every failure the runtime throws is one of these, and each carries whether a
 * retry could succeed — so a queue worker can stop burning attempts with
 * backoff on states that cannot change between attempts, AI having been
 * switched off being the motivating case.
 *
 * Provider failures are classified from the SDK's structured error type, not
 * by searching error messages: a provider rewording a message must not change
 * how Norish reacts to it. `isImageRefusal` is the exception: no status or
 * code says that a model takes no images, so only the provider's words can.
 */

import { InvalidResponseDataError } from "@ai-sdk/provider";
import { APICallError, NoImageGeneratedError, NoObjectGeneratedError, RetryError } from "ai";
import { APIError } from "openai";

import type { MissingSetting } from "@norish/config/zod/server-config";

export abstract class AIError extends Error {
  /** Whether the same request could succeed on a retry, without operator action. */
  abstract readonly retryable: boolean;
}

/** AI (or the feature the request needs) is switched off. */
export class AIDisabledError extends AIError {
  readonly retryable = false;

  constructor(message = "AI features are disabled. Enable them in the admin settings.") {
    super(message);
    this.name = "AIDisabledError";
  }
}

/** The configuration cannot serve the request: a missing key or endpoint. */
export class AIConfigurationError extends AIError {
  readonly retryable = false;

  constructor(message: string) {
    super(message);
    this.name = "AIConfigurationError";
  }
}

const MISSING_SETTING_NAMES = {
  apiKey: "API key",
  endpoint: "endpoint URL",
  model: "model",
} as const;

/** Why a block that lacks something is refused, before any provider is asked. */
export function missingSettingMessage(
  block: "the AI provider" | "transcription" | "image generation",
  missing: MissingSetting
): string {
  if (missing === "aiProvider")
    return `No AI provider is ready for ${block}. Set it up in admin settings.`;

  return `No ${MISSING_SETTING_NAMES[missing]} configured for ${block}. Set it in admin settings.`;
}

/** The provider (or the network in front of it) failed to answer. */
export class AIProviderError extends AIError {
  readonly retryable: boolean;

  constructor(message: string, options: { retryable: boolean; cause?: unknown }) {
    super(message, { cause: options.cause });
    this.name = "AIProviderError";
    this.retryable = options.retryable;
  }
}

/** The provider answered, but the response is unusable: schema mismatch or empty. */
export class AIResponseError extends AIError {
  // A model that answered wrong once may answer right the next time.
  readonly retryable = true;

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "AIResponseError";
  }
}

/** The provider answered and heard no speech, as in a video set to music. */
export class EmptyTranscriptError extends AIResponseError {
  constructor(message = "Transcription returned empty text.") {
    super(message);
    this.name = "EmptyTranscriptError";
  }
}

const MAX_ENDPOINT_WORDS = 300;

/** The sentence in an error body, wherever an endpoint put it. */
function sentenceIn(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value !== "object" || value === null) return undefined;
  if (Array.isArray(value)) return sentenceIn(value[0]);
  const { error, message, detail, msg } = value as Record<string, unknown>;

  return sentenceIn(message) ?? sentenceIn(error) ?? sentenceIn(detail) ?? sentenceIn(msg);
}

/** What an endpoint says in a body that is not of the SDK's shape; nothing where that is a page,
 * or quotes the request, which may be a photo. */
function endpointWords({ responseBody = "", requestBodyValues }: APICallError): string | undefined {
  let body: unknown = responseBody;

  try {
    body = JSON.parse(responseBody);
  } catch {
    if (responseBody.trimStart().startsWith("<")) return undefined;
  }
  const words = sentenceIn(body)?.slice(0, MAX_ENDPOINT_WORDS);
  const request = JSON.stringify(requestBodyValues) ?? "";
  // Any quote of 39 characters or more holds one of these whole.
  const quotes = words
    ?.match(/[^]{20}/g)
    ?.some((part) => request.includes(JSON.stringify(part).slice(1, -1)));

  return quotes ? undefined : words;
}

function describeAPICallError(error: APICallError): string {
  const status = error.statusCode;

  if (status === 401 || status === 403) {
    return "The AI provider rejected the configured API key. Check the AI configuration.";
  }

  if (status === 429) {
    return "The AI provider rate-limited the request.";
  }

  if (status != null && status >= 500 && !isImageRefusal(error)) {
    return "The AI provider failed to answer.";
  }

  // Without `data` the SDK could not read the body, and its message is the status text.
  return (error.data === undefined && endpointWords(error)) || error.message;
}

/**
 * The provider's own failure: read through a typed AI error to its cause, and
 * through the SDK's RetryError to the last attempt's error.
 */
function providerFailure(error: unknown): unknown {
  const cause = error instanceof AIError ? error.cause : error;

  return RetryError.isInstance(cause) ? cause.lastError : cause;
}

const TIMEOUT_NAMES = new Set(["TimeoutError", "HeadersTimeoutError", "BodyTimeoutError"]);

/** A timeout from `AbortSignal.timeout` or the shared transport, or an aborted request. */
function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || TIMEOUT_NAMES.has(error.name));
}

/**
 * Whether a request ran out of time, as opposed to a stopped job or any other
 * failure. Reads through a typed AI error to its cause.
 */
export function isTimedOut(error: unknown): boolean {
  const cause = error instanceof AIError ? error.cause : error;

  return cause instanceof Error && TIMEOUT_NAMES.has(cause.name);
}

/**
 * Statuses that say the provider rejected the *shape* of the request rather
 * than the caller, the credential, or its own health — the class a refused
 * structured-output request falls into.
 *
 * OpenRouter answers 404 ("no endpoints available matching your guardrail
 * restrictions") when no permitted upstream can serve a required parameter, so
 * a missing capability arrives looking like a wrong URL (#538). Both readings
 * are worth one plain-JSON retry and neither is worth a queue retry, so they
 * are classified together.
 */
export function isRequestShapeRejection(error: unknown): boolean {
  const cause = providerFailure(error);

  if (!APICallError.isInstance(cause)) return false;

  const status = cause.statusCode;

  return status === 400 || status === 404 || status === 422 || status === 501;
}

/** What may follow a refusal: its end, or the model it is about, never a size or a format. */
const OF_THE_MODEL = String.raw`(?=["'.,]|\s*$| - | (?:for|by) (?:models/|this (?:model|server)\b))`;

/** How the providers say that a model or an endpoint takes no images, by who says it. */
const IMAGE_REFUSALS = [
  // Anthropic, Together, LM Studio and Ollama; not "does not support images larger than 5 MB".
  `does not support (?:image inputs?|images|vision)${OF_THE_MODEL}`,
  // Google, Mistral and llama.cpp.
  `image input (?:modality )?is not (?:enabled|supported)${OF_THE_MODEL}`,
  // OpenAI and Azure.
  "image_url is only supported by certain models",
  // OpenRouter.
  `no endpoints found that support image input${OF_THE_MODEL}`,
  // DeepSeek; an endpoint that takes images in another form lists more than text.
  "unknown variant `image_url`, expected `text`(?! or)",
  // Ollama, for a model without its vision part.
  "missing data required for image input",
  // vLLM.
  "is not a multimodal model",
].map((wording) => new RegExp(wording, "im"));

/**
 * Whether the provider says, in its own words, that the model takes no images. Any other failure
 * of a request with images is not one, whatever its status.
 */
export function isImageRefusal(error: unknown): boolean {
  const cause = providerFailure(error);

  if (!(cause instanceof Error)) return false;

  // An endpoint whose error is not of the SDK's shape leaves its words in the body alone.
  const words = `${cause.message}\n${APICallError.isInstance(cause) ? (cause.responseBody ?? "") : ""}`;

  return IMAGE_REFUSALS.some((refusal) => refusal.test(words));
}

/**
 * Whether the provider refused the credential itself, as opposed to the
 * request or its own health — the one failure an administrator can only fix
 * by typing a different key. Reads through a typed AI error to its cause.
 */
export function isCredentialRejection(error: unknown): boolean {
  const cause = providerFailure(error);
  // A generic transcription endpoint is asked through the OpenAI client, with its own error class.
  if (cause instanceof APIError) return cause.status === 401 || cause.status === 403;
  if (!APICallError.isInstance(cause)) return false;

  return cause.statusCode === 401 || cause.statusCode === 403;
}

/**
 * How long the provider asked to be left alone before trying again, when it
 * refused a request for its rate limit (429), from its `retry-after-ms` or
 * `retry-after` header; null for any other failure. A provider that gives no
 * header gets a guess of fifteen seconds.
 */
export function rateLimitWaitMs(error: unknown): number | null {
  const cause = providerFailure(error);

  if (!APICallError.isInstance(cause) || cause.statusCode !== 429) return null;

  const headers = cause.responseHeaders ?? {};
  const ms = Number(headers["retry-after-ms"]);
  const seconds = Number(headers["retry-after"]);

  if (Number.isFinite(ms) && ms > 0) return ms;
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;

  return 15_000;
}

/**
 * Turn whatever a model call threw into a typed AI error, carrying the
 * original as `cause`.
 */
export function toAIError(error: unknown): AIError {
  if (error instanceof AIError) return error;

  // The SDK's own retries gave up: classify the last attempt, so a 429 stays a rate limit (#645).
  if (RetryError.isInstance(error)) return toAIError(error.lastError);

  if (NoObjectGeneratedError.isInstance(error)) {
    return new AIResponseError("The model's response did not match the expected shape.", {
      cause: error,
    });
  }

  if (NoImageGeneratedError.isInstance(error)) {
    // The provider answered but produced no usable image — the image-model
    // sibling of a schema mismatch, and just as worth a retry.
    return new AIResponseError("The model returned no usable image.", { cause: error });
  }

  if (InvalidResponseDataError.isInstance(error)) {
    // The Decision Model answered, but not every question, or not with a
    // usable distribution — the evaluation sibling of a schema mismatch.
    return new AIResponseError("The Decision Model's answers did not match the questions asked.", {
      cause: error,
    });
  }

  if (APICallError.isInstance(error)) {
    return new AIProviderError(describeAPICallError(error), {
      // The SDK derives this from the response itself (408/409/429/5xx).
      retryable: error.isRetryable && !isImageRefusal(error),
      cause: error,
    });
  }

  // A parser's message repeats the answer it could not read, which may be words a member said.
  if (error instanceof SyntaxError) {
    return new AIResponseError("The provider's answer could not be read.", { cause: error });
  }

  if (isTimeout(error)) {
    return new AIProviderError("The AI request timed out. The service may be overloaded.", {
      retryable: true,
      cause: error,
    });
  }

  // An unclassified failure — a socket error, a DNS failure — is worth a
  // retry: refusing to retry is reserved for states known not to change.
  return new AIProviderError(error instanceof Error ? error.message : "The AI request failed.", {
    retryable: true,
    cause: error,
  });
}
