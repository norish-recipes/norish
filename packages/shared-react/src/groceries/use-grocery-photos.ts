import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { PantryPhotoBox, PantryPhotoItemDto } from "@norish/shared/contracts";
import { MODEL_MAY_NOT_READ_IMAGES_REFUSAL } from "@norish/shared/contracts/zod";
import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";
import { createClientId } from "@norish/shared/lib/operation-helpers";
import { errorCodeOf, refusalOf } from "@norish/shared/lib/trpc-errors";
import { uploadForm } from "@norish/shared/lib/upload-form";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { usePantryToAdd } from "./use-pantry-to-add";
import { currentHousehold } from "../offline/household";
import { draftHere, markHousehold } from "../offline/optimistic-updates";
import { useTRPCClient } from "../trpc";

const log = createClientLogger("grocery-photo");

/** A thing a photo showed: the key of its row on the list, and its box where it has one. */
interface PhotoFind {
  row: string;
  box: PantryPhotoBox | null;
}

/** A photo taken or picked; `refused` where the server's AI model may not read images. */
export interface GroceryPhoto<File extends Blob = Blob> {
  id: string;
  /** The photo as sent, which its boxes fit; null until it is ready, or where it can't be opened. */
  file: File | null;
  state: "reading" | "read" | "empty" | "failed" | "refused";
  finds: PhotoFind[];
}

/** A photo's finds that can be shown on it: those with a box. */
export const boxedFinds = ({ finds }: Pick<GroceryPhoto, "finds">) =>
  finds.flatMap(({ row, box }) => (box ? [{ row, box }] : []));

/** What the photo on screen offers: one not read can always be let go of, and another needs a
 * connection and none being read. */
export const photoActions = (
  shown: Pick<GroceryPhoto, "state">,
  unread: Pick<GroceryPhoto, "state"> | null,
  offline: boolean
) => ({ cancel: shown.state !== "read", another: !offline && unread?.state !== "reading" });

/** What a photo says of itself until its finds are on the list: a key of its words. */
const PHOTO_WORDS = {
  reading: "readingPhoto",
  empty: "photoEmpty",
  failed: "photoFailed",
  refused: "photoRefused",
} as const;
type PhotoWords = "photoFound" | (typeof PHOTO_WORDS)[keyof typeof PHOTO_WORDS];

/** What a photo says of itself: how many things it showed, or why there are none. */
export const photoTold = (
  words: (key: PhotoWords, values?: { count: number }) => string,
  { state, finds }: Pick<GroceryPhoto, "state" | "finds">
) => (state === "read" ? words("photoFound", { count: finds.length }) : words(PHOTO_WORDS[state]));

/** The find a row came from, where a photo has its box: whether it is lit, and what lights it. */
export function findOfRow<Photo extends Pick<GroceryPhoto, "finds">>(
  {
    photos,
    lit,
    light,
  }: { photos: readonly Photo[]; lit: string | null; light: (row: string) => void },
  key: string
) {
  const photo = photos.find((one) => boxedFinds(one).some(({ row }) => row === key));

  return photo && { photo, lit: lit === key, onLight: () => light(key) };
}

/** The share of the photo a lit find's name needs above its box, else it goes inside. */
const NAME_ROOM = 0.12;

/** Where a lit find's name goes: above its box or in it, from the side of the photo with room. */
export const findNamePlace = ({ left, right, top }: PantryPhotoBox) => ({
  above: top > NAME_ROOM,
  side: (left + right) / 2 > 0.5 ? ("right" as const) : ("left" as const),
});

interface Photos<File extends Blob> extends HouseholdMark {
  photos: ReadonlyArray<GroceryPhoto<File>>;
  /** The photo on screen, null for the camera. */
  shownId: string | null;
  /** The row lit with its box. */
  lit: string | null;
}

/** Photos of groceries read into a "to add" list, in memory only. Each find is a row of its own, so
 * a later photo adds rows and changes none; a row that leaves the list takes its find with it. */
export function useGroceryPhotos<File extends Blob>(
  list: Pick<ReturnType<typeof usePantryToAdd>, "add" | "rows">,
  locale: string
) {
  const client = useTRPCClient();
  const queryClient = useQueryClient();
  /** The photo being read, `gone` once nothing of it may land. */
  const askedRef = useRef<{ abort: () => void; gone: () => boolean }>(null);
  const reading = () => askedRef.current?.gone() === false;
  const empty = (): Photos<File> => ({
    ...markHousehold(queryClient),
    photos: [],
    shownId: null,
    lit: null,
  });
  const [kept, setKept] = useState(empty);
  const here = <T extends HouseholdMark>(draft: T) =>
    draftHere(currentHousehold(queryClient), draft);
  const now = here(kept) ?? empty();

  if (now !== kept) setKept(now);
  const change = (next: (now: Photos<File>) => Partial<Photos<File>>) =>
    setKept((last) => {
      const from = here(last) ?? empty();

      return { ...from, ...next(from) };
    });
  const photos = now.photos.map((photo) => ({
    ...photo,
    finds: photo.finds.filter(({ row }) => list.rows.some(({ key }) => key === row)),
  }));

  /** Stops the photo being read: its answer changes nothing. */
  const stop = () => askedRef.current?.abort();
  const stopped = useEffectEvent(stop);

  useEffect(() => () => stopped(), []);
  // The photo being read follows the household's first read, so that a switch after it is seen.
  useEffect(() => void reading());

  /** Puts what was found on the list, each on a row of its own. */
  const landed = (found: PantryPhotoItemDto[]): Pick<GroceryPhoto, "state" | "finds"> => {
    const finds = found.flatMap(({ name, amount, unit, box }) => {
      const row = list.add(name, { amount, unit });

      return row === null ? [] : [{ row, box }];
    });

    return { state: finds.length > 0 ? "read" : "empty", finds };
  };

  const ask = async (id: string, opening: Promise<File>) => {
    const asked = new AbortController();
    let mark: HouseholdMark | null = markHousehold(queryClient);
    const gone = () => {
      mark = mark && here(mark);

      return asked.signal.aborted || mark === null;
    };
    const update = (photo: Partial<GroceryPhoto<File>>) =>
      change(({ photos }) => ({
        photos: photos.map((one) => (one.id === id ? { ...one, ...photo } : one)),
      }));

    askedRef.current = { abort: () => asked.abort(), gone };
    try {
      const file = await opening;

      if (gone()) return;
      update({ file });
      const found = await client.pantry.readPhoto.mutate(uploadForm({ photo: file, locale }), {
        signal: asked.signal,
      });

      if (gone()) return;
      update(landed(found));
    } catch (error) {
      if (gone()) return;
      // Never the message, which can hold a provider's text.
      log.warn(
        { kind: errorKind(error), code: errorCodeOf(error) },
        "A grocery photo was not read"
      );
      update({
        state: refusalOf(error, { [MODEL_MAY_NOT_READ_IMAGES_REFUSAL]: true })
          ? "refused"
          : "failed",
      });
    }
    askedRef.current = null;
  };

  return {
    photos,
    shown: photos.find(({ id }) => id === now.shownId) ?? null,
    /** The photo still being read, or that brought nothing. */
    unread: photos.find(({ state }) => state !== "read") ?? null,
    /** Whether a photo is being read, failed or was refused: a Save then closes nothing. */
    pending: photos.some(({ state }) => state !== "read" && state !== "empty"),
    /** The row lit with its box, while its photo shows. */
    lit: now.lit,
    /** Shows a photo and has it read, in place of one that was not. False while one is out,
     * which changes nothing. */
    read: (opening: Promise<File>) => {
      // Nobody waits for it, so its failure is nobody's.
      if (reading()) {
        opening.catch(() => {});

        return false;
      }
      const photo = { id: createClientId(), file: null, state: "reading" as const, finds: [] };

      stop();
      change(({ photos }) => ({
        photos: [...photos.filter(({ state }) => state === "read"), photo],
        shownId: photo.id,
        lit: null,
      }));
      void ask(photo.id, opening);

      return true;
    },
    tryAgain: ({ id, file }: GroceryPhoto<File>) => {
      if (!file || reading()) return;
      change(({ photos }) => ({
        photos: photos.map((one) => (one.id === id ? { ...one, state: "reading" } : one)),
      }));
      void ask(id, Promise.resolve(file));
    },
    /** Back to the camera: a photo not read is let go of. */
    toCamera: () => {
      stop();
      change(({ photos }) => ({
        photos: photos.filter(({ state }) => state === "read"),
        shownId: null,
        lit: null,
      }));
    },
    show: (id: string) => change(() => ({ shownId: id, lit: null })),
    /** Lights a row and its box, on the photo it was found in; a row without a box does nothing. */
    light: (row: string) => {
      const photo = photos.find((one) => boxedFinds(one).some((find) => find.row === row));

      if (photo) change(() => ({ shownId: photo.id, lit: row }));
    },
    stop,
  };
}
