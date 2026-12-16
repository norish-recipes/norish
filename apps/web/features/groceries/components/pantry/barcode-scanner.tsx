"use client";

import type { SVGProps } from "react";
import { useState } from "react";
import { useBarcodeCamera } from "@/features/groceries/hooks/use-barcode-camera";
import { SignalSlashIcon } from "@heroicons/react/16/solid";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import { useBarcodeLookupQuery } from "@norish/shared-react/config";
import { barcodeSightings } from "@norish/shared/lib/barcode";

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
            href="https://world.openfoodfacts.org"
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

/** The camera, with each pack it counts handed to `onScan`; it runs only while `active`. */
export function Viewfinder({
  active,
  offline,
  onScan,
}: {
  active: boolean;
  offline: boolean;
  onScan: (codes: string[]) => void;
}) {
  const t = useTranslations("groceries.pantry");
  const [{ seen }] = useState(() => barcodeSightings());
  const { videoRef, state } = useBarcodeCamera(active && !offline, (texts) => {
    const codes = seen(texts);

    if (codes.length > 0) onScan(codes);
  });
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
          <span
            aria-hidden
            className="after:bg-success relative h-2/5 w-1/2 rounded-md border-2 border-white/80 after:absolute after:inset-x-0 after:top-1/2 after:h-0.5"
          />
          <span className="absolute bottom-3 rounded-full bg-black/60 px-3 py-1 text-sm font-medium">
            {t("pointAtBarcode")}
          </span>
        </>
      )}
    </div>
  );
}
