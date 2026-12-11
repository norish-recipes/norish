import type { ReactNode } from "react";
import React from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SignInWall } from "@/features/auth/components/sign-in-wall";
import { useWindowLayout } from "@/lib/window-layout";

interface AuthLayoutProps {
  /** The block centred vertically in the space above the footer. */
  children: ReactNode;
  /** Pinned to the bottom, above the home indicator. */
  footer?: ReactNode;
  /** Sets the block 40pt under the top instead of centring it, as sign-in does. */
  topAligned?: boolean;
  /** Centres the block in the whole space above the footer, with no bounce, for status screens. */
  status?: boolean;
}

/** The signed-out screens' frame: a centred block over an optional pinned footer. Unfolded, the
 * photo wall fills the left pane and the block, centred, the right column. */
export function AuthLayout({
  children,
  footer,
  topAligned = false,
  status = false,
}: AuthLayoutProps) {
  const insets = useSafeAreaInsets();
  const { sideBar, unfolded, listPane, columns } = useWindowLayout();

  const form = (
    <KeyboardAvoidingView behavior="padding" className="flex-1">
      <ScrollView
        alwaysBounceVertical={!status}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: unfolded ? columns.right.left - listPane.width : 24,
          paddingRight: unfolded ? sideBar : 24 + sideBar,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          className={
            topAligned && !unfolded
              ? "flex-1 pt-10"
              : status
                ? "flex-1 justify-center"
                : unfolded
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

  if (!unfolded) return form;

  return (
    <View className="flex-1 flex-row">
      <SignInWall width={listPane.width} />
      {form}
    </View>
  );
}
