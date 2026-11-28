import { describe, expect, it } from "vitest";

import {
  appLinkFromPath,
  appLinkOf,
  linkPlace,
  phoneOf,
  serverKey,
} from "@norish/shared/lib/app-links";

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

describe("appLinkOf under a base path", () => {
  it("opens the route below the base path, naming the server with it", () => {
    const page = new URL("https://norish.example/norish/share/abc?x=1");

    expect(appLinkOf("ios", page, "/norish")).toBe(
      "norish://share/abc?server=https%3A%2F%2Fnorish.example%2Fnorish"
    );
  });
});

const SHARE = "a".repeat(32);
const INVITE = "b".repeat(43);
const RECIPE = "123e4567-e89b-12d3-a456-426614174000";
const at = (server: string) => `?server=${encodeURIComponent(server)}`;

describe("appLinkFromPath", () => {
  it("reads an invite, a Share Link and a recipe of a shared cookbook", () => {
    expect(appLinkFromPath(`/invite/${INVITE}${at("https://n.example")}`)).toEqual({
      kind: "invite",
      token: INVITE,
      recipeId: null,
      server: "https://n.example",
    });
    expect(appLinkFromPath(`/share/${SHARE}/recipes/${RECIPE}/`)).toEqual({
      kind: "share",
      token: SHARE,
      recipeId: RECIPE,
      server: null,
    });
  });

  it("reads no other path, nor an invite carrying a recipe", () => {
    for (const path of [
      "/recipe/b",
      "/share",
      `/invite/${INVITE}/recipes/${RECIPE}`,
      `/share/${SHARE}/cookbook/${RECIPE}`,
      `/share/${SHARE}/recipes`,
      `/share/${SHARE}/recipes/${RECIPE}/more`,
    ]) {
      expect(appLinkFromPath(path)).toBeNull();
    }
  });
});

describe("linkPlace", () => {
  const link = (server: string | null, token = SHARE, recipeId: string | null = null) => ({
    kind: "share" as const,
    token,
    recipeId,
    server,
  });

  it("is here only for the Server Address as a whole", () => {
    const address = "https://norish.example/sub";

    expect(linkPlace(link("https://NORISH.example:443/sub/"), address)).toBe("here");
    expect(linkPlace(link("https://norish.example/sub"), `${address}/`)).toBe("here");
    expect(linkPlace(link("https://norish.example"), address)).toBe("elsewhere");
    expect(linkPlace(link("https://norish.example/subway"), address)).toBe("elsewhere");
    expect(linkPlace(link("https://norish.example.evil/sub"), address)).toBe("elsewhere");
    expect(linkPlace(link("https://norish.example:8443/sub"), address)).toBe("elsewhere");
    expect(linkPlace(link("http://norish.example/sub"), address)).toBe("elsewhere");
    expect(linkPlace(link("https://norish.example/sub"), null)).toBe("elsewhere");
  });

  it("refuses a link naming no server, a bad one, or a token the server never issues", () => {
    const address = "https://norish.example";

    for (const refused of [
      link(null),
      link("norish.example"),
      link("ftp://norish.example"),
      link("https://user:pass@norish.example"),
      link("https://norish.example?x=1"),
      link(address, "abc"),
      link(address, INVITE),
      link(address, SHARE, "r1"),
      { kind: "invite" as const, token: SHARE, recipeId: null, server: address },
    ]) {
      expect(linkPlace(refused, address)).toBe("refused");
    }
    expect(
      linkPlace({ kind: "invite", token: INVITE, recipeId: null, server: address }, address)
    ).toBe("here");
    expect(linkPlace(link(address, SHARE, RECIPE), address)).toBe("here");
  });
});

describe("serverKey", () => {
  it("drops the default port and a trailing slash, and keeps the base path", () => {
    expect(serverKey("http://Norish.Example:80/a/")).toBe("http://norish.example/a");
    expect(serverKey("not a url")).toBeNull();
  });
});
