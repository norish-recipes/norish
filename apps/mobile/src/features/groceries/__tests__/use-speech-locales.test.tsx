// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useSpeechLocales } from "../hooks/use-speech-locales";

/** Each lookup waits until the test answers it. */
const lookups = vi.hoisted(
  () => new Map<string, { resolve: (found: string[] | null) => void; reject: () => void }>()
);

vi.mock("@/lib/speech", () => ({
  speechLocales: (locale: string) =>
    new Promise((resolve, reject) => lookups.set(locale, { resolve, reject })),
}));

describe("useSpeechLocales", () => {
  it("gives out only the locales of the app's language now, none while its lookup runs or failed", async () => {
    const view = renderHook(({ locale }) => useSpeechLocales(locale), {
      initialProps: { locale: "nl" },
    });

    await act(async () => lookups.get("nl")!.resolve(["nl-NL", "nl-BE"]));
    expect(view.result.current).toEqual(["nl-NL", "nl-BE"]);
    view.rerender({ locale: "en" });
    expect(view.result.current).toBeNull();
    await act(async () => lookups.get("en")!.reject());
    expect(view.result.current).toBeNull();
    view.rerender({ locale: "nl" });
    await act(async () => lookups.get("nl")!.resolve(["nl-NL"]));
    expect(view.result.current).toEqual(["nl-NL"]);
  });
});
