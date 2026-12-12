import { describe, expect, it } from "vitest";

import { urlHost } from "@norish/shared/lib/url-host";

describe("urlHost", () => {
  it("drops www", () => {
    expect(urlHost("https://www.example.com/recipes/1")).toBe("example.com");
  });

  it("keeps a host without www", () => {
    expect(urlHost("https://cooking.example.com/1")).toBe("cooking.example.com");
  });

  it("returns a string that is not a URL as it is", () => {
    expect(urlHost("grandma's notebook")).toBe("grandma's notebook");
  });
});
