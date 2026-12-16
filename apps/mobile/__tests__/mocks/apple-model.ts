import type { AppleModelAvailability } from "@react-native-ai/apple";
import { MockLanguageModelV4 } from "ai/test";

/** What the fake answers next: the model's text, a failure, or nothing until released. */
type Answer = string | Error | (() => Promise<string>);

/** `@react-native-ai/apple` as the app uses it: `apple()` a language model whose answers a test
 * sets, `apple.getModelInfo` the availability a test sets; `ios` false refuses as before iOS 26. */
export function fakeAppleModel() {
  const state = {
    ios: true,
    availability: "available" as AppleModelAvailability,
    supportsLocale: true,
    languages: ["en", "nl"],
    answers: [] as Answer[],
    asked: [] as string[],
    told: [] as string[],
    locales: [] as Array<string | undefined>,
  };
  const promptOf = (options: Parameters<MockLanguageModelV4["doGenerate"]>[0]) =>
    options.prompt
      .flatMap((message) => (message.role === "user" ? message.content : []))
      .map((part) => (part.type === "text" ? part.text : ""))
      .join("");
  const model = new MockLanguageModelV4({
    provider: "apple",
    modelId: "system",
    doGenerate: async (options) => {
      state.asked.push(promptOf(options));
      state.told.push(
        options.prompt
          .flatMap((message) => (message.role === "system" ? [message.content] : []))
          .join("")
      );
      const answer = state.answers.shift() ?? '{"foods":[]}';

      if (answer instanceof Error) throw answer;

      // As the library's own call: an abort rejects it, the native reply still to come or not.
      const text =
        typeof answer === "string"
          ? answer
          : await new Promise<string>((resolve, reject) => {
              options.abortSignal?.addEventListener("abort", () => reject(new Error("Aborted")));
              answer().then(resolve, reject);
            });

      return {
        content: [{ type: "text", text }],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: {
            total: undefined,
            noCache: undefined,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: { total: undefined, text: undefined, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
  const apple = Object.assign(() => model, {
    getModelInfo: async ({ locale }: { locale?: string } = {}) => {
      state.locales.push(locale);
      if (!state.ios) throw Object.assign(new Error("Unsupported OS"), { code: "UNSUPPORTED_OS" });

      return {
        model: "system",
        availability: state.availability,
        supportsLocale: state.supportsLocale,
        supportedLanguages: state.languages,
      };
    },
  });

  return { state, module: { apple } };
}
