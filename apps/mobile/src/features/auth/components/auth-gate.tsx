import type { AuthMode } from "@/features/auth/components/password-form";
import type { AuthClient } from "@/lib/auth/auth-client";
import type { ReactNode } from "react";
import React from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Brand } from "@/components/brand";
import { Loader } from "@/components/loader";
import { AuthLayout } from "@/features/auth/components/auth-layout";
import { AuthStatus } from "@/features/auth/components/auth-status";
import { FadeInFill } from "@/features/auth/components/fade-in-fill";
import { FADE_IN } from "@/features/auth/utils/motion";
import { resolveMethodsStatus } from "@/features/auth/utils/sign-in-methods";
import { useAuthClient } from "@/lib/auth/use-auth-client";
import { useWindowLayout } from "@/lib/window-layout";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { useAuthProvidersQuery } from "@norish/shared-react/config";

export type AuthConfig = ReturnType<typeof useAuthProvidersQuery>;

// The line over the brand, such as "Sign in to", and the unfolded card's heading.
const TITLES = {
  "sign-in": { title: "auth.login.title", heading: "auth.login.heading" },
  "sign-up": { title: "auth.signup.title", heading: "auth.signup.heading" },
};

interface AuthGateProps {
  mode: AuthMode;
  footer: ReactNode;
  /** Shows nothing while loading, then fades the whole screen in, footer too (a session end's arrival). */
  fadeIn?: boolean;
  /** Whether the loaded config top-aligns the block; status screens and the spinner stay centred. */
  topAligned?: (config: AuthConfig) => boolean;
  /** What the form shows once there is a server and its config has loaded. */
  children: (authClient: AuthClient, config: AuthConfig) => ReactNode;
}

/** The brand, its title and what sits under it, fading in once where they stay. Unfolded, the logo
 * stands over a card holding the heading, the slogan and the rest. */
function AuthBlock({
  mode,
  fades = true,
  children,
}: Pick<AuthGateProps, "mode"> & { fades?: boolean; children: ReactNode }) {
  const intl = useIntl();
  const { unfolded } = useWindowLayout();

  return (
    <Animated.View entering={fades ? FADE_IN : undefined}>
      {/* One tree in both postures, so a fold keeps what the form holds. */}
      <View className={unfolded ? "items-center gap-4" : undefined}>
        <Brand
          compact
          prefix={unfolded ? undefined : intl.formatMessage({ id: TITLES[mode].title })}
          slogan={!unfolded}
        />
        <View
          className={
            unfolded
              ? "bg-surface border-border w-full gap-1 rounded-3xl border px-[22px] py-5"
              : "mt-7"
          }
        >
          {unfolded && (
            <Text className="text-foreground text-center text-[22px] leading-7 font-semibold">
              {intl.formatMessage({ id: TITLES[mode].heading })}
            </Text>
          )}
          {unfolded && (
            <Text className="text-muted text-center text-[15px]">
              {intl.formatMessage({ id: "auth.login.subtitle" })}
            </Text>
          )}
          <View className={unfolded ? "mt-5" : undefined}>{children}</View>
        </View>
      </View>
    </Animated.View>
  );
}

function ConfigGate({
  authClient,
  mode,
  footer,
  fadeIn,
  topAligned,
  children,
}: Pick<AuthGateProps, "mode" | "footer" | "fadeIn" | "topAligned" | "children"> & {
  authClient: AuthClient;
}) {
  const intl = useIntl();
  const config = useAuthProvidersQuery();
  const status = resolveMethodsStatus(config);

  if (status === "loading" && fadeIn) return null;

  // The spinner stands alone, so the block never moves when the content replaces it.
  if (status === "loading") {
    return (
      <AuthLayout wall footer={footer}>
        <Loader centred />
      </AuthLayout>
    );
  }

  // A failed background refetch leaves loaded config up, so the form keeps its state.
  if (status === "failed") {
    return (
      <AuthLayout wall footer={footer}>
        <AuthBlock mode={mode}>
          <AuthStatus
            action={{
              label: intl.formatMessage({ id: "common.actions.retry" }),
              onPress: () => void config.refetch(),
            }}
            description={intl.formatMessage({ id: "auth.errors.default.description" })}
            title={intl.formatMessage({ id: "auth.errors.default.title" })}
          />
        </AuthBlock>
      </AuthLayout>
    );
  }

  const form = (
    <AuthLayout wall footer={footer} topAligned={topAligned?.(config)}>
      <AuthBlock fades={!fadeIn} mode={mode}>
        {children(authClient, config)}
      </AuthBlock>
    </AuthLayout>
  );

  return fadeIn ? <FadeInFill>{form}</FadeInFill> : form;
}

/** A signed-out form's frame: no server, loading and failed config, or the form itself. */
export function AuthGate({ mode, footer, fadeIn = false, topAligned, children }: AuthGateProps) {
  const router = useRouter();
  const intl = useIntl();
  const authClient = useAuthClient();

  if (authClient === null) {
    return (
      <AuthLayout wall footer={footer}>
        <AuthBlock mode={mode}>
          <AuthStatus
            action={{
              label: intl.formatMessage({ id: "auth.connect.openServerAddress" }),
              onPress: () => router.replace("/(auth)"),
            }}
            description={intl.formatMessage({ id: "auth.connect.noServerAddressDescription" })}
            title={intl.formatMessage({ id: "auth.connect.noServerAddressTitle" })}
          />
        </AuthBlock>
      </AuthLayout>
    );
  }

  return (
    <ConfigGate
      authClient={authClient}
      fadeIn={fadeIn}
      footer={footer}
      mode={mode}
      topAligned={topAligned}
    >
      {children}
    </ConfigGate>
  );
}
