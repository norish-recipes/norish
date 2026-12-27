import "@/global.css";
import "@/lib/i18n/display-names";
import "@/lib/i18n/list-format";
import "@/lib/i18n/plural-rules";
import "@/lib/i18n/relative-time-format";

import React from "react";
import { StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { LaunchProvider, LaunchSplash, useLaunchPhase } from "@/components/launch";
import { Loader } from "@/components/loader";
import {
  EDITOR_OPTIONS,
  FIT_SHEET_OPTIONS,
  SEARCH_SHEET_OPTIONS,
} from "@/components/sheet-options";
import { SheetTouchShield } from "@/components/sheet-touch-shield";
import { LaunchVersionCheck } from "@/features/auth/components/launch-version-check";
import { StorageUnavailableScreen } from "@/features/auth/screens/storage-unavailable-screen";
import { useCalendarWidgets } from "@/features/calendar/hooks/use-calendar-widgets";
import { usePantryNotifications } from "@/features/groceries/hooks/use-pantry-notifications";
import { useRecipeTimers } from "@/features/recipe/hooks/use-recipe-timers";
import { useShareInbox } from "@/features/recipes/hooks/use-share-inbox";
import { useSignOutBeforeServerChange } from "@/hooks/use-change-server-address";
import { useResolvedColorScheme } from "@/hooks/use-resolved-color-scheme";
import { useServerAddress } from "@/hooks/use-server-address";
import { useSheetExit } from "@/lib/after-sheet";
import { AuthProviders } from "@/lib/auth/auth-providers";
import { SESSION_END_FADE_MS, useSignedInFadingOut } from "@/lib/auth/auth-session-sync";
import { resolveBootPhase } from "@/lib/boot/boot-state";
import { resolveSessionView } from "@/lib/boot/session-view";
import { LocaleSaveScope } from "@/lib/i18n/locale-save-scope";
import { MobileIntlFallbackProvider } from "@/lib/i18n/mobile-i18n-context";
import { timedTo } from "@/lib/motion/timed";
import { ServerAddressContext } from "@/lib/network/server-address";
import { useNotificationTaps } from "@/lib/notification-taps";
import { ConnectivityProvider, OfflineController, offlineEngine } from "@/lib/offline/engine";
import {
  AppearancePreferenceProvider,
  useAppearancePreference,
} from "@/lib/preferences/appearance-preference-context";
import { ToastPlacement } from "@/lib/platform/app-toast";
import { useOpenHeldLink } from "@/lib/redirect-link";
import { TrpcProvider } from "@/lib/trpc/trpc-provider";
import { useSideBarScreens, WindowInsetsProvider } from "@/lib/window-layout";
import { FiraCode_400Regular } from "@expo-google-fonts/fira-code/400Regular";
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { DarkTheme, DefaultTheme, ThemeProvider, useTheme } from "expo-router/react-navigation";
import * as SplashScreen from "expo-splash-screen";
import { HeroUINativeProvider, useThemeColor } from "heroui-native";
import { PortalHost } from "heroui-native/portal";

import { useCalendarSubscription, useSharedPlanSubscription } from "@norish/shared-react/calendar";
import { useConfigSubscription } from "@norish/shared-react/config";
import { usePantrySubscription } from "@norish/shared-react/groceries";
import { usePlatform } from "@norish/shared-react/platform";
import { useHouseholdSubscription, usePermissionsSubscription } from "@norish/shared-react/reader";
import {
  useCookbooksSubscription,
  useRatingsSubscription,
  useRecipeListSubscription,
  useRecipeOutcomesSubscription,
} from "@norish/shared-react/recipes";

// The boot gate renders nothing until hydration settles, so the native splash holds
// until every branch's LaunchSplash is laid out and hides it.
void SplashScreen.preventAutoHideAsync();

// The faces the font tokens in global.css name.
const TOAST_CONFIG = {
  maxVisibleToasts: 1,
  contentWrapper: (toasts: React.ReactNode) => (
    <ToastPlacement>{toasts}</ToastPlacement>
  ),
};

const FONTS = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Fraunces_500Medium,
  FiraCode_400Regular,
};

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <WindowInsetsProvider>
        <HeroUINativeProvider config={{ toast: TOAST_CONFIG }}>
          <AppearancePreferenceProvider>
            <LaunchProvider>
              <RootLayoutContent />
            </LaunchProvider>
          </AppearancePreferenceProvider>
        </HeroUINativeProvider>
      </WindowInsetsProvider>
    </GestureHandlerRootView>
  );
}

// The boot gate: waits for hydration, then renders the provider tree.

function RootLayoutContent() {
  const { hydrated } = useAppearancePreference();
  const effectiveScheme = useResolvedColorScheme();

  const serverAddress = useServerAddress();
  const [fontsLoaded, fontsError] = useFonts(FONTS);
  const [background, foreground, border, accent, danger] = useThemeColor([
    "background",
    "foreground",
    "border",
    "accent",
    "danger",
  ] as const);

  const boot = resolveBootPhase({
    appearanceHydrated: hydrated,
    fontsReady: fontsLoaded || fontsError !== null,
    serverAddress,
  });

  // Gate: wait for all async hydration before rendering anything
  if (boot.phase === "loading") {
    return null;
  }

  // The navigator paints the screens' ground, so it takes the shared theme's colours too.
  const theme = {
    ...(effectiveScheme === "dark" ? DarkTheme : DefaultTheme),
    colors: {
      primary: accent,
      background,
      card: background,
      text: foreground,
      border,
      notification: danger,
    },
  };

  // Unreadable secure storage leaves the Server Address unknown; reading that as none
  // would drop a configured server, so the storage screen says so instead.
  if (boot.phase === "storage-error") {
    return (
      <ThemeProvider value={theme}>
        <MobileIntlFallbackProvider>
          <StorageUnavailableScreen onRetry={serverAddress.retry} />
          <LaunchSplash handoff="fade" />
        </MobileIntlFallbackProvider>
      </ThemeProvider>
    );
  }

  // No Server Address — minimal provider tree (setup / onboarding)
  if (boot.phase === "onboarding") {
    return (
      <ThemeProvider value={theme}>
        <MobileIntlFallbackProvider>
          <RootStack signedIn={false} />
          <PortalHost name="app" />
          <LaunchVersionCheck enabled />
          <LaunchSplash handoff="glide" />
        </MobileIntlFallbackProvider>
      </ThemeProvider>
    );
  }

  // Full provider tree — a Server Address is saved
  return (
    <ThemeProvider value={theme}>
      <ServerAddressContext value={boot.serverAddress}>
        <TrpcProvider
          baseUrl={boot.serverAddress}
          getQueryClient={getOfflineQueryClient}
          mutationLink={offlineEngine.outboxLink}
        >
          <ConnectivityProvider>
            <AuthProviders>
              <SessionStack />
            </AuthProviders>
          </ConnectivityProvider>
        </TrpcProvider>
      </ServerAddressContext>
    </ThemeProvider>
  );
}

const getOfflineQueryClient = () => offlineEngine.queryClient;

/** The stack, wrapped in the offline controller while signed in; the ground while the session
 * restores under the splash, then the loader while one ends. */
function SessionStack() {
  const { session } = usePlatform();
  const { colors } = useTheme();
  const signedIn = session.user !== null;
  const pending = session.isPending && !signedIn;
  const view = resolveSessionView(pending, signedIn, useLaunchPhase());

  const app = (
    <>
      <RootStack signedIn={signedIn} />
      <PortalHost name="app" />
      <SheetTouchShield />
    </>
  );

  // One themed ground under every phase, so a session ending never shows the bare window.
  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {view === "loader" ? <Loader centred /> : null}
      {view === "signed-in" ? (
        <SignedInFade>
          <AuthenticatedProviders>{app}</AuthenticatedProviders>
        </SignedInFade>
      ) : null}
      {view === "signed-out" ? app : null}
      <LaunchVersionCheck enabled={!pending} />
      <LaunchSplash handoff={pending ? null : "fade"} />
    </View>
  );
}

/** The signed-in screen, faded out ahead of a session's end so the end never cuts. */
function SignedInFade({ children }: { children: React.ReactNode }) {
  const fading = useSignedInFadingOut();
  const style = useAnimatedStyle(() => ({
    // A plain fade, kept under Reduce Motion.
    opacity: timedTo(fading ? 0 : 1, SESSION_END_FADE_MS, { keep: true }),
  }));

  // Not interactive while it fades: the session it shows is already ending.
  return (
    <Animated.View pointerEvents={fading ? "none" : "auto"} style={[styles.root, style]}>
      {children}
    </Animated.View>
  );
}

function AuthenticatedProviders({ children }: { children: React.ReactNode }) {
  const { user } = usePlatform().session;

  return (
    <OfflineController sessionUserId={user?.id ?? null}>
      <LocaleSaveScope>
        <AuthenticatedEffects />
        {children}
      </LocaleSaveScope>
    </OfflineController>
  );
}

/** Effects every signed-in tab leans on: the realtime subscriptions. */
function AuthenticatedEffects() {
  useSignOutBeforeServerChange();
  // An invite or Share Link opened signed out opens now.
  useOpenHeldLink();
  useHouseholdSubscription();
  usePermissionsSubscription();
  useConfigSubscription();
  // An import or a delete starts on any tab, so its outcome toasts here.
  useRecipeOutcomesSubscription();
  // What the Share Extension saved while the server was unreachable.
  useShareInbox();
  // Recipe Timers outlive the screen that started them: they tick and notify from here.
  useRecipeTimers();
  useNotificationTaps();
  useRecipeListSubscription();
  useRatingsSubscription();
  useCookbooksSubscription();
  usePantrySubscription();
  usePantryNotifications();
  useCalendarSubscription();
  useSharedPlanSubscription();
  // The Home Screen widgets show only what the app hands them while it runs.
  useCalendarWidgets();

  return null;
}

/** Sheets the accessory presents over any tab: Add recipe, its imports and the timer list. The
 * editor's choice, a search field over a list, presents over the editor. */
const FIT_SHEETS = [
  "add-recipe",
  "import-link",
  "import-text",
  "import-photos",
  "timers",
  "invite/[token]",
] as const;

function RootStack({ signedIn }: { signedIn: boolean }) {
  const sheetExit = useSheetExit();
  const sideBarScreens = useSideBarScreens();

  return (
    <Stack
      screenOptions={{ headerShown: false }}
      unstable_nativeProps={{ onFinishTransitioning: sheetExit }}
    >
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="share" />
        <Stack.Screen name="recipe/new" options={{ ...EDITOR_OPTIONS, ...sideBarScreens.padded }} />
        <Stack.Screen name="editor-choice" options={SEARCH_SHEET_OPTIONS} />
        {FIT_SHEETS.map((name) => (
          <Stack.Screen key={name} name={name} options={FIT_SHEET_OPTIONS} />
        ))}
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      {/* Reachable signed in or out, with no swipe back: only a new enough server leaves it. */}
      <Stack.Screen
        name="update-server"
        options={({ route }) => ({
          // Opened under the launch splash, it cuts in so the splash's own fade reveals it.
          animation: route.params && "instant" in route.params ? "none" : "fade",
          gestureEnabled: false,
        })}
      />
    </Stack>
  );
}

// ============================================================================

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
