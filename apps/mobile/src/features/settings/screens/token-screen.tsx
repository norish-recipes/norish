import React from "react";
import { Card, CardRow } from "@/components/card";
import { destructiveAction } from "@/components/modal-header";
import { FitSheet } from "@/components/sheet";
import { useCloseWhenGone } from "@/hooks/use-close-when-gone";
import { useText } from "@/lib/i18n/use-text";
import { useLocalSearchParams } from "expo-router";

import { useConnectivity } from "@norish/shared-react/offline/react";
import { useSiteAuthTokenMutations, useSiteAuthTokensRead } from "@norish/shared-react/reader";

import { useDeleteAction } from "../hooks/use-confirmed-write";

/** One site token's panel: its type, account and name, with the red bin for Delete token in the
 * header. Its value is never shown again. */
export function TokenScreen() {
  const text = useText();
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const { tokens, answered } = useSiteAuthTokensRead();
  const { isOffline } = useConnectivity();
  const deleteAction = useDeleteAction();
  const { removeToken } = useSiteAuthTokenMutations();
  const token = tokens.find((each) => each.id === id);
  const scope = "settings.user.siteAuthTokens";

  useCloseWhenGone(answered && !token);

  if (!token) return null;

  const remove = deleteAction({
    modal: `${scope}.deleteModal`,
    id: token.id,
    send: () => removeToken(token.id),
  });

  return (
    <FitSheet
      name="settings-token"
      secondary={[
        {
          ...destructiveAction(text(`${scope}.deleteModal.confirmButton`), remove.onPress),
          disabled: isOffline,
        },
      ]}
      title={token.domain}
    >
      <Card>
        <CardRow
          first
          label={text(`${scope}.type`)}
          value={text(token.type === "header" ? `${scope}.typeHeader` : `${scope}.typeCookie`)}
        />
        <CardRow
          label={text(`${scope}.account`)}
          value={token.account ?? text(`${scope}.accountShared`)}
        />
        <CardRow label={text(`${scope}.name`)} value={token.name} />
      </Card>
    </FitSheet>
  );
}
