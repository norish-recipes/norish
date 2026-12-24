"use client";

import type { FoundCode } from "@/features/groceries/hooks/use-barcode-camera";
import type { SVGProps } from "react";
import { useEffect, useRef, useState } from "react";
import { NeedsConnection } from "@/features/groceries/components/needs-connection";
import { useBarcodeCamera } from "@/features/groceries/hooks/use-barcode-camera";
import { useHasDevice } from "@/features/groceries/hooks/use-has-device";
import { CameraIcon, PhotoIcon } from "@heroicons/react/16/solid";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { GroceryPhoto } from "@norish/shared-react/groceries";
import type { Rect } from "@norish/shared/lib/scan-frame";
import { useBarcodeLookupQuery } from "@norish/shared-react/config";
import { DATA_SOURCE_LINKS } from "@norish/shared-react/ingredients";
import { usePermissions } from "@norish/shared-react/reader";
import { BARCODE_GONE_MS } from "@norish/shared/lib/barcode";
import { codeFollower, coverToView, scanFrame } from "@norish/shared/lib/scan-frame";

import { PhotoThumb, PickPhotoButton } from "./photo-stage";

/** Bars in a viewfinder's corners: the scan button's mark. */
function BarcodeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden fill="none" stroke="currentColor" viewBox="0 0 20 20" {...props}>
      <path
        d="M2.5 6V4a1.5 1.5 0 0 1 1.5-1.5h2M14 2.5h2A1.5 1.5 0 0 1 17.5 4v2M17.5 14v2a1.5 1.5 0 0 1-1.5 1.5h-2M6 17.5H4A1.5 1.5 0 0 1 2.5 16v-2"
        strokeLinecap="round"
        strokeWidth="1.5"
      />
      <path d="M6 6.5v7M8.5 6.5v7M10.5 6.5v7M13.5 6.5v7" strokeWidth="1.5" />
    </svg>
  );
}

/** What the scanner offers, by the key of its words: barcodes, photos too, or only photos. */
export type ScanKind = "scan" | "scanOrPhoto" | "pickOrTakePhoto";

/** What this browser and its server can do; null for neither. A photo needs no secure context. */
export function useScanKind(): ScanKind | null {
  const hasCamera = useHasDevice("videoinput");
  const canPhoto = usePermissions((permissions) => permissions.canReadPhotos);

  if (hasCamera) return canPhoto ? "scanOrPhoto" : "scan";

  return canPhoto ? "pickOrTakePhoto" : null;
}

const SCAN_ICONS = { scan: BarcodeIcon, scanOrPhoto: CameraIcon, pickOrTakePhoto: PhotoIcon };

/** The button beside the Add field that opens the scanner or picks a photo; offline it is greyed. */
export function ScanButton({
  kind,
  offline,
  onPress,
}: {
  kind: ScanKind;
  offline: boolean;
  onPress: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const Icon = SCAN_ICONS[kind];

  return (
    <Button
      isIconOnly
      aria-label={t(kind)}
      className="size-12 shrink-0 rounded-full"
      data-testid="pantry-scan"
      isDisabled={offline}
      variant="secondary"
      onPress={onPress}
    >
      <Icon className="size-5" />
    </Button>
  );
}

/** "Product data from Open Food Facts", while the lookup is on. */
export function OpenFoodFactsCredit() {
  const t = useTranslations("groceries.pantry");
  const lookup = useBarcodeLookupQuery();

  if (!lookup) return null;

  return (
    <p className="text-muted text-center text-xs" data-testid="pantry-off-credit">
      {t.rich("productData", {
        link: (chunks) => (
          <a
            className="underline underline-offset-2"
            href={DATA_SOURCE_LINKS.notice.off}
            rel="noreferrer"
            target="_blank"
          >
            {chunks}
          </a>
        ),
      })}
    </p>
  );
}

/** The camera, with each frame's codes handed to `onScan`; it runs only while `active`. Where the
 * server reads `photos` it has a shutter and a button to pick one. */
export function Viewfinder({
  active,
  offline,
  photos = null,
  onScan,
}: {
  active: boolean;
  offline: boolean;
  photos?: {
    /** The photo last read, which its button brings back. */
    last: { photo: GroceryPhoto; onShow: () => void } | null;
    onTake: (video: HTMLVideoElement) => void;
    onPick: () => void;
  } | null;
  onScan: (texts: string[]) => void;
}) {
  const t = useTranslations("groceries.pantry");
  const frameRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [follows] = useState(codeFollower);

  /** The frame around a code, else at its start; set on the element, as codes come every frame. */
  const place = (frame: Rect | null) => {
    const element = frameRef.current;

    clearTimeout(timerRef.current);
    if (!element) return;
    element.toggleAttribute("data-on-code", frame !== null);
    element.style.left = frame ? `${frame.x}px` : "";
    element.style.top = frame ? `${frame.y}px` : "";
    element.style.width = frame ? `${frame.width}px` : "";
    element.style.height = frame ? `${frame.height}px` : "";
    if (frame) timerRef.current = setTimeout(() => place(null), BARCODE_GONE_MS);
  };
  const found = (codes: FoundCode[], video: HTMLVideoElement) => {
    onScan(codes.map((code) => code.rawValue));
    const now = Date.now();
    const followed = codes.filter((code) => follows(code.rawValue, now)).at(-1);

    if (!followed || video.videoWidth === 0) return;
    const view = { width: video.clientWidth, height: video.clientHeight };
    const box = coverToView(
      followed.boundingBox,
      { width: video.videoWidth, height: video.videoHeight },
      view
    );

    place(scanFrame(box, { x: 0, y: 0, ...view }));
  };
  const { videoRef, state } = useBarcodeCamera(active && !offline, found, photos !== null);

  useEffect(() => () => clearTimeout(timerRef.current), []);
  // Opened from a photo over a scrolled list, it would start above the panel's edge.
  useEffect(() => {
    videoRef.current?.scrollIntoView({ block: "nearest" });
  }, [videoRef]);
  const problem = offline
    ? null
    : state === "refused"
      ? t("cameraRefused")
      : state === "unavailable"
        ? t("cameraUnavailable")
        : null;

  return (
    <div
      className={`relative flex ${photos ? "h-72" : "aspect-[2/1]"} shrink-0 flex-col items-center justify-center gap-3.5 overflow-hidden rounded-2xl bg-black`}
      data-camera={offline ? "offline" : state}
      data-testid="pantry-viewfinder"
    >
      <video
        ref={videoRef}
        muted
        playsInline
        aria-hidden
        className={`absolute inset-0 size-full object-cover ${state === "on" && !offline ? "" : "invisible"}`}
      />
      {offline ? (
        <NeedsConnection className="relative px-4 !text-white">
          {t(photos ? "scanAndPhotosNeedConnection" : "scanNeedsConnection")}
        </NeedsConnection>
      ) : problem ? (
        <>
          <p className="relative px-6 text-center text-sm text-white">{problem}</p>
          {photos ? (
            <PickPhotoButton onPress={photos.onPick}>{t("pickPhoto")}</PickPhotoButton>
          ) : null}
        </>
      ) : (
        <>
          {/* At its start until a code is read, then closed around it and following it. */}
          <span
            ref={frameRef}
            aria-hidden
            className="after:bg-success data-[on-code]:border-success absolute top-[30%] left-1/4 h-2/5 w-1/2 rounded-md border-2 border-white/80 transition-[left,top,width,height,border-color] duration-300 ease-(--vt-ease) after:absolute after:inset-x-0 after:top-1/2 after:h-0.5 data-[on-code]:after:hidden motion-reduce:transition-none"
            data-testid="pantry-scan-frame"
          />
          <span
            className={`absolute rounded-full bg-black/60 px-3 py-1 text-sm font-medium text-white ${photos ? "top-3" : "bottom-3"}`}
          >
            {t(photos ? "pointOrTakePhoto" : "pointAtBarcode")}
          </span>
          {photos ? (
            <div className="absolute inset-x-5 bottom-3.5 flex items-center justify-between">
              <Button
                isIconOnly
                aria-label={t("pickPhoto")}
                className="size-12 rounded-full bg-black/60 text-white"
                variant="tertiary"
                onPress={photos.onPick}
              >
                <PhotoIcon className="size-5" />
              </Button>
              <Button
                isIconOnly
                aria-label={t("takePhoto")}
                className="size-15 rounded-full border-4 border-white bg-transparent p-1"
                data-testid="pantry-shutter"
                isDisabled={state !== "on"}
                variant="tertiary"
                onPress={() => videoRef.current && photos.onTake(videoRef.current)}
              >
                <span className="size-full rounded-full bg-white" />
              </Button>
              <span className="flex size-12 items-center justify-center">
                {photos.last ? (
                  <PhotoThumb
                    label={t("showPhoto")}
                    photo={photos.last.photo}
                    onPress={photos.last.onShow}
                  />
                ) : null}
              </span>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
