import React, { useSyncExternalStore } from "react";
import { Share, Text, View } from "react-native";
import { CopyField } from "@/components/copy-field";
import { useText } from "@/lib/i18n/use-text";

import type { HouseholdAdminSettingsDto } from "@norish/shared/contracts/dto/household";
import {
  everySecondUntil,
  joinCodeStatus,
  noTick,
  nowToTheSecond,
  useHouseholdMutations,
} from "@norish/shared-react/reader";

import { settingsWrite } from "../utils/settings-write";
import { SettingsGroup } from "./settings-group";
import { SettingsRow } from "./settings-row";

/** The admin's join code in a copy field with its countdown, Share and Regenerate (Generate when none or expired). */
export function JoinCodeCard({ household }: { household: HouseholdAdminSettingsDto }) {
  const text = useText();
  const { regenerateJoinCode } = useHouseholdMutations();
  const expiresAt =
    household.joinCode && household.joinCodeExpiresAt
      ? new Date(household.joinCodeExpiresAt).getTime()
      : null;
  const now = useSyncExternalStore(
    expiresAt === null ? noTick : everySecondUntil(expiresAt),
    nowToTheSecond,
    nowToTheSecond
  );
  const status = joinCodeStatus(household, now);
  const code = status.kind === "active" ? household.joinCode : null;
  const regenerate = settingsWrite(() => regenerateJoinCode(household.id), "regenerate");

  return (
    <SettingsGroup title={text("settings.household.joinCode.title")}>
      {code ? (
        <>
          <View className="gap-2 px-4 py-3">
            <CopyField
              copied="settings.household.joinCode.copySuccess"
              failed="settings.household.joinCode.copyFailed"
              label={text("settings.household.joinCode.copyButton")}
              testID="settings-household-join-code"
              value={code}
            />
            <Text className="text-muted text-sm">
              {text("settings.household.joinCode.expiresIn")}{" "}
              {status.kind === "active"
                ? text("settings.household.joinCode.countdown", {
                    minutes: status.minutes,
                    seconds: status.seconds,
                  })
                : ""}
            </Text>
          </View>
          <SettingsRow
            icon="share-outline"
            testID="settings-household-share-code"
            title={text("recipes.actions.share")}
            onPress={() => void Share.share({ message: code })}
          />
          <SettingsRow
            write
            icon="refresh-outline"
            testID="settings-household-regenerate-code"
            title={text("settings.household.joinCode.regenerateButton")}
            onPress={regenerate}
          />
        </>
      ) : (
        <SettingsRow
          write
          icon="refresh-outline"
          subtitle={
            status.kind === "expired"
              ? text("settings.household.joinCode.expired")
              : text("settings.household.joinCode.noCodeDescription")
          }
          testID="settings-household-generate-code"
          title={text("settings.household.joinCode.generateButton")}
          onPress={regenerate}
        />
      )}
    </SettingsGroup>
  );
}
