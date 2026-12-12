import type { WindowLayout } from "@/lib/window-layout";
import type { VideoPlayer } from "expo-video";
import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { GestureDetector, useExclusiveGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { ZoomIn, ZoomOut } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { FadeEdge } from "@/components/fade-edge";
import { GlassIconButton } from "@/components/glass";
import { Ionicons } from "@/components/icon";
import { ServerImage } from "@/components/server-image";
import { lightImpact } from "@/lib/haptics";
import { sprung } from "@/lib/motion/spring";
import { useWindowLayout } from "@/lib/window-layout";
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

export const HERO_HEIGHT = 430;
/** The title's overlap of an unframed photo. */
export const HERO_OVERLAP = 48;
/** A recipe with no photo draws an empty box this much shorter. */
const EMPTY_SHORTFALL = 120;
/** The fullscreen button's top under Back, and how far over the shown photo's end mute sits. */
const UNDER_BACK = 116;
const MUTE_RISE = 60;
const BUTTON = 44;
const FADE_HEIGHT = 210;

/** An unframed photo's full height, its overlap by the title, and the least it shrinks to: a
 * photo keeps fullscreen clear above mute, an empty box keeps clear of Back. */
export function heroPhoto(hasPhoto: boolean) {
  return hasPhoto
    ? {
        full: HERO_HEIGHT,
        overlap: HERO_OVERLAP,
        least: HERO_OVERLAP + UNDER_BACK + BUTTON + 8 + MUTE_RISE,
      }
    : {
        full: HERO_HEIGHT - EMPTY_SHORTFALL,
        overlap: HERO_OVERLAP,
        least: HERO_OVERLAP + UNDER_BACK,
      };
}

/** A photo's size and where its controls sit; a framed one has no title over its end, and an
 * unframed one runs under the side bar. */
function heroFrame(
  width: number,
  height: number,
  framed: boolean,
  barRoom: WindowLayout["barRoom"]
) {
  const shown = framed ? height : height - HERO_OVERLAP;

  return {
    width,
    height,
    spots: {
      centre: shown / 2 - 41,
      mute: shown - MUTE_RISE,
      badge: shown - 52,
      fullscreen: framed ? 16 : UNDER_BACK,
      start: framed ? 20 : 20 + barRoom.left,
      end: framed ? 16 : 20 + barRoom.right,
    },
  };
}

type Frame = ReturnType<typeof heroFrame>;

/** The player is a native object, so it is set from outside the component. */
const muteVideo = (player: VideoPlayer, muted: boolean) => {
  player.muted = muted;
};

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

/** The hero's lower half dissolves into the page, so the title sits on the ground. */
const Fade = ({ color, height }: { color: string; height: number }) => (
  <FadeEdge
    color={color}
    edge="bottom"
    height={(height * FADE_HEIGHT) / HERO_HEIGHT}
    solidFraction={0}
  />
);

/** A heart that pops over the photo and, a beat later, `onDone` takes it away so it leaves. */
function HeartPop({ top, onDone }: { top: number; onDone: () => void }) {
  const [color] = useThemeColor(["accent-foreground"] as const);
  // An icon takes no class; its shadow's colour comes from one.
  const { color: shadow } = useResolveClassNames("text-black/30");

  return (
    <Animated.View
      className="absolute inset-x-0 items-center"
      style={{ top }}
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
function MuteButton({
  muted,
  spots,
  onPress,
}: {
  muted: boolean;
  spots: Frame["spots"];
  onPress: () => void;
}) {
  const intl = useIntl();

  return (
    <View className="absolute" style={{ top: spots.mute, left: spots.start }}>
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
  frame,
  pageColor,
}: {
  item: Extract<Item, { kind: "video" }>;
  frame: Frame;
  pageColor: string | null;
}) {
  const { width, height, spots } = frame;
  const intl = useIntl();
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(true);

  return (
    <View style={{ width, height }}>
      {item.poster ? (
        <ServerImage contentFit="cover" path={item.poster} style={{ width, height }} />
      ) : (
        <View className="bg-default" style={{ width, height }} />
      )}
      {started ? (
        <Player frame={frame} item={item} muted={muted} onMuted={setMuted} />
      ) : (
        <>
          <View className="absolute inset-x-0 items-center" style={{ top: spots.centre }}>
            <GlassIconButton
              label={intl.formatMessage({ id: "recipes.carousel.videoPlayer.play" })}
              size="large"
              symbol="play.fill"
              testID="recipe-video-play"
              onPress={() => setStarted(true)}
            />
          </View>
          <MuteButton muted={muted} spots={spots} onPress={() => setMuted(!muted)} />
        </>
      )}
      {item.duration ? (
        <View className="absolute" style={{ top: spots.badge, right: spots.end }}>
          <Pill>{clock(item.duration)}</Pill>
        </View>
      ) : null}
      {pageColor ? <Fade color={pageColor} height={height} /> : null}
    </View>
  );
}

/** The playing video: pause over it, mute at the bottom-left and fullscreen under Back. */
function Player({
  item,
  frame: { width, height, spots },
  muted,
  onMuted,
}: {
  item: Extract<Item, { kind: "video" }>;
  frame: Frame;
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
        style={{ position: "absolute", width, height }}
      />
      <View className="absolute inset-x-0 items-center" style={{ top: spots.centre }}>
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
        spots={spots}
        onPress={() => {
          muteVideo(player, !muted);
          onMuted(!muted);
        }}
      />
      <View className="absolute" style={{ top: spots.fullscreen, left: spots.start }}>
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

/** The recipe's photo, gallery or video, faded into the page or `framed` `width` wide; a double tap
 * favourites. Without a photo it draws an empty box `height` tall. */
export function RecipeHero({
  recipe,
  pageColor,
  height,
  framed,
  onDoubleTap,
}: {
  recipe: Pick<FullRecipeDTO, "id" | "images" | "videos" | "name">;
  pageColor: string;
  height: number;
  framed?: { width: number };
  onDoubleTap?: () => void;
}) {
  const intl = useIntl();
  const window = useWindowLayout();
  const width = framed?.width ?? window.width;
  const fade = framed ? null : pageColor;
  const items = heroItems(recipe);
  const frame = heroFrame(width, height, framed !== undefined, window.barRoom);
  const { spots } = frame;
  const [page, setPage] = useState(0);
  const router = useRouter();
  const [heart, setHeart] = useState<number | null>(null);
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
        className={`bg-default ${framed ? "rounded-3xl" : ""}`}
        style={{ height }}
        testID="recipe-photo-empty"
      />
    );
  }

  return (
    <GestureDetector gesture={gesture}>
      <View
        className={framed ? "overflow-hidden rounded-3xl" : ""}
        style={{ height }}
        testID="recipe-hero"
      >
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
            item.kind === "image" ? (
              <View key={item.key} style={{ width, height }}>
                <ServerImage
                  accessibilityLabel={recipe.name}
                  contentFit="cover"
                  path={item.path}
                  style={{ width, height }}
                  testID="recipe-photo"
                />
                {fade ? <Fade color={fade} height={height} /> : null}
              </View>
            ) : (
              <VideoPage key={item.key} frame={frame} item={item} pageColor={fade} />
            )
          )}
        </ScrollView>
        {items.length > 1 ? (
          <View
            accessibilityLabel={intl.formatMessage(
              { id: "recipes.carousel.photoOf" },
              { current: page + 1, total: items.length }
            )}
            className="bg-background/60 absolute h-6 flex-row items-center gap-[7px] self-center rounded-xl px-2.5"
            style={{ top: spots.badge }}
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
        {heart === null ? null : (
          <HeartPop key={heart} top={spots.centre} onDone={() => setHeart(null)} />
        )}
      </View>
    </GestureDetector>
  );
}
