import React from "react";
import { Text, View } from "react-native";
import { Card, CardRow } from "@/components/card";
import { HouseholdMark } from "@/components/household-mark";
import { Ionicons } from "@/components/icon";
import { OfflineCapsule } from "@/components/offline-capsule";
import { FitSheet } from "@/components/sheet";
import { useTokenColor } from "@/hooks/use-token-color";
import { openAfterSheet, useSheetPresenting } from "@/lib/after-sheet";
import { useText } from "@/lib/i18n/use-text";
import { useLinkPlace } from "@/lib/network/link-place";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  SHARE_INVITE_REFUSAL_COPY,
  shareInviteAcceptance,
  SHARE_SETTINGS as SHARES,
  shareText,
  useHouseholdShareMutations,
  useShareClock,
  useShareInviteQuery,
  SHARE_WORDS as WORDS,
} from "@norish/shared-react/reader";
import { resolveExpiresAt } from "@norish/shared/lib/expiry-policies";

import { CheckedWhat } from "../components/share-facts";

/** The sheet's one outcome line: a refused or gone invite, or one of another server. */
function InviteOutcome({ title }: { title: string }) {
  const text = useText();
  const muted = useTokenColor("muted");

  return (
    <FitSheet name="share-invite" title={text(`${SHARES}.invite.title`)}>
      <Card>
        <View className="flex-row items-center gap-3 px-4.5 py-4" testID="share-invite-refused">
          <Ionicons color={muted} name="unlink-outline" size={24} />
          <Text className="text-foreground flex-1 text-base font-medium">{title}</Text>
        </View>
      </Card>
    </FitSheet>
  );
}

/** A Household Share invite opened in the app; one of another server, or naming none, is never
 * asked for here. */
export function ShareInviteScreen() {
  const text = useText();
  const place = useLinkPlace("invite");

  if (place === "elsewhere") return <InviteOutcome title={text("common.links.otherServer")} />;
  if (place === "refused") return <InviteOutcome title={text(SHARE_INVITE_REFUSAL_COPY.gone)} />;

  return <ShareInvite />;
}

/** Who shares what and for how long. Only the admin accepts; closing the sheet declines, and a
 * refused invite says why. */
function ShareInvite() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const text = useText();
  const intl = useIntl();
  const router = useRouter();
  const sheet = useSheetPresenting();
  const now = useShareClock();
  const { isOffline } = useConnectivity();
  const { data: view, isError } = useShareInviteQuery(token);
  const { acceptInvite, pending } = useHouseholdShareMutations();
  const { say } = shareText(useText());
  const { canAccept, onlyAdmin } = shareInviteAcceptance(view);
  const title = text(`${SHARES}.invite.title`);

  if (isError || view?.state === "refused") {
    return (
      <InviteOutcome
        title={text(SHARE_INVITE_REFUSAL_COPY[view?.state === "refused" ? view.refusal : "gone"])}
      />
    );
  }

  const ends = view ? resolveExpiresAt(view.expiryPolicy, new Date(now)) : null;

  return (
    <FitSheet
      confirm={{
        label: text(`${SHARES}.invite.accept`),
        disabled: !canAccept || isOffline || pending.accept,
        onPress: async () => {
          // The household screen, where the share now shows.
          if (await acceptInvite(token)) {
            openAfterSheet(sheet, () => router.navigate("/settings/household"));
          }
        },
      }}
      name="share-invite"
      title={title}
    >
      <OfflineCapsule />
      <View className="items-center gap-1.5 pt-1.5 pb-1">
        <HouseholdMark size="hero" />
        {view ? (
          <>
            <Text className="text-foreground mt-1.5 text-[22px] font-semibold">
              {view.sharingHouseholdName}
            </Text>
            <Text className="text-muted text-[15px]">
              {text(`${SHARES}.invite.wantsToShare`, { name: view.receivingHouseholdName })}
            </Text>
          </>
        ) : (
          <Skeleton className="mt-1.5 h-7 w-40 rounded-md" />
        )}
      </View>
      {view ? (
        <Card>
          <CheckedWhat share={view} />
          <CardRow
            label={text(`${SHARES}.for`)}
            value={
              ends
                ? text(`${SHARES}.invite.forUntil`, {
                    duration: text(`${WORDS}.durations.${view.expiryPolicy}`),
                    date: intl.formatDate(ends, { dateStyle: "medium" }),
                  })
                : text(`${WORDS}.durations.forever`)
            }
          />
        </Card>
      ) : null}
      {onlyAdmin ? (
        <Text className="text-muted text-center text-[15px]" testID="share-invite-admin-only">
          {say(onlyAdmin)}
        </Text>
      ) : null}
    </FitSheet>
  );
}
