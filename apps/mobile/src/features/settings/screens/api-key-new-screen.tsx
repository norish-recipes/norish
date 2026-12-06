import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Card } from "@/components/card";
import { OfflineCapsule } from "@/components/offline-capsule";
import { Pill } from "@/components/pill";
import { Sheet, SheetBody } from "@/components/sheet";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useText } from "@/lib/i18n/use-text";
import { useNavigation, useRouter } from "expo-router";

import { useConnectivity } from "@norish/shared-react/offline/react";
import {
  API_KEY_NAME_MAX_LENGTH,
  apiKeyName,
  useApiKeyMutations,
} from "@norish/shared-react/reader";

import { SettingsField } from "../components/settings-form";
import { settingsWrite, tellWentThroughLate } from "../utils/settings-write";

/** The create key sheet. Once made, the key is shown here only, with Copy key in the header; from
 * Create until the reader copied it and tapped Done the sheet cannot be closed, and closing it drops
 * the key for good. */
export function ApiKeyNewScreen() {
  const text = useText();
  const router = useRouter();
  const navigation = useNavigation();
  const { isOffline } = useConnectivity();
  const { createApiKey, forgetCreatedKey } = useApiKeyMutations();
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [copiedOnce, setCopiedOnce] = useState(false);
  const { copy } = useCopyToClipboard();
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

  // Copy key until the key is copied once, then Done.
  if (created !== null) {
    return (
      <Sheet
        confirm={
          copiedOnce
            ? { label: text("common.actions.done"), onPress: saved }
            : {
                label: text("settings.user.apiKeys.generatedModal.copyButton"),
                onPress: () =>
                  copy(created, { message: "settings.user.apiKeys.generatedModal.copied" }).then(
                    (went) => went && setCopiedOnce(true)
                  ),
              }
        }
        closable={false}
        name="settings-api-key-new-created"
        title={text("settings.user.apiKeys.generatedModal.title")}
      >
        <SheetBody>
          <OfflineCapsule />
          <Card>
            <View className="items-start gap-3 p-4">
              <Pill size="tag" tone={copiedOnce ? "active" : "warning"}>
                {text(copiedOnce ? "common.status.copied" : "settings.user.apiKeys.shownOnce")}
              </Pill>
              <Text
                selectable
                className="text-foreground font-mono text-[15px]"
                testID="settings-api-key-new-value"
              >
                {created}
              </Text>
            </View>
          </Card>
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
