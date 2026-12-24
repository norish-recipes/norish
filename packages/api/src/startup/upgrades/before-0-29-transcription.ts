import type { AIConfig, TranscriptionProvider } from "@norish/db/zodSchemas/server-config";
import { getConfig, setConfig } from "@norish/db/repositories/server-config";
import {
  ServerConfigKeys,
  transcriptionProviderNeedsEndpoint,
} from "@norish/db/zodSchemas/server-config";
import { serverLogger as log } from "@norish/shared-server/logger";

/** The video block as releases before 0.29 stored it, transcription's settings inside. */
type StoredVideoConfig = Record<string, unknown> & {
  transcriptionProvider?: TranscriptionProvider;
  transcriptionEndpoint?: string;
  transcriptionApiKey?: string;
  transcriptionModel?: string;
};

/** Before 0.29 the video block held transcription's settings, key included; they get their own. */
export async function upgradeTranscriptionSettings(): Promise<void> {
  const video = await getConfig<StoredVideoConfig>(ServerConfigKeys.VIDEO_CONFIG, true);

  if (!video?.transcriptionProvider) return;

  const { transcriptionProvider: provider, transcriptionEndpoint, ...rest } = video;
  const ai = await getConfig<AIConfig>(ServerConfigKeys.AI_CONFIG);
  // The AI endpoint was borrowed whatever its provider; only the same provider's still is.
  const borrowed =
    transcriptionProviderNeedsEndpoint(provider) && ai?.provider !== provider
      ? ai?.endpoint
      : undefined;

  // The new block first, so a boot that stops between the two loses nothing and moves it again.
  await setConfig(
    ServerConfigKeys.TRANSCRIPTION_CONFIG,
    {
      provider,
      endpoint: transcriptionEndpoint || borrowed,
      apiKey: rest.transcriptionApiKey,
      model: rest.transcriptionModel,
    },
    null,
    true,
    { dropSecrets: ["apiKey"] }
  );
  // Its schema drops the fields that moved.
  await setConfig(ServerConfigKeys.VIDEO_CONFIG, video, null, true);
  log.info({ provider }, "Moved the transcription settings out of the video settings");

  const usesKey = provider !== "disabled" && provider !== "ollama";

  if (usesKey && !rest.transcriptionApiKey && ai?.apiKey && ai.provider !== provider) {
    log.warn(
      { provider, aiProvider: ai.provider },
      "Transcription used the AI provider's key, which now works only for the same provider: if it needs a key, save one in admin settings"
    );
  }
}
