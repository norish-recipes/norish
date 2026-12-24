import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

import { errorKind } from "@norish/shared/lib/error-kind";
import { GROCERY_PHOTO_EDGE_PX } from "@norish/shared/lib/grocery-photo";
import { createClientLogger } from "@norish/shared/lib/logger";

const log = createClientLogger("grocery-photo");

/** A photo of groceries in memory: what is sent, and the `uri` and size it is drawn with. */
export type PhonePhoto = Blob & { uri: string; width: number; height: number };

/** Deletes a photo's temporary file; one left behind is no reason to lose the photo. */
export function deletePhoto(uri: string) {
  try {
    const file = new File(uri);

    if (file.exists) file.delete();
  } catch (error) {
    log.warn({ kind: errorKind(error) }, "Could not delete a photo's temporary file");
  }
}

/** The camera's or the picker's file as a small upright JPEG in memory. Both files are deleted
 * before it is sent, so nothing that follows can leave one behind. */
export async function smallPhoto(uri: string): Promise<PhonePhoto> {
  try {
    const image = await ImageManipulator.manipulate(uri, {
      maxWidth: GROCERY_PHOTO_EDGE_PX,
      maxHeight: GROCERY_PHOTO_EDGE_PX,
    }).renderAsync();
    const saved = await image.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.85,
      base64: true,
    });

    deletePhoto(saved.uri);
    const { width, height, base64 } = saved;
    const data = `data:image/jpeg;base64,${base64}`;
    // React Native makes no Blob of bytes, but fetch does.
    const blob = await (await fetch(data)).blob();

    return Object.assign(blob.slice(0, blob.size, "image/jpeg"), { uri: data, width, height });
  } finally {
    deletePhoto(uri);
  }
}
