import { LoginScreen } from "@/features/auth/login-screen";
import { readRequestProfile } from "@/lib/request-profile";
import { serverPackage } from "@/lib/server-package";

import { appLinkFromPath } from "@norish/shared/lib/app-links";
import { APP_ROOT, stripBasePath } from "@norish/shared/lib/base-path";

const { getAvailableProviders } =
  await serverPackage<typeof import("@norish/auth/providers")>("@norish/auth/providers");
const { isRegistrationEnabled } = await serverPackage<
  typeof import("@norish/shared-server/config/server-config-loader")
>("@norish/shared-server/config/server-config-loader");

const { SERVER_CONFIG } = await serverPackage<typeof import("@norish/config/env-config-server")>(
  "@norish/config/env-config-server"
);

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [providers, registrationEnabled] = await Promise.all([
    getAvailableProviders(),
    isRegistrationEnabled(),
  ]);

  const { callbackUrl, logout } = await searchParams;
  const justLoggedOut = logout === "true";
  const profile = typeof callbackUrl === "string" ? await readRequestProfile() : null;
  // A destination without a sign-out or a live session is a signed-in page the session no longer reaches.
  const sessionEnded = profile !== null && !justLoggedOut && !profile.identity;
  const invite =
    typeof callbackUrl === "string" &&
    appLinkFromPath(stripBasePath(callbackUrl))?.kind === "invite";

  // One OAuth provider and nothing else signs straight in, unless the reader just signed out or a
  // phone is opening an invite, which the app may open instead.
  const [onlyProvider] = providers;
  const autoSignInProvider =
    providers.length === 1 &&
    onlyProvider?.type === "oauth" &&
    !justLoggedOut &&
    !(invite && profile?.kind === "phone")
      ? onlyProvider
      : undefined;

  return (
    <LoginScreen
      autoSignInProvider={autoSignInProvider}
      demo={SERVER_CONFIG.DEMO_MODE}
      // A repeated parameter arrives as a list; only a single one is a destination.
      callbackUrl={typeof callbackUrl === "string" ? callbackUrl : APP_ROOT}
      invite={invite}
      providers={providers}
      registrationEnabled={registrationEnabled}
      sessionEnded={sessionEnded}
    />
  );
}
