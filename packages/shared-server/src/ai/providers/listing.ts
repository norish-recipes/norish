/**
 * AI Provider Listing - List available models from providers.
 */

import { Ollama } from "ollama";

import type { TranscriptionProvider } from "@norish/config/zod/server-config";
import { aiLogger } from "@norish/shared-server/logger";

import type { AIProvider, AvailableModel } from "../runtime/types";
import {
  bedrockControlPlaneEndpoint,
  normalizeOllamaEndpoint,
  normalizeOpenAICompatibleEndpoint,
} from "../runtime/endpoints";

// ============================================================================
// Constants
// ============================================================================

/** Keywords for identifying audio/transcription models. */
const AUDIO_MODEL_KEYWORDS = ["whisper", "audio", "speech", "transcri", "voice", "voxtral"];

/** How each provider is named back to the administrator who configured it. */
const PROVIDER_LABELS: Record<string, string> = {
  openai: "OpenAI",
  azure: "Azure OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  perplexity: "Perplexity",
  groq: "Groq",
  ollama: "Ollama",
  "lm-studio": "LM Studio",
  "generic-openai": "The endpoint",
  bedrock: "Amazon Bedrock",
};

function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider;
}

/**
 * A provider that was asked and refused, or could not be reached at all.
 *
 * Distinct from the empty list, which means "there is nothing to ask with yet".
 * Collapsing the two is how a rejected API key came to look identical to a
 * broken feature: the administrator sees an empty dropdown either way and has
 * nothing to act on.
 *
 * Carries the parts as well as a sentence, because the sentence the reader sees
 * is the UI's to write in their language.
 */
export class ModelListingError extends Error {
  readonly provider: string;

  constructor(
    provider: string,
    readonly status?: number,
    readonly statusText?: string
  ) {
    const label = providerLabel(provider);

    super(
      status
        ? `${label} refused the model list request (${status}${statusText ? ` ${statusText}` : ""})`
        : `Could not reach ${label} to list models`
    );
    this.provider = label;
    this.name = "ModelListingError";
  }
}

/**
 * Check if a model ID/name matches audio model keywords.
 */
function isAudioModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();

  // Text-to-speech models speak, they do not transcribe: Mistral's are named voxtral-*-tts.
  return AUDIO_MODEL_KEYWORDS.some((kw) => lower.includes(kw)) && !lower.includes("tts");
}

// ============================================================================
// Generic Fetch Helper
// ============================================================================

interface FetchModelsOptions {
  url: string;
  headers?: Record<string, string>;
  timeout?: number;
  /** Path to models array in response (e.g., "data" or "models") */
  dataPath?: "data" | "models";
  /** Provider name for logging */
  provider: string;
}

interface RawModel {
  id: string;
  name?: string;
  display_name?: string;
  displayName?: string;
  owned_by?: string;
  active?: boolean;
  capabilities?: {
    completion_chat?: boolean;
    vision?: boolean;
  };
  supportedGenerationMethods?: string[];
}

/**
 * Generic fetch helper for model listing APIs.
 * Handles common error handling, timeout, and logging.
 */
async function fetchModelsRaw(options: FetchModelsOptions): Promise<RawModel[]> {
  const { dataPath = "data", ...request } = options;
  const data = await fetchListing(request);

  if (!data || typeof data !== "object") {
    return [];
  }

  const models = (data as Record<string, unknown>)[dataPath];

  return Array.isArray(models) ? (models as RawModel[]) : [];
}

/**
 * One listing request's JSON body, with a refusal or an unreachable provider
 * raised as a ModelListingError.
 */
async function fetchListing(options: Omit<FetchModelsOptions, "dataPath">): Promise<unknown> {
  const { url, headers = {}, timeout = 10000, provider } = options;

  try {
    const response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(timeout),
    });

    if (!response.ok) {
      aiLogger.debug({ status: response.status, provider }, `${provider} models request failed`);

      throw new ModelListingError(provider, response.status, response.statusText);
    }

    return await response.json();
  } catch (error) {
    if (error instanceof ModelListingError) {
      throw error;
    }

    aiLogger.debug({ err: error, provider }, `Failed to list ${provider} models`);

    throw new ModelListingError(provider);
  }
}

// ============================================================================
// Provider-Specific Model Transformers
// ============================================================================

type ModelFilter = (m: RawModel) => boolean;
type ModelMapper = (m: RawModel) => AvailableModel;

// ============================================================================
// Provider Configurations
// ============================================================================

/** What a model is listed for: the AI settings' text models, or Image Generation's. */
export type ModelPurpose = "text" | "image";

interface ProviderConfig {
  url: string | ((apiKey: string) => string);
  headers: (apiKey: string) => Record<string, string>;
  dataPath?: "data" | "models";
  filter?: ModelFilter;
  /**
   * Which of the provider's models can draw, by the names its image models
   * go by. A suggestion only (ADR-0014): the field still takes any name, so a
   * new image model this does not know is typed rather than refused. A
   * provider with none lists nothing for Image Generation.
   */
  imageFilter?: ModelFilter;
  mapper: ModelMapper;
}

const providerConfigs: Record<string, ProviderConfig> = {
  openai: {
    url: "https://api.openai.com/v1/models",
    headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
    filter: (m) => {
      const id = m.id.toLowerCase();

      return (
        !id.includes("embedding") &&
        !id.includes("whisper") &&
        !id.includes("tts") &&
        !id.includes("dall-e") &&
        !id.includes("davinci") &&
        !id.includes("babbage") &&
        !id.includes("curie") &&
        !id.includes("ada") &&
        !id.startsWith("ft:")
      );
    },
    // The names @ai-sdk/openai itself reads as image models.
    imageFilter: (m) => /^(dall-e-|gpt-image-|chatgpt-image-)/.test(m.id.toLowerCase()),
    mapper: (m) => ({
      id: m.id,
      name: m.id,
      supportsVision:
        m.id.includes("gpt-4") ||
        m.id.includes("gpt-5") ||
        m.id.includes("gpt-6") ||
        m.id.includes("o1"),
    }),
  },

  mistral: {
    url: "https://api.mistral.ai/v1/models",
    headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
    filter: (m) => m.capabilities?.completion_chat !== false && !m.id.startsWith("ft:"),
    mapper: (m) => ({
      id: m.id,
      name: m.id,
      supportsVision: m.capabilities?.vision === true || m.id.toLowerCase().includes("pixtral"),
    }),
  },

  anthropic: {
    url: "https://api.anthropic.com/v1/models",
    headers: (apiKey) => ({ "x-api-key": apiKey, "anthropic-version": "2023-06-01" }),
    mapper: (m) => ({
      id: m.id,
      name: m.display_name || m.id,
      supportsVision: true, // All current Anthropic models support vision
    }),
  },

  groq: {
    url: "https://api.groq.com/openai/v1/models",
    headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
    filter: (m) => {
      const id = m.id.toLowerCase();

      return m.active !== false && !id.includes("whisper");
    },
    mapper: (m) => ({
      id: m.id,
      name: m.id,
      supportsVision: m.id.toLowerCase().includes("vision"),
    }),
  },

  google: {
    url: (apiKey) => `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
    headers: () => ({}),
    dataPath: "models",
    filter: (m) => m.supportedGenerationMethods?.includes("generateContent") ?? false,
    // @ai-sdk/google draws with Gemini image models only ("gemini-2.5-flash-image"), not Imagen.
    imageFilter: (m) => /^(models\/)?gemini-.*-image/.test((m.name || m.id).toLowerCase()),
    mapper: (m) => {
      // name format is "models/gemini-1.5-flash" - extract just the model ID
      const id = (m.name || m.id).replace("models/", "");

      return {
        id,
        name: m.displayName || id,
        supportsVision: true, // All Gemini models support vision
      };
    },
  },

  deepseek: {
    url: "https://api.deepseek.com/models",
    headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
    mapper: (m) => ({
      id: m.id,
      name: m.id,
      supportsVision: false, // DeepSeek models don't support vision yet
    }),
  },
};

/**
 * List models using provider config.
 */
async function listModelsWithConfig(
  provider: string,
  apiKey: string,
  purpose: ModelPurpose
): Promise<AvailableModel[]> {
  const config = providerConfigs[provider];

  if (!config) return [];
  const filter = purpose === "image" ? config.imageFilter : config.filter;

  if (purpose === "image" && !filter) return [];

  const url = typeof config.url === "function" ? config.url(apiKey) : config.url;
  const models = await fetchModelsRaw({
    url,
    headers: config.headers(apiKey),
    dataPath: config.dataPath,
    provider,
  });

  let result = models;

  if (filter) {
    result = result.filter(filter);
  }

  const mapped = result.map(config.mapper).sort((a, b) => a.id.localeCompare(b.id));

  aiLogger.debug({ count: mapped.length, provider }, `${provider} models listed`);

  return mapped;
}

// ============================================================================
// Ollama (uses official client)
// ============================================================================

/** Vision model family keywords from Ollama model metadata. */
const VISION_FAMILIES = ["clip", "mllama"];

/** Vision model name keywords as a fallback heuristic. */
const VISION_NAME_KEYWORDS = ["llava", "vision", "bakllava"];

/**
 * Detect if an Ollama model supports vision from its metadata + name.
 */
function isVisionModel(name: string, families?: string[]): boolean {
  if (families?.some((f) => VISION_FAMILIES.includes(f.toLowerCase()))) return true;

  const lower = name.toLowerCase();

  return VISION_NAME_KEYWORDS.some((kw) => lower.includes(kw));
}

/**
 * List available models from Ollama using the official client.
 */
export async function listOllamaModels(endpoint: string): Promise<AvailableModel[]> {
  try {
    const client = new Ollama({ host: normalizeOllamaEndpoint(endpoint) });
    const response = await client.list();

    return response.models.map((m) => ({
      id: m.name,
      name: m.name,
      supportsVision: isVisionModel(m.name, m.details?.families),
    }));
  } catch (error) {
    aiLogger.debug({ err: error }, "Failed to list Ollama models");

    throw new ModelListingError("ollama");
  }
}

// ============================================================================
// OpenAI-Compatible (endpoint-based)
// ============================================================================

/**
 * List available models from an OpenAI-compatible endpoint (LM Studio, etc.).
 */
export async function listOpenAICompatibleModels(
  endpoint: string,
  apiKey?: string
): Promise<AvailableModel[]> {
  const headers: Record<string, string> = {};

  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  const models = await fetchModelsRaw({
    url: `${normalizeOpenAICompatibleEndpoint(endpoint)}/models`,
    headers,
    timeout: 5000,
    provider: "generic-openai",
  });

  return models.map((m) => ({
    id: m.id,
    name: m.id,
    supportsVision: m.id.toLowerCase().includes("vision") || m.id.toLowerCase().includes("llava"),
  }));
}

// ============================================================================
// Amazon Bedrock (foundation models and inference profiles)
// ============================================================================

interface BedrockFoundationModel {
  modelId: string;
  modelName?: string;
  inputModalities?: string[];
  outputModalities?: string[];
  inferenceTypesSupported?: string[];
  modelLifecycle?: { status?: string };
}

interface BedrockInferenceProfile {
  inferenceProfileId: string;
  inferenceProfileName?: string;
  status?: string;
  models?: { modelArn?: string }[];
}

/** Enough pages of inference profiles for every region today, without looping on a bad token. */
const BEDROCK_PROFILE_PAGES = 5;

/** `anthropic.claude-sonnet-4-5-…` from `arn:aws:bedrock:us-east-1::foundation-model/anthropic.claude-sonnet-4-5-…`. */
function foundationModelId(modelArn: string | undefined): string | undefined {
  return modelArn?.split("foundation-model/")[1];
}

async function listBedrockInferenceProfiles(
  baseUrl: string,
  headers: Record<string, string>
): Promise<BedrockInferenceProfile[]> {
  const profiles: BedrockInferenceProfile[] = [];
  let nextToken: string | undefined;

  for (let page = 0; page < BEDROCK_PROFILE_PAGES; page++) {
    const query = new URLSearchParams({ type: "SYSTEM_DEFINED", maxResults: "1000" });

    if (nextToken) query.set("nextToken", nextToken);

    const data = (await fetchListing({
      url: `${baseUrl}/inference-profiles?${query.toString()}`,
      headers,
      provider: "bedrock",
    })) as { inferenceProfileSummaries?: BedrockInferenceProfile[]; nextToken?: string } | null;

    profiles.push(...(data?.inferenceProfileSummaries ?? []));
    nextToken = data?.nextToken;

    if (!nextToken) break;
  }

  return profiles;
}

/**
 * List the text models a Bedrock API key can call in the endpoint's region.
 *
 * Two lists make the one an administrator picks from. The foundation models
 * that answer on demand are called by their own ID. Newer models answer only
 * through a cross-region inference profile (`us.…`, `eu.…`, `global.…`), so
 * the region's system-defined profiles are listed too, for the text models
 * they route to.
 */
export async function listBedrockModels(
  apiKey: string,
  endpoint?: string
): Promise<AvailableModel[]> {
  const baseUrl = bedrockControlPlaneEndpoint(endpoint);
  const headers = { Authorization: `Bearer ${apiKey}`, Accept: "application/json" };

  const [foundation, profiles] = await Promise.all([
    fetchListing({
      url: `${baseUrl}/foundation-models?byOutputModality=TEXT`,
      headers,
      provider: "bedrock",
    }) as Promise<{ modelSummaries?: BedrockFoundationModel[] } | null>,
    listBedrockInferenceProfiles(baseUrl, headers),
  ]);

  const textModels = new Map(
    (foundation?.modelSummaries ?? [])
      .filter(
        (m) =>
          m.outputModalities?.includes("TEXT") &&
          (m.modelLifecycle?.status ?? "ACTIVE") === "ACTIVE"
      )
      .map((m) => [m.modelId, m])
  );
  const seesImages = (m: BedrockFoundationModel | undefined) =>
    m?.inputModalities?.includes("IMAGE") ?? false;

  const onDemand: AvailableModel[] = [...textModels.values()]
    .filter((m) => m.inferenceTypesSupported?.includes("ON_DEMAND"))
    .map((m) => ({ id: m.modelId, name: m.modelName || m.modelId, supportsVision: seesImages(m) }));

  const routed: AvailableModel[] = profiles.flatMap((profile) => {
    if ((profile.status ?? "ACTIVE") !== "ACTIVE") return [];
    const target = textModels.get(foundationModelId(profile.models?.[0]?.modelArn) ?? "");

    if (!target) return [];

    return [
      {
        id: profile.inferenceProfileId,
        name: profile.inferenceProfileName || profile.inferenceProfileId,
        supportsVision: seesImages(target),
      },
    ];
  });

  const models = [...onDemand, ...routed].sort((a, b) => a.id.localeCompare(b.id));

  aiLogger.debug({ count: models.length, provider: "bedrock" }, "bedrock models listed");

  return models;
}

// ============================================================================
// Main Entry Point
// ============================================================================

/**
 * List available models for any supported provider.
 * Returns an empty array if listing fails or is not supported.
 */
export async function listModels(
  provider: AIProvider,
  options: { endpoint?: string; apiKey?: string; purpose?: ModelPurpose }
): Promise<AvailableModel[]> {
  const { endpoint, apiKey, purpose = "text" } = options;

  // Providers with standard config-based listing
  if (providerConfigs[provider]) {
    if (!apiKey) {
      aiLogger.debug({ provider }, `Cannot list ${provider} models without API key`);

      return [];
    }

    return listModelsWithConfig(provider, apiKey, purpose);
  }

  // Special cases
  switch (provider) {
    case "ollama":
      if (!endpoint) {
        aiLogger.debug("Cannot list Ollama models without endpoint");

        return [];
      }

      return listOllamaModels(endpoint);

    case "lm-studio":
    case "generic-openai":
      if (!endpoint) {
        aiLogger.debug("Cannot list models without endpoint");

        return [];
      }

      return listOpenAICompatibleModels(endpoint, apiKey);

    case "bedrock":
      if (!apiKey) {
        aiLogger.debug("Cannot list Amazon Bedrock models without API key");

        return [];
      }

      // Bedrock is a text provider here; Image Generation does not offer it.
      if (purpose === "image") return [];

      return listBedrockModels(apiKey, endpoint);

    case "perplexity":
      // Perplexity has no models list endpoint; these are its Agent API
      // presets, from quickest to most thorough. Images are sent as input_image.
      return [
        { id: "fast", name: "Fast", supportsVision: true },
        { id: "low", name: "Low", supportsVision: true },
        { id: "medium", name: "Medium", supportsVision: true },
        { id: "high", name: "High", supportsVision: true },
        { id: "xhigh", name: "Extra high", supportsVision: true },
      ];

    case "azure":
      // Azure uses deployment names - manual entry required
      aiLogger.debug("Azure OpenAI uses deployment names - manual entry required");

      return [];

    default:
      aiLogger.debug({ provider }, "Unknown provider for model listing");

      return [];
  }
}

// ============================================================================
// Transcription Models
// ============================================================================

/** Cloud transcription providers' model lists, all OpenAI-shaped and keyed by bearer token. */
const TRANSCRIPTION_MODEL_LISTS = {
  openai: "https://api.openai.com/v1/models",
  groq: "https://api.groq.com/openai/v1/models",
  mistral: "https://api.mistral.ai/v1/models",
} as const;

/**
 * List a cloud provider's transcription models: the audio models in its model list.
 */
async function listCloudTranscriptionModels(
  provider: keyof typeof TRANSCRIPTION_MODEL_LISTS,
  apiKey: string
): Promise<AvailableModel[]> {
  const models = await fetchModelsRaw({
    url: TRANSCRIPTION_MODEL_LISTS[provider],
    headers: { Authorization: `Bearer ${apiKey}` },
    provider,
  });

  return models
    .filter((m) => isAudioModel(m.id))
    .map((m) => ({ id: m.id, name: m.id, supportsVision: false }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * List available transcription models from an OpenAI-compatible endpoint.
 */
export async function listOpenAICompatibleTranscriptionModels(
  endpoint: string,
  apiKey?: string
): Promise<AvailableModel[]> {
  const headers: Record<string, string> = {};

  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  const models = await fetchModelsRaw({
    url: `${normalizeOpenAICompatibleEndpoint(endpoint)}/models`,
    headers,
    timeout: 5000,
    provider: "generic-openai",
  });

  // Prefer audio models, but return all if none found
  const audioModels = models.filter((m) => isAudioModel(m.id));
  const modelsToReturn = audioModels.length > 0 ? audioModels : models;

  return modelsToReturn.map((m) => ({ id: m.id, name: m.id, supportsVision: false }));
}

/**
 * List available transcription models from Ollama.
 * Prioritizes audio models at the top, then shows all other models.
 */
export async function listOllamaTranscriptionModels(endpoint: string): Promise<AvailableModel[]> {
  const models = await listOllamaModels(endpoint);

  // Separate audio models from the rest
  const audioModels: AvailableModel[] = [];
  const otherModels: AvailableModel[] = [];

  for (const m of models) {
    if (isAudioModel(m.name)) {
      audioModels.push(m);
    } else {
      otherModels.push(m);
    }
  }

  // Return audio models first, then all others
  return [...audioModels, ...otherModels];
}

/**
 * List available transcription models for a given provider.
 */
export async function listTranscriptionModels(
  provider: TranscriptionProvider,
  options: { endpoint?: string; apiKey?: string }
): Promise<AvailableModel[]> {
  const { endpoint, apiKey } = options;

  switch (provider) {
    case "openai":
    case "groq":
    case "mistral":
      if (!apiKey) {
        aiLogger.debug({ provider }, "Cannot list transcription models without API key");

        return [];
      }

      return listCloudTranscriptionModels(provider, apiKey);

    case "azure":
      // Azure uses deployment names - return common whisper models as suggestions
      return [
        { id: "whisper-1", name: "Whisper v1", supportsVision: false },
        { id: "gpt-4o-transcribe", name: "GPT-4o Transcribe", supportsVision: false },
        { id: "gpt-4o-mini-transcribe", name: "GPT-4o Mini Transcribe", supportsVision: false },
      ];

    case "ollama":
      if (!endpoint) {
        aiLogger.debug("Cannot list Ollama transcription models without endpoint");

        return [];
      }

      return listOllamaTranscriptionModels(endpoint);

    case "generic-openai":
      if (!endpoint) {
        aiLogger.debug("Cannot list transcription models without endpoint");

        return [];
      }

      return listOpenAICompatibleTranscriptionModels(endpoint, apiKey);

    case "disabled":
    default:
      return [];
  }
}
