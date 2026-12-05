/**
 * Where sign-in looks for an OIDC provider's discovery document.
 *
 * Sign-in used to resolve `.well-known/openid-configuration` against the issuer as a relative URL,
 * which replaces the issuer's last path segment: a Keycloak realm issuer
 * `https://idp/realms/main` was looked up at `https://idp/realms/.well-known/…`, and sign-in
 * failed while the admin connection test, which appended the path, passed.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { testOIDCProvider } from "@norish/auth/connection-tests";
import { oidcDiscoveryUrl } from "@norish/auth/oidc-discovery";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("oidcDiscoveryUrl", () => {
  it("appends the well-known path to an issuer with a path", () => {
    expect(oidcDiscoveryUrl({ issuer: "https://idp.example.com/realms/main" })).toBe(
      "https://idp.example.com/realms/main/.well-known/openid-configuration"
    );
  });

  it("keeps an Authentik application issuer whole", () => {
    expect(oidcDiscoveryUrl({ issuer: "https://auth.example.com/application/o/norish/" })).toBe(
      "https://auth.example.com/application/o/norish/.well-known/openid-configuration"
    );
  });

  it("addresses a host-root issuer at the root, with or without a trailing slash", () => {
    const expected = "https://accounts.example.com/.well-known/openid-configuration";

    expect(oidcDiscoveryUrl({ issuer: "https://accounts.example.com" })).toBe(expected);
    expect(oidcDiscoveryUrl({ issuer: "https://accounts.example.com/" })).toBe(expected);
  });

  it("prefers a configured well-known URL", () => {
    expect(
      oidcDiscoveryUrl({
        issuer: "https://idp.example.com/realms/main",
        wellknown: "https://idp.example.com/custom/openid.json",
      })
    ).toBe("https://idp.example.com/custom/openid.json");
  });

  it("is the URL the admin connection test asks for", async () => {
    const requested: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        requested.push(String(url));

        return new Response(JSON.stringify({ issuer: "https://idp.example.com/realms/main" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );
    const config = { issuer: "https://idp.example.com/realms/main" };

    await testOIDCProvider(config);

    expect(requested).toEqual([oidcDiscoveryUrl(config)]);
  });
});
