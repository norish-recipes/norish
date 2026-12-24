/** What the AI settings' sections and forms both need to name a provider and borrow from the AI's. */

import { useTranslations } from "next-intl";

import type {
  AIConfig,
  DecisionProvider,
  ImageGenerationProvider,
  TranscriptionProvider,
} from "@norish/config/zod/server-config";

type Camel<S extends string> = S extends `${infer Head}-${infer Next}${infer Tail}`
  ? `${Head}${Uppercase<Next>}${Camel<Tail>}`
  : S;

/** "lm-studio" reads its label from `lmStudio`. */
export function providerMessageKey<P extends string>(provider: P): Camel<P> {
  return provider.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase()) as Camel<P>;
}

/** Each block's name for a provider, in the admin's words. */
export function useProviderNames() {
  const t = useTranslations("settings.admin");

  return {
    ai: (provider: AIConfig["provider"]) => t(`aiConfig.providers.${providerMessageKey(provider)}`),
    transcription: (provider: TranscriptionProvider) =>
      t(`videoConfig.transcriptionProviders.${providerMessageKey(provider)}`),
    image: (provider: ImageGenerationProvider) =>
      t(`imageGenerationConfig.providers.${providerMessageKey(provider)}`),
    decision: (provider: DecisionProvider) =>
      t(`decisionConfig.providers.${providerMessageKey(provider)}`),
  };
}

/** The typed URL a save sends: a block going off drops one the server would refuse. */
export function endpointToSave(typed: string, isOn: boolean): string | undefined {
  const endpoint = typed.trim();

  return isOn || URL.canParse(endpoint) ? endpoint || undefined : undefined;
}

/** What another block may borrow from the AI one; the key as the admin reads it, masked. */
export function providerSettingsOf(ai: AIConfig | undefined) {
  return { provider: ai?.provider ?? "", endpoint: ai?.endpoint, apiKey: ai?.apiKey };
}
