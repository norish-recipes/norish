import type { ReactNode } from "react";
import React from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import * as WebBrowser from "expo-web-browser";
import { FormattedMessage, useIntl } from "react-intl";

import { useBarcodeLookupQuery } from "@norish/shared-react/config";

const OPEN_FOOD_FACTS = "https://world.openfoodfacts.org";

/** Why scanning is off: under the Add field, and in the viewfinder's place. */
export function ScanNeedsConnection({ light = false }: { light?: boolean }) {
  const intl = useIntl();
  const muted = useTokenColor("muted");

  return (
    <View className="flex-row items-center gap-1.5 px-1" testID="pantry-scan-offline">
      <Ionicons color={light ? "white" : muted} name="cloud-offline-outline" size={16} />
      <Text
        className={light ? "text-sm text-white" : "text-muted text-sm"}
        maxFontSizeMultiplier={light ? DISPLAY_TEXT_SCALE : undefined}
      >
        {intl.formatMessage({ id: "groceries.pantry.scanNeedsConnection" })}
      </Text>
    </View>
  );
}

/** "Product data from Open Food Facts", while the lookup is on. */
export function OpenFoodFactsCredit() {
  const lookup = useBarcodeLookupQuery();

  if (!lookup) return null;

  return (
    <Text className="text-muted text-center text-xs" testID="pantry-off-credit">
      <FormattedMessage
        id="groceries.pantry.productData"
        values={{
          link: (chunks: ReactNode[]) => (
            <Text
              accessibilityRole="link"
              className="underline"
              onPress={() => void WebBrowser.openBrowserAsync(OPEN_FOOD_FACTS)}
            >
              {chunks}
            </Text>
          ),
        }}
      />
    </Text>
  );
}
