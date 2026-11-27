import React, { useEffect, useState } from "react";
import { OfflineCapsule } from "@/components/offline-capsule";
import { FitSheet } from "@/components/sheet";
import { SheetInput } from "@/components/sheet-input";
import { useText } from "@/lib/i18n/use-text";
import { useNavigation, useRouter } from "expo-router";

import { useConnectivity } from "@norish/shared-react/offline/react";
import { useHousehold, useHouseholdMutations } from "@norish/shared-react/reader";
import { HOUSEHOLD_NAME_MAX } from "@norish/shared/lib/household-names";

import { settingsWrite, tellWentThroughLate } from "../utils/settings-write";

/** The admin's rename sheet, mounted per opening with the household's name; it stays open while
 * the rename is under way. */
export function HouseholdNameScreen() {
  const text = useText();
  const router = useRouter();
  const navigation = useNavigation();
  const { isOffline } = useConnectivity();
  const { household } = useHousehold();
  const { renameHousehold } = useHouseholdMutations();
  const [name, setName] = useState(household?.name ?? "");
  const [sending, setSending] = useState(false);
  const trimmed = name.trim();
  const canSave = household !== null && trimmed.length > 0 && trimmed !== household.name;

  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !sending });
  }, [navigation, sending]);

  const renamed = (late: boolean) => {
    if (!navigation.isFocused()) return;
    if (late) tellWentThroughLate();
    router.back();
  };
  const sendRename = settingsWrite(
    () => (household ? renameHousehold(household.id, trimmed) : undefined),
    "household-rename",
    undefined,
    (late) => {
      if (late === true) renamed(true);
    }
  );
  const save = async () => {
    if (!canSave || isOffline) return;
    setSending(true);
    const answer = await sendRename();

    setSending(false);
    if (answer === true) renamed(false);
  };

  return (
    <FitSheet
      closable={!sending}
      confirm={{
        label: text("common.actions.save"),
        disabled: !canSave || isOffline || sending,
        onPress: () => void save(),
      }}
      name="settings-household-name"
      title={text("settings.household.info.renameTitle")}
    >
      <OfflineCapsule />
      <SheetInput
        autoCapitalize="words"
        accessibilityLabel={text("settings.household.info.nameLabel")}
        maxLength={HOUSEHOLD_NAME_MAX}
        returnKeyType="done"
        testID="settings-household-name-input"
        value={name}
        onChangeText={setName}
        onClear={() => setName("")}
        onSubmitEditing={() => void save()}
      />
    </FitSheet>
  );
}
