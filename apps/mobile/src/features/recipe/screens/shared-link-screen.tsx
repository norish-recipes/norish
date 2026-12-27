import type { ComponentProps } from "react";
import React from "react";
import { Text, View } from "react-native";
import { EmptyCard } from "@/components/empty-card";
import { Ionicons } from "@/components/icon";
import { ScreenHeader } from "@/components/screen-header";
import { useTokenColor } from "@/hooks/use-token-color";
import { closeSheet } from "@/lib/after-sheet";
import { useBackHeaderItem } from "@/lib/back-header-item";
import { useText } from "@/lib/i18n/use-text";
import { useWindowLayout } from "@/lib/window-layout";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { PublicCookbookViewDTO } from "@norish/shared/contracts";
import type { PlanPlace } from "@norish/shared/contracts/zod";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { DevicePreferencesForVisit } from "@norish/shared-react/reader";
import { sharedMealServings, ShownPageRecipe } from "@norish/shared-react/recipes";
import { isNotFoundError } from "@norish/shared-react/trpc";

import { ScreenKeepAwake } from "../components/screen-keep-awake";
import { useSharedLink } from "../hooks/use-shared-link";
import { RecipePage, RecipeSkeleton } from "./recipe-screen";

/** The screen's one outcome line, when it shows nothing of the link. */
function LinkOutcome(props: Omit<ComponentProps<typeof EmptyCard>, "placement">) {
  const { barSide, sideBar } = useWindowLayout();

  return (
    <View className="bg-background flex-1 justify-center" style={barSide.padding(sideBar)}>
      <ScreenHeader right={[]} />
      <EmptyCard placement="screen" {...props} />
    </View>
  );
}

/** A link that no longer works, or never did: said the same either way. */
function LinkGone({ action }: Pick<ComponentProps<typeof EmptyCard>, "action">) {
  const text = useText();

  return (
    <LinkOutcome
      action={action}
      icon="unlink-outline"
      testID="share-link-gone"
      title={text("common.notFound.shareLink")}
    />
  );
}

/** A path the app does not know, said as a dead link is, with the way home. */
export function UnknownLinkScreen() {
  const text = useText();
  const router = useRouter();

  return (
    <LinkGone
      action={{
        label: text("common.actions.goHome"),
        icon: "home-outline",
        testID: "unknown-link-home",
        onPress: () => router.replace("/"),
      }}
    />
  );
}

/** A planned recipe's day and slot over its page; the day is the plan's own date, in no time zone. */
function PlannedFor({ place }: { place: PlanPlace }) {
  const intl = useIntl();
  const muted = useTokenColor("muted");
  const day = intl.formatDate(new Date(`${place.date}T00:00:00Z`), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

  return (
    <View className="flex-row items-center justify-center gap-2" testID="shared-planned-for">
      <Ionicons color={muted} name="calendar-outline" size={18} />
      <Text className="text-foreground text-base font-semibold">
        {day} · {intl.formatMessage({ id: `common.slots.${place.slot.toLowerCase()}` })}
      </Text>
    </View>
  );
}

/** The cookbook page a cookbook's link shows, `id` its page key; the route hands it over. */
export type SharedCookbook = React.ComponentType<{
  token: string;
  id: string;
  cookbook: PublicCookbookViewDTO;
}>;

/** What the link shows, or why it shows nothing. */
function SharedLinkView({ Cookbook }: { Cookbook: SharedCookbook }) {
  const text = useText();
  const { place, view, error, link, key } = useSharedLink();
  const { isOffline } = useConnectivity();
  const { barSide, sideBar } = useWindowLayout();

  if (place === "elsewhere") {
    return (
      <LinkOutcome
        icon="server-outline"
        testID="share-link-other-server"
        title={text("common.links.otherServer")}
      />
    );
  }
  if (place === "refused" || (!view && isNotFoundError(error))) return <LinkGone />;
  if (!view && isOffline) {
    return (
      <LinkOutcome
        icon="cloud-offline-outline"
        testID="share-link-offline"
        title={text("common.links.offline")}
      />
    );
  }
  if (!view && error) {
    return (
      <LinkOutcome
        icon="alert-circle-outline"
        testID="share-link-failed"
        title={text("common.errorPage.title")}
      />
    );
  }
  if (!view) {
    return (
      <>
        <ScreenHeader right={[]} />
        <RecipeSkeleton />
      </>
    );
  }

  if (view.kind === "cookbook") {
    return (
      <View className="flex-1" style={barSide.padding(sideBar)}>
        <Cookbook key={key} cookbook={view.cookbook} id={key} token={link.token} />
      </View>
    );
  }

  // The reader's own choices apply, as on the web's; a change lasts for this link's visit.
  return (
    <DevicePreferencesForVisit key={key}>
      <ShownPageRecipe id={key} link={link} servings={sharedMealServings(view)} view={view.recipe}>
        <ScreenKeepAwake />
        <RecipePage
          key={key}
          shared
          heading={view.kind === "plannedRecipe" ? <PlannedFor place={view.place} /> : undefined}
        />
      </ShownPageRecipe>
    </DevicePreferencesForVisit>
  );
}

/** A Share Link opened in the app (`norish://share/<token>?server=…`), read-only; another server's
 * token is never asked for here, and one naming no server opens as a dead link. */
export function SharedLinkScreen({ Cookbook }: { Cookbook: SharedCookbook }) {
  const back = useBackHeaderItem("share-link-back", closeSheet);

  return (
    <>
      {/* Opened as the first screen, it leaves for home; the shown page sets the right side. */}
      <ScreenHeader left={[back]} />
      <SharedLinkView Cookbook={Cookbook} />
    </>
  );
}
