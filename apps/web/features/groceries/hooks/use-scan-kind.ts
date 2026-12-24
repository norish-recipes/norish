import { useHasDevice } from "@/features/groceries/hooks/use-has-device";

import { usePermissions } from "@norish/shared-react/reader";

/** What the scanner offers, by the key of its words: barcodes, photos too, or only photos. */
export type ScanKind = "scan" | "scanOrPhoto" | "pickOrTakePhoto";

/** What this browser and its server can do; null for neither. A photo needs no secure context. */
export function useScanKind(): ScanKind | null {
  const hasCamera = useHasDevice("videoinput");
  const canPhoto = usePermissions((permissions) => permissions.canReadPhotos);

  if (hasCamera) return canPhoto ? "scanOrPhoto" : "scan";

  return canPhoto ? "pickOrTakePhoto" : null;
}
