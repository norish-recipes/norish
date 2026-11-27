import React from "react";
import { Platform, Pressable, Share, View } from "react-native";
import Animated from "react-native-reanimated";
import { Ionicons } from "@/components/icon";
import { IconButton, iconCircle } from "@/components/icon-button";
import { SheetInput } from "@/components/sheet-input";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useTokenColor } from "@/hooks/use-token-color";
import { useText } from "@/lib/i18n/use-text";
import { usePopOnChange } from "@/lib/motion/pop-on-change";

/** A value you copy: the read-only sheet field with its copy circle beside it, as a search field
 * has its filter. The circle's icon becomes a check for a moment and the copy is spoken, so no
 * toast confirms it. `label` names the copy button, `copied` is the message spoken. A `link` gets
 * the link icon in its field and a share circle after the copy one. */
export function CopyField({
  value,
  label,
  copied: message,
  failed,
  link = false,
  testID,
}: {
  value: string;
  label: string;
  /** The id of the message announced once copied. */
  copied: string;
  /** The id of the message toasted when the copy fails. */
  failed?: string;
  link?: boolean;
  testID: string;
}) {
  const text = useText();
  const muted = useTokenColor("muted");
  const { copy, copied } = useCopyToClipboard();
  const accent = useTokenColor("accent-text");
  const foreground = useTokenColor("foreground");
  const pop = usePopOnChange(copied !== null);

  return (
    <View className="flex-row items-center gap-2">
      <View className="min-w-0 flex-1">
        <SheetInput
          editable={false}
          prefix={link ? <Ionicons color={muted} name="link-outline" size={18} /> : undefined}
          testID={testID}
          value={value}
        />
      </View>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        className={iconCircle("field")}
        testID={`${testID}-copy`}
        onPress={() => void copy(value, { message, failed })}
      >
        <Animated.View style={pop}>
          <Ionicons
            color={copied === null ? foreground : accent}
            name={copied === null ? "copy-outline" : "checkmark"}
            size={20}
          />
        </Animated.View>
      </Pressable>
      {link ? (
        <IconButton
          field
          icon="share-outline"
          label={text("recipes.actions.share")}
          testID={`${testID}-share`}
          // Android reads only `message`; iOS shares a `url` as a link.
          onPress={() =>
            void Share.share(Platform.OS === "ios" ? { url: value } : { message: value })
          }
        />
      ) : null}
    </View>
  );
}
