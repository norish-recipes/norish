import React from "react";
import { Linking } from "react-native";
import { useText } from "@/lib/i18n/use-text";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { apiKeyPrefix, useProfileQuery } from "@norish/shared-react/reader";

import { ConnectionList } from "../components/connection-list";
import { SettingsGroup } from "../components/settings-group";
import { SettingsPage } from "../components/settings-page";
import { SettingsRow } from "../components/settings-row";

const API_DOCS_URL = "https://docs.norish.dev/reference/api";

/** API keys: the Reader's keys by their first characters, each opening its panel, and Create key
 * floating at the foot. */
export function ApiKeysScreen() {
  const text = useText();
  const intl = useIntl();
  const router = useRouter();
  const profile = useProfileQuery();
  const held = profile.apiKeys.length > 0;
  // Under the keys; with none, over the empty state centred below it.
  const docs = (
    <SettingsGroup className={held ? undefined : "pt-1"}>
      <SettingsRow
        accessory="external"
        icon="document-text-outline"
        testID="settings-api-keys-docs"
        title={text("settings.user.apiKeys.docsLink")}
        onPress={() => void Linking.openURL(API_DOCS_URL)}
      />
    </SettingsGroup>
  );

  return (
    <SettingsPage
      action={{
        label: text("settings.user.apiKeys.createKey"),
        icon: "add-circle-outline",
        testID: "settings-api-keys-add",
        onPress: () => router.push("/settings/api-key-new"),
      }}
      testID="settings-api-keys-screen"
      title={text("settings.user.apiKeys.title")}
    >
      {held ? null : docs}
      <ConnectionList
        count={profile.apiKeys.length}
        emptyIcon="key-outline"
        emptyTitle={text("settings.user.apiKeys.noKeys")}
        name="settings-api-keys"
        read={profile}
      >
        <SettingsGroup className="pt-1" title={text("settings.user.apiKeys.yourKeys")}>
          {profile.apiKeys.map((key) => (
            <SettingsRow
              key={key.id}
              accessory="chevron"
              subtitle={`${apiKeyPrefix(key.start)} · ${intl.formatDate(new Date(key.createdAt), { dateStyle: "medium" })}`}
              testID={`settings-api-keys-item-${key.id}`}
              title={key.name || text("settings.user.apiKeys.unnamed")}
              value={text(
                key.enabled ? "settings.user.apiKeys.active" : "settings.user.apiKeys.disabled"
              )}
              onPress={() => router.push({ pathname: "/settings/api-key", params: { id: key.id } })}
            />
          ))}
        </SettingsGroup>
      </ConnectionList>
      {held ? docs : null}
    </SettingsPage>
  );
}
