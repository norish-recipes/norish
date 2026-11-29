import React, { useState } from "react";
import { Linking, View } from "react-native";
import { GlassIconButton } from "@/components/glass";
import { Image } from "expo-image";
import { useIntl } from "react-intl";

import {
  isYouTubePlaceholderStill,
  youtubeThumbnailUrls,
  youtubeWatchUrl,
} from "@norish/shared/lib/youtube";

/**
 * A recipe's YouTube video (ADR-0046) as a page of the hero or the viewer:
 * YouTube's still with a play button. Nothing plays here — play opens the
 * video in the YouTube app, or the browser where it isn't installed.
 */
export function YouTubePage({
  videoId,
  width,
  height,
  contentFit = "cover",
  playTop,
  children,
}: {
  videoId: string;
  width: number;
  height: number;
  contentFit?: "cover" | "contain";
  /** Where the play button sits; centred when left out. */
  playTop?: number;
  children?: React.ReactNode;
}) {
  const intl = useIntl();
  // The widescreen still first; the 4:3 one, letterboxed, where the video has none.
  const [stillMissing, setStillMissing] = useState(false);
  const stills = youtubeThumbnailUrls(videoId);

  return (
    <View style={{ width, height }} testID="recipe-youtube">
      <Image
        cachePolicy="memory-disk"
        contentFit={contentFit}
        source={{ uri: stillMissing ? stills.fallback : stills.large }}
        onError={() => setStillMissing(true)}
        onLoad={({ source }) => {
          if (isYouTubePlaceholderStill(source.width)) setStillMissing(true);
        }}
        style={{ width, height }}
      />
      <View
        className="absolute inset-x-0 items-center"
        pointerEvents="box-none"
        style={
          playTop === undefined ? { top: 0, bottom: 0, justifyContent: "center" } : { top: playTop }
        }
      >
        <GlassIconButton
          label={intl.formatMessage({ id: "recipes.carousel.youtube.play" })}
          size="large"
          symbol="play.fill"
          testID="recipe-youtube-play"
          onPress={() => void Linking.openURL(youtubeWatchUrl(videoId))}
        />
      </View>
      {children}
    </View>
  );
}
