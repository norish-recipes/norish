/**
 * The language switch follows the enabled locales by value: the list it reads
 * may be rebuilt on any render, and following it by identity re-rendered the
 * switch without end on every page.
 */
import { useLanguageSwitch } from "@/hooks/use-language-switch";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => ({ locale: "nl" as string | null }));

vi.mock("next-intl", () => ({ useLocale: () => "en" }));

vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ locale: saved.locale, changeLocale: vi.fn(), isChanging: false }),
}));

vi.mock("@norish/shared-react/config", () => ({
  // A new list on every call, as a hook that rebuilds it each render hands over.
  useLocaleConfigQuery: () => ({
    enabledLocales: [
      { code: "ar", name: "العربية" },
      { code: "en", name: "English" },
      { code: "nl", name: "Nederlands" },
    ],
    isLoading: false,
  }),
}));

describe("useLanguageSwitch", () => {
  beforeEach(() => {
    saved.locale = "nl";
  });

  it("settles on the current locale when the enabled list is rebuilt every render", () => {
    const { result, rerender } = renderHook(() => useLanguageSwitch());

    rerender();
    act(() => rerender());

    expect(result.current.currentLocale).toBe("nl");
  });

  it("shows the saved language when a save is refused, never the one it asked for", () => {
    const { result } = renderHook(() => useLanguageSwitch());

    act(() => result.current.selectLocale("en"));

    expect(result.current.label).toBe("Nederlands");
  });

  it.each([null, "fr"])("shows the page's language when the saved one is %s", (locale) => {
    saved.locale = locale;

    const { result } = renderHook(() => useLanguageSwitch());

    expect(result.current.label).toBe("English");
  });
});
