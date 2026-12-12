import type { ReactNode } from "react";
import React from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { SignInWall } from "@/features/auth/components/sign-in-wall";
import { useWindowInsets, useWindowLayout } from "@/lib/window-layout";

interface AuthLayoutProps {
  /** The block centred vertically in the space above the footer. */
  children: ReactNode;
  /** Pinned to the bottom, above the home indicator. */
  footer?: ReactNode;
  /** Sets the block 40pt under the top instead of centring it, as sign-in does, and 52pt over the
   * footer, which the keyboard would otherwise close up. */
  topAligned?: boolean;
  /** Centres the block in the whole space above the footer, with no bounce, for status screens. */
  status?: boolean;
  /** Unfolded, puts the photo wall in the left pane and the block in the right column. */
  wall?: boolean;
}

/** The signed-out screens' frame: a centred block over an optional pinned footer. */
export function AuthLayout({
  children,
  footer,
  topAligned = false,
  status = false,
  wall = false,
}: AuthLayoutProps) {
  const insets = useWindowInsets();
  const { barRoom, unfolded, listPane, foldGutter, endRoom, centredColumnSide } = useWindowLayout();
  const split = wall && unfolded;
  // Unfolded without the wall, the block keeps the width of the wall's form column.
  const side = centredColumnSide ?? 24;

  const form = (
    <KeyboardAvoidingView behavior="padding" className="flex-1">
      <ScrollView
        alwaysBounceVertical={!status}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: split ? foldGutter : side + barRoom.left,
          paddingRight: split ? endRoom : side + barRoom.right,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          className={
            topAligned && !split
              ? "flex-1 pt-10 pb-13"
              : status
                ? "flex-1 justify-center"
                : split
                  ? "flex-1 justify-center py-5"
                  : "flex-1 justify-center pb-10"
          }
        >
          {children}
        </View>
        {footer}
      </ScrollView>
    </KeyboardAvoidingView>
  );

  // One tree in both postures, so a fold keeps what the form holds.
  return (
    <View className="flex-1 flex-row">
      {split && <SignInWall width={listPane.width} />}
      {form}
    </View>
  );
}
