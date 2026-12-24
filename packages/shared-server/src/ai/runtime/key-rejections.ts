/**
 * Which configured API keys the provider is refusing (401/403), so an
 * administrator hears about it. A feature with a fallback swallows the
 * failure — ingredient matching mints a flagged food and carries on — and a
 * key revoked after it was saved is never tested again, so without this a
 * dead key only shows as AI quietly doing worse.
 *
 * A block counts as refused from the first refusal until a request with its
 * settings answers, or the block is saved again.
 *
 * ponytail: process memory, as the queue workers run in the web server's
 * process; a restart forgets until the next refused request. Persist it if the
 * workers ever move out of process.
 */

import type { AIConfig, ServerConfigKey } from "@norish/config/zod/server-config";
import {
  missingTranscriptionSetting,
  resolveProviderSettings,
} from "@norish/config/zod/server-config";
import {
  getAIConfig,
  getImageGenerationConfig,
  getTranscriptionConfig,
} from "@norish/shared-server/config/server-config-loader";

import { isCredentialRejection } from "./errors";

/** The admin settings block whose key a request used. */
export type KeyBlock = Extract<
  ServerConfigKey,
  "ai_config" | "transcription_config" | "image_generation_config" | "decision_config"
>;

/** A key the provider refuses, since an ISO timestamp, or one a block needs and has not got. */
export type KeyRejection =
  { block: KeyBlock; reason: "refused"; since: string } | { block: KeyBlock; reason: "missing" };

const STORE_KEY = Symbol.for("norish:ai-key-rejections");

const g = globalThis as { [STORE_KEY]?: Map<KeyBlock, KeyRejection> };
const noted: Map<KeyBlock, KeyRejection> = g[STORE_KEY] ?? (g[STORE_KEY] = new Map());

/** Remember `block`'s key as refused, or as missing where none was sent, when `error` says so. */
export function noteKeyRejection(block: KeyBlock, error: unknown, sentKey: boolean): void {
  if (!isCredentialRejection(error)) return;
  if (!sentKey) {
    noted.set(block, { block, reason: "missing" });
  } else if (noted.get(block)?.reason !== "refused") {
    noted.set(block, { block, reason: "refused", since: new Date().toISOString() });
  }
}

/** `block`'s key answered, or was replaced: it is no longer refused. */
export function forgetKeyRejection(block: KeyBlock): void {
  noted.delete(block);
}

/** The AI block was saved: forget the notes of the blocks that take a key or endpoint from it. */
export async function forgetBorrowedKeyRejections(
  before: AIConfig | null,
  after: AIConfig
): Promise<void> {
  const [transcription, image] = await Promise.all([
    getTranscriptionConfig(),
    getImageGenerationConfig(),
  ]);
  const borrows = (config: typeof transcription | typeof image) =>
    !!config &&
    [before, after].some((aiConfig) => {
      const { endpoint, apiKey } = resolveProviderSettings(config, aiConfig);

      return (!config.apiKey && !!apiKey) || (!config.endpoint && !!endpoint);
    });

  if (borrows(transcription)) forgetKeyRejection("transcription_config");
  if (borrows(image)) forgetKeyRejection("image_generation_config");
}

export async function listKeyRejections(): Promise<KeyRejection[]> {
  const others = [...noted.values()].filter(({ block }) => block !== "transcription_config");

  return [...others, ...(await transcriptionRejection())];
}

/** Transcription's, read against its settings: it may be off, or reuse the AI provider's key. */
async function transcriptionRejection(): Promise<KeyRejection[]> {
  const [config, aiConfig] = await Promise.all([getTranscriptionConfig(), getAIConfig()]);

  if (!config || config.provider === "disabled") return [];
  const rejection = noted.get("transcription_config");

  if (resolveProviderSettings(config, aiConfig).apiKey) {
    return rejection?.reason === "refused" ? [rejection] : [];
  }

  // A local server may need no key, so there only its refusal of a request without one says so.
  return rejection?.reason === "missing" ||
    missingTranscriptionSetting(config, aiConfig) === "apiKey"
    ? [{ block: "transcription_config", reason: "missing" }]
    : [];
}
