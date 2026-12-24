import { apple } from "@react-native-ai/apple";
import { generateText, Output } from "ai";
import { z } from "zod";

import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";

const log = createClientLogger("on-device-model");

/** Where the On-device Model stands on this iPhone for the app's language: `off` and `not-ready`
 * (downloading, or Siri in another language than the iPhone) a reader can act on, `elsewhere` not. */
export type ModelState = "ready" | "off" | "not-ready" | "language" | "elsewhere";

/** How long a phrase may take before its plain rows stand. */
const MODEL_TIME_LIMIT_MS = 10_000;

const INSTRUCTIONS = `You read what someone said while naming their groceries.
List each food or household product they named, once, in the order they said them.
Copy each one's words exactly as said (plural stays plural), without amounts, units, containers or days.
Leave out anything that is not something to buy or keep at home.`;

const AnswerSchema = z.object({
  foods: z.array(z.string().describe("A food or household product, word for word as said")),
});

/** The model's standing: whether it reads the app's language, asked first wherever the model
 * names its languages before it is available, then its availability. */
export async function modelState(locale: string): Promise<ModelState> {
  try {
    const { availability, supportsLocale, supportedLanguages } = await apple.getModelInfo({
      locale,
    });

    if (!supportsLocale && (availability === "available" || supportedLanguages.length > 0))
      return "language";
    if (availability === "available") return "ready";
    if (availability === "appleIntelligenceNotEnabled") return "off";

    return availability === "modelNotReady" ? "not-ready" : "elsewhere";
  } catch {
    // Before iOS 26 the library refuses to answer.
    return "elsewhere";
  }
}

/** The foods named in one phrase, or null where the model fails, refuses or takes too long. */
export async function readPhrase(phrase: string): Promise<string[] | null> {
  // Our own timer: the SDK's `timeout` needs AbortSignal.timeout, which React Native lacks.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODEL_TIME_LIMIT_MS);

  try {
    const { output } = await generateText({
      model: apple(),
      instructions: INSTRUCTIONS,
      prompt: `They said: ${phrase}`,
      output: Output.object({ schema: AnswerSchema }),
      maxRetries: 0,
      temperature: 0,
      abortSignal: controller.signal,
    });

    return output.foods;
  } catch (error) {
    // The kind only: the SDK's message can hold the words said.
    log.warn({ kind: errorKind(error) }, "The on-device model did not read a phrase");

    return null;
  } finally {
    clearTimeout(timer);
  }
}
