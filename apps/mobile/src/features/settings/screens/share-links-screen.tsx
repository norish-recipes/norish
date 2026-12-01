import React from "react";
import { View } from "react-native";
import { CardPhoto } from "@/components/card-photo";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";
import { useText } from "@/lib/i18n/use-text";
import { shareEnding } from "@/lib/share-subtitle";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { ShareLinkInventoryDto } from "@norish/shared/contracts/dto/share-links";
import { useMyShareLinksQuery } from "@norish/shared-react/recipes";

import { ConnectionList } from "../components/connection-list";
import { SettingsGroup } from "../components/settings-group";
import { SettingsPage } from "../components/settings-page";
import { SettingsRow } from "../components/settings-row";

/** The small mark on a cookbook's or planned recipe's picture; a recipe's has none. */
const KIND_BADGE = { cookbook: "book", plannedRecipe: "calendar" } as const;

/** What a link shares, pictured: its photo or cover, with the kind's badge. */
function LinkThumb({ share }: { share: ShareLinkInventoryDto }) {
  const kind = share.target.kind;
  const badgeInk = useTokenColor("accent-foreground");

  return (
    <View className={share.status === "active" ? "" : "opacity-50"}>
      <CardPhoto className="size-10 rounded-[10px]" image={share.image} />
      {kind === "recipe" ? null : (
        <View className="bg-accent border-surface absolute -right-1 -bottom-1 size-5 items-center justify-center rounded-full border-2">
          <Ionicons color={badgeInk} name={KIND_BADGE[kind]} size={10} />
        </View>
      )}
    </View>
  );
}

/** Share links: the Reader's public links, the working ones first and the expired and revoked
 * under their own label; each row says what it shares and opens the link's panel. */
export function ShareLinksScreen() {
  const text = useText();
  const intl = useIntl();
  const router = useRouter();
  const read = useMyShareLinksQuery();
  const date = (value: Date) => intl.formatDate(value, { month: "short", day: "numeric" });
  const groups = [
    {
      title: text("recipes.sharePanel.status.active"),
      shares: read.shares.filter((share) => share.status === "active"),
    },
    {
      title: text("settings.user.shareLinks.endedGroup"),
      shares: read.shares.filter((share) => share.status !== "active"),
    },
  ].filter((group) => group.shares.length > 0);

  return (
    <SettingsPage
      testID="settings-share-links-screen"
      title={text("settings.user.shareLinks.title")}
    >
      <ConnectionList
        count={read.shares.length}
        emptyIcon="link-outline"
        emptyTitle={text("settings.user.shareLinks.empty")}
        name="settings-share-links"
        read={read}
      >
        {groups.map((group, index) => (
          <SettingsGroup
            key={group.title}
            className={index === 0 ? "pt-1" : undefined}
            title={group.title}
          >
            {group.shares.map((share) => (
              <SettingsRow
                key={share.id}
                accessory="chevron"
                leading={<LinkThumb share={share} />}
                subtitle={[
                  text(`recipes.sharePanel.kinds.${share.target.kind}`),
                  shareEnding(
                    share,
                    (id, values) => text(`recipes.sharePanel.${id}`, values),
                    date
                  ),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                testID={`settings-share-links-item-${share.id}`}
                title={share.name}
                onPress={() =>
                  router.push({ pathname: "/settings/share-link", params: { id: share.id } })
                }
              />
            ))}
          </SettingsGroup>
        ))}
      </ConnectionList>
    </SettingsPage>
  );
}
