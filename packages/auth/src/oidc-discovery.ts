import { withoutTrailingSlashes } from "@norish/shared/lib/helpers";

/**
 * Where an OIDC provider publishes its discovery document: the configured well-known URL, or
 * `/.well-known/openid-configuration` appended to the issuer (OpenID Connect Discovery 1.0, §4).
 *
 * Appended, not resolved: `new URL(".well-known/…", issuer)` replaces an issuer's last path
 * segment, so a Keycloak realm (`/realms/main`) or an Authentik application issuer would be
 * looked up one level too high.
 */
export function oidcDiscoveryUrl(oidc: { wellknown?: string; issuer: string }): string {
  return (
    oidc.wellknown || `${withoutTrailingSlashes(oidc.issuer)}/.well-known/openid-configuration`
  );
}
