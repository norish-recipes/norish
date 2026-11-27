import React, { useEffect, useState } from "react";
import { Text } from "react-native";
import { CopyField } from "@/components/copy-field";
import { OfflineCapsule } from "@/components/offline-capsule";
import { Sheet, SheetBody } from "@/components/sheet";
import { useText } from "@/lib/i18n/use-text";
import { useNavigation, useRouter } from "expo-router";
import { FormattedMessage } from "react-intl";

import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  API_KEY_NAME_MAX_LENGTH,
  apiKeyName,
  useApiKeyMutations,
} from "@norish/shared-react/reader";

import { SettingsField } from "../components/settings-form";
import { settingsWrite, tellWentThroughLate } from "../utils/settings-write";

/** The create key sheet. Once made, the key is shown here only, in a copy field; from Create until the
 * reader saved it the sheet cannot be closed, and closing it drops the key for good. */
export function ApiKeyNewScreen() {
  const text = useText();
  const router = useRouter();
  const navigation = useNavigation();
  const { isOffline } = useConnectivity();
  const { createApiKey, forgetCreatedKey } = useApiKeyMutations();
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const locked = sending || created !== null;

  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !locked });
  }, [navigation, locked]);

  // The key is shown while this sheet is in front, one answered after the release saying it went
  // through; a sheet gone forgets it.
  const made = (key: string, late: boolean) => {
    if (!navigation.isFocused()) return forgetCreatedKey();
    if (late) tellWentThroughLate();
    setCreated(key);
  };
  const sendCreate = settingsWrite(
    () => createApiKey(apiKeyName(name)),
    "api-key-create",
    "settings.user.apiKeys.createNoAnswer",
    (late) => {
      if (typeof late === "string") made(late, true);
    }
  );
  const create = async () => {
    setSending(true);
    const key = await sendCreate();

    setSending(false);
    if (typeof key === "string") made(key, false);
  };

  const saved = () => {
    forgetCreatedKey();
    router.back();
  };

  if (created !== null) {
    return (
      <Sheet
        confirm={{
          label: text("common.actions.done"),
          onPress: saved,
        }}
        closable={false}
        name="settings-api-key-new-created"
        title={text("settings.user.apiKeys.generatedModal.title")}
      >
        <SheetBody>
          <OfflineCapsule />
          <Text className="text-warning-ink text-base">
            {text("settings.user.apiKeys.generatedModal.warning")}
          </Text>
          <CopyField
            copied="settings.user.apiKeys.generatedModal.copied"
            label={text("settings.user.apiKeys.generatedModal.copyButton")}
            testID="settings-api-key-new-value"
            value={created}
          />
          <Text className="text-muted text-sm">
            <FormattedMessage
              id="settings.user.apiKeys.generatedModal.hint"
              values={{ code: (chunks) => <Text className="font-mono">{chunks}</Text> }}
            />
          </Text>
        </SheetBody>
      </Sheet>
    );
  }

  return (
    <Sheet
      closable={!locked}
      confirm={{
        label: text("common.actions.create"),
        disabled: isOffline,
        onPress: () => void create(),
      }}
      name="settings-api-key-new"
      title={text("settings.user.apiKeys.createKey")}
    >
      <SheetBody>
        <OfflineCapsule />
        <SettingsField
          label={text("settings.user.apiKeys.keyNameLabel")}
          maxLength={API_KEY_NAME_MAX_LENGTH}
          placeholder={text("settings.user.apiKeys.keyNamePlaceholder")}
          returnKeyType="done"
          testID="settings-api-key-new-name"
          value={name}
          onChangeText={setName}
        />
      </SheetBody>
    </Sheet>
  );
}
