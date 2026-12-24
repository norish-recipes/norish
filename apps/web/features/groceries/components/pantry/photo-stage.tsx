"use client";

import type { ReactNode, Ref } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { findRowId, lightedBy } from "@/features/groceries/lib/photo-finds";
import { CameraIcon, ExclamationCircleIcon, PhotoIcon } from "@heroicons/react/16/solid";
import { Button, Spinner } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { GroceryPhoto, ToAddRow, useGroceryPhotos } from "@norish/shared-react/groceries";
import { boxedFinds } from "@norish/shared-react/groceries";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";

type Photos = ReturnType<typeof useGroceryPhotos<Blob>>;

/** The share of the photo a lit find's name needs above its box, else it goes inside. */
const NAME_ROOM = 0.12;

/** What a photo says of itself until its finds are on the list: a key of its words. */
const PHOTO_WORDS = {
  reading: "readingPhoto",
  empty: "photoEmpty",
  failed: "photoFailed",
  refused: "photoRefused",
} as const;

/** A photo's object URL, made as something shows it and revoked once that goes. */
function previewOf(file: Blob) {
  let url: string | undefined;

  return {
    current: () => url,
    subscribe: () => {
      const made = URL.createObjectURL(file);

      url = made;

      return () => URL.revokeObjectURL(made);
    },
  };
}

/** A photo from memory, for as long as it is mounted: another photo takes another `key`. */
function MemoryPhoto({ file, alt, className }: { file: Blob; alt: string; className: string }) {
  const [preview] = useState(() => previewOf(file));
  const url = useSyncExternalStore(preview.subscribe, preview.current, () => undefined);

  // Its size is the photo's own, whatever is said here.
  return url ? (
    <Image
      unoptimized
      alt={alt}
      className={className}
      height={1}
      loading="eager"
      src={url}
      width={1}
    />
  ) : null;
}

/** A photo as a small button that brings it back on screen. */
export function PhotoThumb({
  photo,
  label,
  shown = false,
  onPress,
}: {
  photo: GroceryPhoto;
  label: string;
  shown?: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      isIconOnly
      aria-label={label}
      aria-pressed={shown}
      className={`size-10 shrink-0 overflow-hidden rounded-xl bg-transparent p-0 ring-white ${shown ? "ring-2" : "ring-1"}`}
      variant="tertiary"
      onPress={onPress}
    >
      {photo.file ? (
        <MemoryPhoto key={photo.id} alt="" className="size-full object-cover" file={photo.file} />
      ) : null}
    </Button>
  );
}

/** A button over the camera or a photo that picks another. */
export function PickPhotoButton({
  ref,
  offline = false,
  onPress,
  children,
}: {
  ref?: Ref<HTMLButtonElement>;
  offline?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Button ref={ref} isDisabled={offline} size="sm" variant="tertiary" onPress={onPress}>
      <PhotoIcon aria-hidden className="size-4" />
      {children}
    </Button>
  );
}

/** The things found, each boxed on the photo: the one lit is green and says its name. */
function Finds({
  photo,
  rows,
  lit,
  onLight,
}: {
  photo: GroceryPhoto;
  rows: readonly ToAddRow[];
  lit: string | null;
  onLight: (row: string) => void;
}) {
  const locale = useLocale();

  /** Lights a find, with its row in view. */
  const point = (row: string) => {
    onLight(row);
    document.getElementById(findRowId(row))?.scrollIntoView({ block: "nearest" });
  };

  return boxedFinds(photo).map(({ row: key, box }) => {
    const row = rows.find((one) => one.key === key);

    if (row?.status !== "food") return null;
    const name = foodDisplayName(row.food, locale);
    const isLit = lit === key;
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    const onRightHalf = (box.left + box.right) / 2 > 0.5;
    // The name goes on the side of the photo with room for it.
    const side = onRightHalf ? { right: 0 } : { left: 0 };

    return (
      <button
        key={key}
        aria-label={name}
        aria-current={isLit}
        className={`absolute cursor-[var(--cursor-interactive)] rounded-lg border-2 shadow-[0_0_0_1px_rgb(0_0_0/0.45),inset_0_0_0_1px_rgb(0_0_0/0.25)] outline-none focus-visible:ring-2 focus-visible:ring-white ${
          isLit ? "border-success" : "border-white/90"
        }`}
        data-photo-find={name}
        style={{
          left: `${box.left * 100}%`,
          top: `${box.top * 100}%`,
          width: `${width * 100}%`,
          height: `${height * 100}%`,
          // The smaller of two that overlap can be pressed.
          zIndex: Math.round((1 - width * height) * 100),
        }}
        type="button"
        onClick={() => point(key)}
        {...lightedBy(
          () => point(key),
          () => onLight(key)
        )}
      >
        {isLit ? (
          <span
            className={`bg-success text-success-foreground pointer-events-none absolute max-w-40 truncate rounded-full px-2 py-0.5 text-xs font-semibold ${
              box.top > NAME_ROOM ? "bottom-full mb-1" : "top-1"
            }`}
            style={side}
          >
            {name}
          </span>
        ) : null}
      </button>
    );
  });
}

/** The photo in the camera's place: being read, its finds boxed over the list, or why there are
 * none. The whole photo always shows. */
export function PhotoStage({
  photos,
  rows,
  offline,
  onCamera,
  onPick,
  onCancel,
}: {
  photos: Photos;
  rows: readonly ToAddRow[];
  offline: boolean;
  /** Back to the camera, null where there is none and another photo is picked instead. */
  onCamera: (() => void) | null;
  onPick: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tCommon = useTranslations("common");
  const actionRef = useRef<HTMLButtonElement>(null);
  const { photos: all, shown, unread, lit } = photos;
  const state = shown?.state;

  // The button pressed last went with what it did.
  useEffect(() => {
    if (document.activeElement === document.body) actionRef.current?.focus();
  }, [state]);

  if (!shown) return null;
  const number = (photo: GroceryPhoto) =>
    t("photoNumber", { number: all.findIndex(({ id }) => id === photo.id) + 1 });
  const another = onCamera ? (
    <Button
      ref={actionRef}
      isDisabled={unread?.state === "reading"}
      size="sm"
      variant="tertiary"
      onPress={onCamera}
    >
      <CameraIcon aria-hidden className="size-4" />
      {t("takeAnother")}
    </Button>
  ) : (
    <PickPhotoButton
      ref={actionRef}
      offline={offline || unread?.state === "reading"}
      onPress={onPick}
    >
      {t("pickPhoto")}
    </PickPhotoButton>
  );
  const settled = shown.state === "read" || shown.state === "reading";

  return (
    // Stays in sight over its rows, but for a screen too low to hold both.
    <div className="z-10 -mx-5 -mt-2 shrink-0 bg-(--overlay) px-5 pt-2 [@media(min-height:640px)]:sticky [@media(min-height:640px)]:-top-2">
      <div
        className="flex h-84 flex-col overflow-hidden rounded-2xl bg-black"
        data-photo={shown.state}
        data-testid="grocery-photo"
      >
        <div className="relative flex min-h-0 flex-1 items-center justify-center">
          {shown.file ? (
            <div className="relative isolate">
              <MemoryPhoto
                key={shown.id}
                alt={number(shown)}
                className={`block h-auto w-auto max-w-full ${settled ? "max-h-70" : "max-h-84"}`}
                file={shown.file}
              />
              <Finds lit={lit} photo={shown} rows={rows} onLight={photos.light} />
            </div>
          ) : null}
          {shown.state === "reading" ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <span className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-sm font-medium text-white">
                <Spinner color="current" size="sm" />
                {t("readingPhoto")}
              </span>
            </div>
          ) : shown.state !== "read" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-black/70 px-6 text-center">
              <div className="text-white">
                <p className="font-semibold">{t(PHOTO_WORDS[shown.state])}</p>
                {shown.state === "refused" ? (
                  <p className="mt-1 text-sm">{t("photoRefusedHint")}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap justify-center gap-2.5">
                {shown.state === "failed" && shown.file ? (
                  <Button
                    isDisabled={offline}
                    size="sm"
                    variant="tertiary"
                    onPress={() => photos.tryAgain(shown)}
                  >
                    {tCommon("errorPage.retry")}
                  </Button>
                ) : null}
                {shown.state === "refused" && onCamera ? (
                  <Button ref={actionRef} size="sm" variant="tertiary" onPress={onCamera}>
                    {t("backToScanning")}
                  </Button>
                ) : (
                  another
                )}
              </div>
            </div>
          ) : null}
        </div>
        {settled || all.length > 1 ? (
          <div className="flex h-14 shrink-0 items-center gap-2 px-3">
            <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto p-1">
              {all.length > 1
                ? all.map((photo) => (
                    <PhotoThumb
                      key={photo.id}
                      label={number(photo)}
                      photo={photo}
                      shown={photo.id === shown.id}
                      onPress={() => photos.show(photo.id)}
                    />
                  ))
                : null}
            </div>
            {shown.state === "reading" ? (
              <Button ref={actionRef} size="sm" variant="tertiary" onPress={onCancel}>
                {tCommon("actions.cancel")}
              </Button>
            ) : settled ? (
              another
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A photo without finds as a "to add" list's last row, for a list seen away from the photo. */
export function UnreadPhotoRow({ photo, onOpen }: { photo: GroceryPhoto; onOpen: () => void }) {
  const t = useTranslations("groceries.pantry");

  if (photo.state === "read") return null;
  const reading = photo.state === "reading";

  return (
    <li className="flex min-h-14 items-center gap-3 py-2 ps-3 pe-2" data-testid="unread-photo">
      <span className="bg-surface flex size-9 shrink-0 items-center justify-center rounded-full">
        {reading ? (
          <Spinner size="sm" />
        ) : (
          <ExclamationCircleIcon aria-hidden className="text-warning-ink size-5" />
        )}
      </span>
      <span className="min-w-0 flex-1 font-medium">{t(PHOTO_WORDS[photo.state])}</span>
      <Button className="bg-surface shrink-0 px-3" size="sm" variant="tertiary" onPress={onOpen}>
        {t("showPhoto")}
      </Button>
    </li>
  );
}

/** Tells a screen reader what became of the photo on screen. */
export function PhotoResult({ photo }: { photo: GroceryPhoto | null }) {
  const t = useTranslations("groceries.pantry");

  return (
    <p aria-live="polite" className="sr-only" data-testid="photo-told">
      {!photo
        ? null
        : photo.state === "read"
          ? photo.finds.length > 0 && t("photoFound", { count: photo.finds.length })
          : t(PHOTO_WORDS[photo.state])}
    </p>
  );
}
