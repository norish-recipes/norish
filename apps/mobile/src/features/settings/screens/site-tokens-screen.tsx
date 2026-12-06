import React from "react";
import { useText } from "@/lib/i18n/use-text";
import { useRouter } from "expo-router";

import { orderedSiteAuthTokens, useSiteAuthTokensRead } from "@norish/shared-react/reader";

import { ConnectionList } from "../components/connection-list";
import { SettingsGroup } from "../components/settings-group";
import { SettingsPage } from "../components/settings-page";
import { SettingsRow } from "../components/settings-row";

/** Site tokens: the Reader's header and cookie tokens by domain, each opening its panel, and Add
 * token floating at the foot. */
export function SiteTokensScreen() {
  const text = useText();
  const router = useRouter();
  const { tokens, ...read } = useSiteAuthTokensRead();

  return (
    <SettingsPage
      action={{
        label: text("settings.user.siteAuthTokens.addButton"),
        icon: "add-circle-outline",
        testID: "settings-tokens-add",
        onPress: () => router.push("/settings/token-new"),
      }}
      testID="settings-tokens-screen"
      title={text("settings.user.siteAuthTokens.title")}
    >
      <ConnectionList
        count={tokens.length}
        emptyIcon="shield-checkmark-outline"
        emptyTitle={text("settings.user.siteAuthTokens.noTokens")}
        name="settings-tokens"
        read={read}
      >
        <SettingsGroup className="pt-1">
          {orderedSiteAuthTokens(tokens).map((token) => (
            <SettingsRow
              key={token.id}
              accessory="chevron"
              subtitle={`${token.account ?? text("settings.user.siteAuthTokens.accountShared")} · ${token.name}`}
              testID={`settings-tokens-item-${token.id}`}
              title={token.domain}
              value={text(
                token.type === "header"
                  ? "settings.user.siteAuthTokens.typeHeader"
                  : "settings.user.siteAuthTokens.typeCookie"
              )}
              onPress={() => router.push({ pathname: "/settings/token", params: { id: token.id } })}
            />
          ))}
        </SettingsGroup>
      </ConnectionList>
    </SettingsPage>
  );
}
