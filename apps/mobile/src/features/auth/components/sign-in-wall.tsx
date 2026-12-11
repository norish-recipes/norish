import type { WallColumn } from "@/features/auth/utils/sign-in-wall";
import React, { useEffect } from "react";
import { Image, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import bowlSoup from "@/assets/sign-in/bowl-soup.jpg";
import foodBurger from "@/assets/sign-in/food-burger.jpg";
import mexicanTacos from "@/assets/sign-in/mexican-tacos.jpg";
import pancakeRaspberry from "@/assets/sign-in/pancake-raspberry.jpg";
import pancakesSyrup from "@/assets/sign-in/pancakes-syrup.jpg";
import pastaSalad from "@/assets/sign-in/pasta-salad.jpg";
import phoSoup from "@/assets/sign-in/pho-soup.jpg";
import pizzaCheese from "@/assets/sign-in/pizza-cheese.jpg";
import saladLettuce from "@/assets/sign-in/salad-lettuce.jpg";
import salmonZucchini from "@/assets/sign-in/salmon-zucchini.jpg";
import tomatoesBocconcini from "@/assets/sign-in/tomatoes-bocconcini.jpg";
import wafflesBreakfast from "@/assets/sign-in/waffles-breakfast.jpg";
import {
  columnDrift,
  WALL_COLUMNS,
  WALL_GAP,
  WALL_RADIUS,
} from "@/features/auth/utils/sign-in-wall";
import { useIsFocused } from "expo-router";

import type { SignInPhoto } from "@norish/shared/lib/sign-in-photos";

// Metro needs a static require per file, so each shared name maps to its photo here.
const PHOTOS: Record<SignInPhoto, number> = {
  "pancakes-syrup": pancakesSyrup,
  "salad-lettuce": saladLettuce,
  "food-burger": foodBurger,
  "mexican-tacos": mexicanTacos,
  "waffles-breakfast": wafflesBreakfast,
  "salmon-zucchini": salmonZucchini,
  "pasta-salad": pastaSalad,
  "pho-soup": phoSoup,
  "bowl-soup": bowlSoup,
  "tomatoes-bocconcini": tomatoesBocconcini,
  "pizza-cheese": pizzaCheese,
  "pancake-raspberry": pancakeRaspberry,
};

function Column({ column, width }: { column: WallColumn; width: number }) {
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const { start, end } = columnDrift(column, reduceMotion);
  const duration = column.seconds * 1000;
  // How far into its loop the column is, in ms; kept while paused, so the drift resumes there.
  const elapsed = useSharedValue(0);
  const drift = useFrameCallback(({ timeSincePreviousFrame }) => {
    elapsed.set((elapsed.get() + (timeSincePreviousFrame ?? 0)) % duration);
  }, false);

  // Still while another screen covers sign-in.
  useEffect(() => {
    drift.setActive(focused && end !== start);
  }, [drift, focused, start, end]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: start + ((end - start) * elapsed.get()) / duration }],
  }));

  // The tiles twice, so a whole loop's travel never shows the column's end.
  return (
    <Animated.View style={[{ width, gap: WALL_GAP }, style]}>
      {[0, 1].flatMap((copy) =>
        column.tiles.map((tile) => (
          <Image
            key={`${copy}-${tile.photo}`}
            source={PHOTOS[tile.photo]}
            style={{ width, height: tile.height, borderRadius: WALL_RADIUS }}
          />
        ))
      )}
    </Animated.View>
  );
}

/** The unfolded sign-in's drifting food photos, filling a pane `width` wide; decorative. */
export function SignInWall({ width }: { width: number }) {
  const columnWidth = (width - WALL_GAP * (WALL_COLUMNS.length - 1)) / WALL_COLUMNS.length;

  return (
    <View
      accessibilityElementsHidden
      className="flex-row overflow-hidden"
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width, gap: WALL_GAP }}
      testID="sign-in-wall"
    >
      {WALL_COLUMNS.map((column) => (
        <Column key={column.tiles[0].photo} column={column} width={columnWidth} />
      ))}
    </View>
  );
}
