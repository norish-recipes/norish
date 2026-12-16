import { apple } from "@react-native-ai/apple";
import { generateText, Output } from "ai";
import z from "zod";

import type { SpokenFood } from "@norish/shared/lib/spoken-pantry";
import { createClientLogger } from "@norish/shared/lib/logger";

const log = createClientLogger("on-device-model");

/** Where the On-device Model stands on this iPhone for the app's language: `off` and `downloading`
 * are the reasons a reader can act on, `elsewhere` covers the rest. */
export type ModelState = "ready" | "off" | "downloading" | "language" | "elsewhere";

/** How long a phrase may take before its plain rows stand. */
export const MODEL_TIME_LIMIT_MS = 10_000;

const INSTRUCTIONS = `You read what someone said while unpacking groceries into their pantry.
List each food they named, once, in the words and language they used, singular, without amounts, units or dates in its name.
amount: the number they said for it, as digits. unit: the unit they said for it ("litres", "grams", "loaf", "pack"), else leave it out.
date: only when they said a best-before or use-by day for that food. Look the day up in the calendar and answer its YYYY-MM-DD. Never a day before today.
Leave out anything that is not a food.`;

const AnswerSchema = z.object({
  foods: z.array(
    z.object({
      food: z.string().describe("The food, as said, singular"),
      amount: z.number().optional().describe("How many or how much"),
      unit: z.string().optional().describe("The unit said for the amount"),
      date: z.string().optional().describe("Its best-before day as YYYY-MM-DD from the calendar"),
    })
  ),
});

/** The model's standing: its availability, and whether it reads the app's language. */
export async function modelState(locale: string): Promise<ModelState> {
  try {
    const { availability, supportsLocale } = await apple.getModelInfo({ locale });

    if (availability === "available") return supportsLocale ? "ready" : "language";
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
