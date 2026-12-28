import type { ReactNode } from "react";
import React from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { SourceLink } from "@/components/source-link";
import { useTokenColor } from "@/hooks/use-token-color";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { FormattedMessage, useIntl } from "react-intl";

import { useBarcodeLookupQuery } from "@norish/shared-react/config";
import { DATA_SOURCE_LINKS } from "@norish/shared-react/ingredients";

/** Why what a sheet does is off while Offline. */
export function NeedsConnection({
  light = false,
  testID,
  children,
}: {
  light?: boolean;
  testID: string;
  children: string;
}) {
  const muted = useTokenColor("muted");

  return (
    <View className="flex-row items-center gap-1.5 px-1" testID={testID}>
      <Ionicons color={light ? "white" : muted} name="cloud-offline-outline" size={16} />
      <Text
        className={light ? "text-sm text-white" : "text-muted text-sm"}
        maxFontSizeMultiplier={light ? DISPLAY_TEXT_SCALE : undefined}
      >
        {children}
      </Text>
    </View>
  );
}

/** Why scanning is off: under the Add field, and in the viewfinder's place. */
export function ScanNeedsConnection({
  light = false,
  photos,
}: {
  light?: boolean;
  /** The scanner takes photos too. */
  photos: boolean;
}) {
  const intl = useIntl();

  return (
    <NeedsConnection light={light} testID="pantry-scan-offline">
      {intl.formatMessage({
        id: `groceries.pantry.${photos ? "scanAndPhotosNeedConnection" : "scanNeedsConnection"}`,
      })}
    </NeedsConnection>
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
            <SourceLink className="underline" url={DATA_SOURCE_LINKS.notice.off}>
              {chunks}
            </SourceLink>
          ),
        }}
      />
    </Text>
  );
}
