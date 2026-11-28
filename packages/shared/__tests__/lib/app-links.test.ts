import { describe, expect, it } from "vitest";

import { appLinkOf, phoneOf } from "@norish/shared/lib/app-links";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const IPAD =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

describe("phoneOf", () => {
  it("is a phone only on an iPhone or an Android phone", () => {
    expect(phoneOf(IPHONE)).toBe("ios");
    expect(phoneOf(ANDROID_PHONE)).toBe("android");
    expect(phoneOf(ANDROID_TABLET)).toBeNull();
    expect(phoneOf(IPAD)).toBeNull();
  });
});

describe("appLinkOf", () => {
  const page = new URL("https://norish.example/share/abc/recipes/r1?x=1");

  it("opens the same path in the app, naming the server", () => {
    expect(appLinkOf("ios", page)).toBe(
      "norish://share/abc/recipes/r1?server=https%3A%2F%2Fnorish.example"
    );
  });

  it("falls back to the page itself on Android", () => {
    expect(appLinkOf("android", page)).toBe(
      "intent://share/abc/recipes/r1?server=https%3A%2F%2Fnorish.example#Intent;scheme=norish;" +
        "package=dev.norish.app;S.browser_fallback_url=" +
        encodeURIComponent("https://norish.example/share/abc/recipes/r1?x=1") +
        ";end"
    );
  });
});
