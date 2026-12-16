import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Settings: { get: () => undefined } }));
vi.mock("expo-speech-recognition", () => ({ ExpoSpeechRecognitionModule: {} }));

const { chooseSpeechLocale } = await import("@/lib/speech");

const SUPPORTED = ["de-AT", "de-DE", "en-GB", "en-US", "nb-NO", "nl-BE", "nl-NL", "pt-BR", "pt-PT"];
const choose = (app: string, phone: string, supported = SUPPORTED, onDevice = true) =>
  chooseSpeechLocale(app, phone, supported, onDevice);

describe("chooseSpeechLocale", () => {
  it("listens in the app's language, in the phone's region where it has one", () => {
    expect(choose("nl", "nl-NL")).toBe("nl-NL");
    expect(choose("nl", "nl-BE")).toBe("nl-BE");
    expect(choose("de-formal", "de-AT")).toBe("de-AT");
    expect(choose("en", "en-GB")).toBe("en-GB");
  });

  it("takes the app locale's own region, else the language's usual one", () => {
    expect(choose("pt-BR", "pt-PT")).toBe("pt-BR");
    expect(choose("en", "en")).toBe("en-US");
    expect(choose("en", "en-NL")).toBe("en-US");
    expect(choose("no", "nb-NO")).toBe("nb-NO");
    expect(choose("nl", "nl_NL", ["nl_NL"])).toBe("nl_NL");
  });

  it("offers nothing where the phone can't tell it listens on the device", () => {
    expect(choose("nl", "nl-NL", SUPPORTED, false)).toBeNull();
    expect(choose("nl", "en-US")).toBeNull();
    expect(choose("fi", "fi-FI")).toBeNull();
  });
});
