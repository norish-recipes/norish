import React from "react";
import { Card, CardRow } from "@/components/card";
import { destructiveAction } from "@/components/modal-header";
import { FitSheet } from "@/components/sheet";
import { useCloseWhenGone } from "@/hooks/use-close-when-gone";
import { useText } from "@/lib/i18n/use-text";
import { useLocalSearchParams } from "expo-router";
import { useIntl } from "react-intl";

import { useConnectivity } from "@norish/shared-react/offline/react";
import { useApiKeyMutations, useProfileQuery } from "@norish/shared-react/reader";

import { useDeleteAction } from "../hooks/use-confirmed-write";
import { settingsWrite } from "../utils/settings-write";

/** One API key's panel: its status and when it was made, Disable or Enable and the red bin for
 * Delete key straight in the header. The key itself is never shown again. */
export function ApiKeyScreen() {
  const text = useText();
  const intl = useIntl();
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const profile = useProfileQuery();
  const { isOffline } = useConnectivity();
  const deleteAction = useDeleteAction();
  const { deleteApiKey, toggleApiKey } = useApiKeyMutations();
  const key = profile.apiKeys.find((each) => each.id === id);

  useCloseWhenGone(profile.answered && !key);

  if (!key) return null;

  const remove = deleteAction({
    modal: "settings.user.apiKeys.deleteModal",
    id: key.id,
    send: () => deleteApiKey(key.id),
  });

  return (
    <FitSheet
      confirm={{
        label: text(
          key.enabled ? "settings.user.apiKeys.disableKey" : "settings.user.apiKeys.enableKey"
        ),
        destructive: key.enabled === true,
        disabled: isOffline,
        onPress: settingsWrite(() => toggleApiKey(key.id, !key.enabled), `toggle:${key.id}`),
      }}
      name="settings-api-key"
      secondary={[
        {
          ...destructiveAction(text("settings.user.apiKeys.deleteKey"), remove.onPress),
          disabled: isOffline,
        },
      ]}
      title={key.name || text("settings.user.apiKeys.unnamed")}
    >
      <Card>
        <CardRow
          first
          label={text("settings.user.details.status")}
          value={text(
            key.enabled ? "settings.user.apiKeys.active" : "settings.user.apiKeys.disabled"
          )}
        />
        <CardRow
          label={text("settings.user.details.created")}
          value={intl.formatDate(new Date(key.createdAt), { dateStyle: "medium" })}
        />
      </Card>
    </FitSheet>
  );
}
