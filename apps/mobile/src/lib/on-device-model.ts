import { apple } from "@react-native-ai/apple";
import { generateText, Output } from "ai";
import { z } from "zod";

import type { SpokenFood } from "@norish/shared/lib/spoken-pantry";
import { createClientLogger } from "@norish/shared/lib/logger";

const log = createClientLogger("on-device-model");

/** Where the On-device Model stands on this iPhone for the app's language: `off` and `downloading`
 * are the reasons a reader can act on, `elsewhere` covers the rest. */
export type ModelState = "ready" | "off" | "downloading" | "language" | "elsewhere";

/** How long a phrase may take before its plain rows stand. */
const MODEL_TIME_LIMIT_MS = 10_000;

const INSTRUCTIONS = `You read what someone said while unpacking groceries into their pantry.
List each food they named, once, in the order they said them, its words copied exactly as said (plural stays plural), without amounts, units or dates in its name.
amount: the number they said for it, as digits; "a" or "an" is 1.
unit: only a unit they said for it, word for word; leave it out when they said none.
when: only for a food they said a best-before or use-by day with, only the words that name that day (such as "Friday", "tomorrow" or "the 20th"), copied exactly; leave it out for every other food.
date: for that food only, the day's YYYY-MM-DD, copied from the calendar line that names it. The named day itself, never the day before it.
Leave out anything that is not a food.
Leave out amount, unit, when and date wherever they said none: never a guess, "none", empty text or today's date.`;

const AnswerSchema = z.object({
  foods: z.array(
    z.object({
      food: z.string().describe("The food, word for word as said"),
      amount: z.number().optional().describe("How many or how much"),
      unit: z.string().optional().describe("The unit said for the amount"),
      when: z.string().optional().describe("The words said for its best-before day"),
      date: z.string().optional().describe("Its best-before day as YYYY-MM-DD from the calendar"),
    })
  ),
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

    return availability === "modelNotReady" ? "downloading" : "elsewhere";
  } catch {
    // Before iOS 26 the library refuses to answer.
    return "elsewhere";
  }
}

/** One phrase read into foods, or null where the model fails, refuses or takes too long. */
export async function readPhrase(phrase: string, calendar: string): Promise<SpokenFood[] | null> {
  // Our own timer: the SDK's `timeout` needs AbortSignal.timeout, which React Native lacks.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODEL_TIME_LIMIT_MS);

  try {
    const { output } = await generateText({
      model: apple(),
      instructions: INSTRUCTIONS,
      prompt: `Calendar:\n${calendar}\n\nThey said: ${phrase}`,
      output: Output.object({ schema: AnswerSchema }),
      maxRetries: 0,
      temperature: 0,
      abortSignal: controller.signal,
    });

    return output.foods;
  } catch (error) {
    log.warn({ error }, "The on-device model did not read a phrase");

    return null;
  } finally {
    clearTimeout(timer);
  }
}
