import React, { useState } from "react";
import { View } from "react-native";
import { Ionicons } from "@/components/icon";
import { useGroupedFill } from "@/components/on-sheet";
import { ServerImage } from "@/components/server-image";
import { useThemeColor } from "heroui-native";

/** A recipe's photo, or a plain ground when it has none or it fails to load; the size comes from
 * `className`. */
export function CardPhoto({ image, className }: { image: string | null; className: string }) {
  const ground = useGroupedFill();
  const [muted] = useThemeColor(["muted"] as const);
  // The photo that failed, so a recycled cell's next photo still loads.
  const [failed, setFailed] = useState<string | null>(null);

  // Another photo in the cell forgets the failure, so the first one is tried again later.
  if (failed && image !== failed) setFailed(null);

  if (!image || failed === image) {
    return (
      <View className={`${ground} items-center justify-center ${className}`}>
        <Ionicons color={muted} name="image-outline" size={26} />
      </View>
    );
  }

  return (
    <ServerImage
      className={`${ground} ${className}`}
      contentFit="cover"
      path={image}
      onError={() => setFailed(image)}
    />
  );
}
