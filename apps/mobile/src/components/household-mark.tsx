import React from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";
import { useIntl } from "react-intl";

import type { SharingHousehold } from "@norish/shared-react/reader";

/** Another household: the users icon on warm clay, never glass. `invite` is a share not yet
 * taken: the link icon in a dashed outline. */
export function HouseholdMark({
  invite = false,
  size = "row",
}: {
  invite?: boolean;
  size?: "row" | "hero";
}) {
  const ink = useTokenColor(invite ? "muted" : "household-foreground");
  const hero = size === "hero";

  return (
    <View
      className={`items-center justify-center ${hero ? "size-16 rounded-[20px]" : "size-9 rounded-[11px]"} ${invite ? "border-stroke border-[1.5px] border-dashed" : "bg-household"}`}
    >
      <Ionicons
        color={ink}
        name={invite ? "link-outline" : "people-outline"}
        size={hero ? 30 : 18}
      />
    </View>
  );
}

/** What another household shares, marked in place on a photo: its name on the same clay, where
 * the heart would be (a shared recipe or cookbook can't be favourited). */
export function SharedFromMark({
  household,
  inline = false,
}: {
  household: Pick<SharingHousehold, "name">;
  /** In the flow, as a page's header shows it, rather than on a photo's corner. */
  inline?: boolean;
}) {
  const ink = useTokenColor("household-foreground");
  const intl = useIntl();

  return (
    <View
      accessible
      accessibilityLabel={intl.formatMessage(
        { id: "recipes.savedCopy.sharedBy" },
        { name: household.name }
      )}
      className={`bg-household h-6 flex-row items-center gap-1 rounded-full px-2 ${inline ? "max-w-60" : "absolute top-2 left-2 max-w-36"}`}
      testID="shared-from-mark"
    >
      <Ionicons color={ink} name="people-outline" size={13} />
      <Text className="text-household-foreground text-xs font-medium" numberOfLines={1}>
        {household.name}
      </Text>
    </View>
  );
}
