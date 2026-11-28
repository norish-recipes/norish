import type { ComponentProps } from "react";
import React, { use } from "react";
import { Text, View } from "react-native";
import { EmptyCard } from "@/components/empty-card";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";
import { closeSheet } from "@/lib/after-sheet";
import { useText } from "@/lib/i18n/use-text";
import { ServerAddressContext } from "@/lib/network/server-address";
import { isOnServer } from "@/lib/network/server-url";
import { Stack, useLocalSearchParams } from "expo-router";
import { useIntl } from "react-intl";

import type { PublicCookbookViewDTO } from "@norish/shared/contracts";
import type { PlanPlace } from "@norish/shared/contracts/zod";
import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  RecipePageProvider,
  sharedRecipeAsPage,
  ShownPageRecipe,
  useSharedViewQuery,
} from "@norish/shared-react/recipes";
import { isNotFoundError } from "@norish/shared-react/trpc";

import { RecipePage, RecipeSkeleton } from "./recipe-screen";

/** The screen's one outcome line, when it shows nothing of the link. */
function LinkOutcome(props: {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  testID: string;
}) {
  return (
    <View className="bg-background flex-1 justify-center">
      <EmptyCard placement="screen" {...props} />
    </View>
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
    <View className="flex-row items-center justify-center gap-2 px-5" testID="shared-planned-for">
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

/** What the link shows, read from this server; nothing of it is kept offline. */
function SharedLinkView({
  token,
  recipeId,
  Cookbook,
}: {
  token: string;
  recipeId: string | null;
  Cookbook: SharedCookbook;
}) {
  const text = useText();
  const { view, error } = useSharedViewQuery(token, recipeId);
  const { isOffline } = useConnectivity();

  if (!view && isNotFoundError(error)) {
    return (
      <LinkOutcome
        icon="unlink-outline"
        testID="share-link-gone"
        title={text("common.notFound.shareLink")}
      />
    );
  }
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
  if (!view) return <RecipeSkeleton />;

  const key = recipeId ? `share:${token}/${recipeId}` : `share:${token}`;

  if (view.kind === "cookbook") {
    return <Cookbook key={key} cookbook={view.cookbook} id={key} token={token} />;
  }

  return (
    <RecipePageProvider recipeId={key}>
      <ShownPageRecipe link={{ token, recipeId }} recipe={sharedRecipeAsPage(view.recipe, key)}>
        <RecipePage
          key={key}
          heading={view.kind === "plannedRecipe" ? <PlannedFor place={view.place} /> : undefined}
        />
      </ShownPageRecipe>
    </RecipePageProvider>
  );
}

/** A Share Link opened in the app (`norish://share/<token>`, a recipe of its cookbook under
 * `/recipes/<id>`): read-only. A link of another server names a token this one never made, so it
 * is never asked for. */
export function SharedLinkScreen({ Cookbook }: { Cookbook: SharedCookbook }) {
  const text = useText();
  const address = use(ServerAddressContext);
  const { token, recipeId, server } = useLocalSearchParams<{
    token: string;
    recipeId?: string;
    server?: string;
  }>();
  const elsewhere = server !== undefined && !isOnServer(address, server);

  return (
    <>
      <Stack.Screen
        options={{
          unstable_headerLeftItems: () => [
            {
              type: "button",
              label: "",
              icon: { type: "sfSymbol", name: "chevron.left" },
              identifier: "share-link-back",
              // Opened as the first screen, it leaves for home.
              onPress: closeSheet,
            },
          ],
        }}
      />
      {elsewhere ? (
        <LinkOutcome
          icon="server-outline"
          testID="share-link-other-server"
          title={text("common.links.otherServer")}
        />
      ) : (
        <SharedLinkView Cookbook={Cookbook} recipeId={recipeId ?? null} token={token} />
      )}
    </>
  );
}
