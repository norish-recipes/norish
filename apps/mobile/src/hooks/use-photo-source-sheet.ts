import type * as ImagePicker from "expo-image-picker";
import { ActionSheetIOS } from "react-native";
import { useCancelButton } from "@/hooks/use-cancel-button";
import { usePhotoPicker } from "@/hooks/use-photo-picker";
import { useIntl } from "react-intl";

/** Asks library or camera in the native action sheet, then hands the picked photos to `onPicked`;
 * a `remove` adds the red option that takes the current photo away. */
export function usePhotoSourceSheet(title: string) {
  const intl = useIntl();
  const cancel = useCancelButton();
  const { sources, pick } = usePhotoPicker();

  return (
    options: ImagePicker.ImagePickerOptions,
    onPicked: (assets: ImagePicker.ImagePickerAsset[]) => void,
    remove?: { label: string; onPress: () => void }
  ) =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [
          ...sources.map((source) =>
            intl.formatMessage({
              id:
                source === "camera"
                  ? "recipes.cookbooks.coverFromCamera"
                  : "recipes.cookbooks.coverFromLibrary",
            })
          ),
          ...(remove ? [remove.label] : []),
          cancel.text,
        ],
        destructiveButtonIndex: remove ? sources.length : undefined,
        cancelButtonIndex: sources.length + (remove ? 1 : 0),
      },
      (index) => {
        const source = sources[index];

        if (source) void pick(source, options, onPicked);
        else if (remove && index === sources.length) remove.onPress();
      }
    );
}
