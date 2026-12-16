"use client";

import type { FoundCode } from "@/features/groceries/hooks/use-barcode-camera";
import type { SVGProps } from "react";
import { useEffect, useRef, useState } from "react";
import { useBarcodeCamera } from "@/features/groceries/hooks/use-barcode-camera";
import { SignalSlashIcon } from "@heroicons/react/16/solid";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { Rect } from "@norish/shared/lib/scan-frame";
import { useBarcodeLookupQuery } from "@norish/shared-react/config";
import { DATA_SOURCE_LINKS } from "@norish/shared-react/ingredients";
import { BARCODE_GONE_MS } from "@norish/shared/lib/barcode";
import { codeFollower, coverToView, scanFrame } from "@norish/shared/lib/scan-frame";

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

/** The button beside the Add field that opens the scanner; offline it is greyed. */
export function ScanButton({ offline, onPress }: { offline: boolean; onPress: () => void }) {
  const t = useTranslations("groceries.pantry");

  return (
    <Button
      isIconOnly
      aria-label={t("scan")}
      className="size-12 shrink-0 rounded-full"
      data-testid="pantry-scan"
      isDisabled={offline}
      variant="secondary"
      onPress={onPress}
    >
      <BarcodeIcon className="size-5" />
    </Button>
  );
}

/** Why scanning is off: under the field, and in the viewfinder's place. */
export function ScanNeedsConnection({ className = "" }: { className?: string }) {
  const t = useTranslations("groceries.pantry");

  return (
    <p className={`text-muted flex items-center gap-1.5 text-sm ${className}`}>
      <SignalSlashIcon aria-hidden className="size-4 shrink-0" />
      {t("scanNeedsConnection")}
    </p>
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

/** The camera, with each frame's codes handed to `onScan`; it runs only while `active`. */
export function Viewfinder({
  active,
  offline,
  onScan,
}: {
  active: boolean;
  offline: boolean;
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
  const { videoRef, state } = useBarcodeCamera(active && !offline, found);

  useEffect(() => () => clearTimeout(timerRef.current), []);
  const problem = offline
    ? null
    : state === "refused"
      ? t("cameraRefused")
      : state === "unavailable"
        ? t("cameraUnavailable")
        : null;

  return (
    <div
      className="relative flex aspect-[2/1] shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-black text-white"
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
        <ScanNeedsConnection className="relative px-4 !text-white" />
      ) : problem ? (
        <p className="relative px-6 text-center text-sm">{problem}</p>
      ) : (
        <>
          {/* At its start until a code is read, then closed around it and following it. */}
          <span
            ref={frameRef}
            aria-hidden
            className="after:bg-success data-[on-code]:border-success absolute top-[30%] left-1/4 h-2/5 w-1/2 rounded-md border-2 border-white/80 transition-[left,top,width,height,border-color] duration-300 ease-(--vt-ease) after:absolute after:inset-x-0 after:top-1/2 after:h-0.5 data-[on-code]:after:hidden motion-reduce:transition-none"
            data-testid="pantry-scan-frame"
          />
          <span className="absolute bottom-3 rounded-full bg-black/60 px-3 py-1 text-sm font-medium">
            {t("pointAtBarcode")}
          </span>
        </>
      )}
    </div>
  );
}
