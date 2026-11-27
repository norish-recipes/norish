import React from "react";
import { View } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";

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
