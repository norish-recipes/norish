import React from "react";
import { Linking, Text, View } from "react-native";
import { PillButton } from "@/components/pill-button";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { useIntl } from "react-intl";

/** A permission refused: one line, and a button to the app's Settings; `light` over the camera. */
export function SettingsRefusal({
  line,
  light = false,
  testID,
}: {
  line: string;
  light?: boolean;
  testID: string;
}) {
  const intl = useIntl();

  return (
    <View className="items-center gap-4">
      <Text
        className={`text-center ${light ? "text-base text-white" : "text-muted text-sm"}`}
        maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
        testID={`${testID}-off`}
      >
        {line}
      </Text>
      <PillButton
        centred
        label={intl.formatMessage({ id: "common.photos.openSettings" })}
        testID={`${testID}-settings`}
        onPress={() => void Linking.openSettings()}
      />
    </View>
  );
}
