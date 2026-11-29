import type { VideoPlayer } from "expo-video";
import React, { useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { GestureDetector, useExclusiveGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { ZoomIn, ZoomOut } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { GlassIconButton } from "@/components/glass";
import { Ionicons } from "@/components/icon";
import { ServerImage } from "@/components/server-image";
import { lightImpact } from "@/lib/haptics";
import { sprung } from "@/lib/motion/spring";
import { useRouter } from "expo-router";
import { VideoView } from "expo-video";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";
import { useResolveClassNames } from "uniwind";

import type { FullRecipeDTO } from "@norish/shared/contracts";

import type { Item } from "../utils/hero-items";
import { usePageRoutes } from "../hooks/use-page-routes";
import { useServerVideoPlayer } from "../hooks/use-server-video-player";
import { heroItems } from "../utils/hero-items";
import { pageAt } from "../utils/viewer-pages";
import { YouTubePage } from "./youtube-page";

export const HERO_HEIGHT = 430;

/** The player is a native object, so it is set from outside the component. */
const muteVideo = (player: VideoPlayer, muted: boolean) => {
  player.muted = muted;
};

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

/** The hero's last 52% dissolves into the page, so the title sits on the ground. */
function Fade({ color }: { color: string }) {
  return (
    <View className="absolute inset-x-0 bottom-0 h-[210px]" pointerEvents="none">
      <Svg height="100%" width="100%">
        <Defs>
          <LinearGradient id="fade" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity="0" />
            <Stop offset="1" stopColor={color} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#fade)" height="100%" width="100%" />
      </Svg>
    </View>
  );
}

/** A heart that pops over the photo and, a beat later, `onDone` takes it away so it leaves. */
function HeartPop({ onDone }: { onDone: () => void }) {
  const [color] = useThemeColor(["accent-foreground"] as const);
  // An icon takes no class; its shadow's colour comes from one.
  const { color: shadow } = useResolveClassNames("text-black/30");

  return (
    <Animated.View
      className="absolute inset-x-0 top-[150px] items-center"
      entering={sprung(ZoomIn.springify()).withCallback((finished) => {
        "worklet";
        if (finished) scheduleOnRN(onDone);
      })}
      exiting={sprung(ZoomOut.springify()).delay(250)}
      pointerEvents="none"
    >
      <Ionicons
        color={color}
        name="heart"
        size={88}
        style={{ textShadowColor: shadow, textShadowRadius: 12 }}
      />
    </Animated.View>
  );
}

function Pill({ children }: { children: string }) {
  return (
    <View className="bg-background/70 h-[26px] justify-center rounded-full px-2.5">
      <Text className="text-foreground text-[13px] font-semibold">{children}</Text>
    </View>
  );
}

/** The mute toggle at the poster's bottom-left, in the same place before and during play. */
function MuteButton({ muted, onPress }: { muted: boolean; onPress: () => void }) {
  const intl = useIntl();

  return (
    <View className="absolute top-[322px] left-5">
      <GlassIconButton
        label={intl.formatMessage({
          id: muted ? "recipes.carousel.videoPlayer.unmute" : "recipes.carousel.videoPlayer.mute",
        })}
        symbol={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
        testID="recipe-video-mute"
        onPress={onPress}
      />
    </View>
  );
}

/** A video that plays in place once started; before that its poster, play, mute and length. */
function VideoPage({
  item,
  width,
  pageColor,
}: {
  item: Extract<Item, { kind: "video" }>;
  width: number;
  pageColor: string;
}) {
  const intl = useIntl();
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(true);

  return (
    <View style={{ width, height: HERO_HEIGHT }}>
      {item.poster ? (
        <ServerImage contentFit="cover" path={item.poster} style={{ width, height: HERO_HEIGHT }} />
      ) : (
        <View className="bg-default" style={{ width, height: HERO_HEIGHT }} />
      )}
      {started ? (
        <Player item={item} muted={muted} width={width} onMuted={setMuted} />
      ) : (
        <>
          <View className="absolute inset-x-0 top-[150px] items-center">
            <GlassIconButton
              label={intl.formatMessage({ id: "recipes.carousel.videoPlayer.play" })}
              size="large"
              symbol="play.fill"
              testID="recipe-video-play"
              onPress={() => setStarted(true)}
            />
          </View>
          <MuteButton muted={muted} onPress={() => setMuted(!muted)} />
        </>
      )}
      {item.duration ? (
        <View className="absolute top-[330px] right-5">
          <Pill>{clock(item.duration)}</Pill>
        </View>
      ) : null}
      <Fade color={pageColor} />
    </View>
  );
}

/** The playing video: pause over it, mute at the bottom-left and fullscreen under Back. */
function Player({
  item,
  width,
  muted,
  onMuted,
}: {
  item: Extract<Item, { kind: "video" }>;
  width: number;
  muted: boolean;
  onMuted: (muted: boolean) => void;
}) {
  const intl = useIntl();
  const [playing, setPlaying] = useState(true);
  const [view, setView] = useState<VideoView | null>(null);
  const player = useServerVideoPlayer(item.path, (created) => {
    created.muted = muted;
    created.loop = true;
    created.play();
  });

  return (
    <>
      <VideoView
        ref={setView}
        contentFit="cover"
        nativeControls={false}
        player={player}
        style={{ position: "absolute", width, height: HERO_HEIGHT }}
      />
      <View className="absolute inset-x-0 top-[150px] items-center">
        <GlassIconButton
          label={intl.formatMessage({
            id: playing
              ? "recipes.carousel.videoPlayer.pause"
              : "recipes.carousel.videoPlayer.play",
          })}
          size="large"
          symbol={playing ? "pause.fill" : "play.fill"}
          testID="recipe-video-toggle"
          onPress={() => {
            if (playing) player.pause();
            else player.play();
            setPlaying(!playing);
          }}
        />
      </View>
      <MuteButton
        muted={muted}
        onPress={() => {
          muteVideo(player, !muted);
          onMuted(!muted);
        }}
      />
      <View className="absolute top-[116px] left-5">
        <GlassIconButton
          label={intl.formatMessage({ id: "recipes.carousel.videoPlayer.fullscreen" })}
          symbol="arrow.up.left.and.arrow.down.right"
          testID="recipe-video-fullscreen"
          onPress={() => void view?.enterFullscreen()}
        />
      </View>
    </>
  );
}

/** The recipe's photo, its gallery paged with dots, or its video, fading into the page; a double
 * tap favourites with a light haptic. */
export function RecipeHero({
  recipe,
  pageColor,
  onDoubleTap,
}: {
  recipe: Pick<FullRecipeDTO, "id" | "images" | "videos" | "name" | "youtubeVideoId">;
  pageColor: string;
  onDoubleTap?: () => void;
}) {
  const intl = useIntl();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const router = useRouter();
  const [heart, setHeart] = useState<number | null>(null);
  const items = heroItems(recipe);
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    runOnJS: true,
    onActivate: () => {
      if (!onDoubleTap) return;
      lightImpact();
      setHeart((count) => (count ?? 0) + 1);
      onDoubleTap();
    },
  });
  const routes = usePageRoutes();
  const tap = useTapGesture({
    runOnJS: true,
    onActivate: () => router.push(routes.viewer(page)),
  });
  // A single tap waits for a second one to fail, so a favourite never opens the viewer.
  const gesture = useExclusiveGestures(doubleTap, tap);

  if (items.length === 0) {
    return (
      <View
        className="bg-default"
        style={{ height: HERO_HEIGHT - 120 }}
        testID="recipe-photo-empty"
      />
    );
  }

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ height: HERO_HEIGHT }} testID="recipe-hero">
        <ScrollView
          horizontal
          pagingEnabled
          scrollEnabled={items.length > 1}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(event) =>
            setPage(pageAt(event.nativeEvent.contentOffset.x, width, items.length))
          }
        >
          {items.map((item) =>
            item.kind === "youtube" ? (
              <YouTubePage
                key={item.key}
                height={HERO_HEIGHT}
                playTop={150}
                videoId={item.videoId}
                width={width}
              >
                <Fade color={pageColor} />
              </YouTubePage>
            ) : item.kind === "image" ? (
              <View key={item.key} style={{ width, height: HERO_HEIGHT }}>
                <ServerImage
                  accessibilityLabel={recipe.name}
                  contentFit="cover"
                  path={item.path}
                  style={{ width, height: HERO_HEIGHT }}
                  testID="recipe-photo"
                />
                <Fade color={pageColor} />
              </View>
            ) : (
              <VideoPage key={item.key} item={item} pageColor={pageColor} width={width} />
            )
          )}
        </ScrollView>
        {items.length > 1 ? (
          <View
            accessibilityLabel={intl.formatMessage(
              { id: "recipes.carousel.photoOf" },
              { current: page + 1, total: items.length }
            )}
            className="bg-background/60 absolute top-[330px] h-6 flex-row items-center gap-[7px] self-center rounded-xl px-2.5"
            testID="recipe-dots"
          >
            {items.map((item, index) => (
              <View
                key={item.key}
                className="bg-foreground size-[7px] rounded-full"
                style={{ opacity: index === page ? 1 : 0.3 }}
              />
            ))}
          </View>
        ) : null}
        {heart === null ? null : <HeartPop key={heart} onDone={() => setHeart(null)} />}
      </View>
    </GestureDetector>
  );
}
