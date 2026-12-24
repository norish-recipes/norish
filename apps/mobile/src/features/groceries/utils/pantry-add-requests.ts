import { create } from "zustand";

import type {
  PantryAddStart,
  PantryAddStep,
  ToAddFood,
  ToAddRow,
  useGroceryPhotos,
  usePantryAddScreen,
} from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";

import type { PhonePhoto } from "./grocery-photo";

export type Photos = ReturnType<typeof useGroceryPhotos<PhonePhoto>>;
type Adding = ReturnType<typeof usePantryAddScreen>;

/** A step the entry sheet shows; `finish` is its Done, with the food Change chose, false where the
 * list refused it. A scan's step is named by its row's key and read from the open Add sheet. */
type PantryEntryRequest =
  | {
      step: PantryAddStep;
      detail?: string;
      finish: (stock: PantryStock, chosen?: ToAddFood) => boolean;
    }
  | { scan: string };

/** What the scanner and the entry step do through the open Add sheet, as of its last render. */
export interface PantryAddActions {
  scanned: Adding["scanned"];
  scanStep: Adding["scanStep"];
  finish: Adding["finish"];
  iconOf: Adding["iconOf"];
  askedIcons: Adding["askedIcons"];
  remove: (key: string) => void;
  /** Forgets the held scan. */
  drop: () => void;
  /** Adds what is ready, then `close`s now, or once a reading that is out brought nothing. */
  save: (close: () => void) => void;
  /** A row's step, over whichever screen is in front; false where it did not open. */
  openRow: (row: ToAddRow) => boolean;
}

/** A request a route can't carry, and when it was made. */
type Pending<T> = { value: T; at: number } | null;

interface PantryAddSheet {
  /** Null once the Add sheet has gone. */
  actions: PantryAddActions | null;
  rows: readonly ToAddRow[];
  held: ToAddRow | null;
  packs: number;
  canAdd: boolean;
  /** The photos read into the list. */
  photos: Photos | null;
  start: Pending<PantryAddStart>;
  entry: Pending<PantryEntryRequest>;
}

export const SHEET_GONE = {
  actions: null,
  rows: [],
  held: null,
  packs: 0,
  canAdd: false,
  photos: null,
  entry: null,
} satisfies Partial<PantryAddSheet>;

/** The open Add sheet as its scanner and entry step read it, and the requests to their routes. */
export const usePantryAddSheet = create<PantryAddSheet>()(() => ({ ...SHEET_GONE, start: null }));

// A route takes its request as it mounts, within a frame or two: a second tap meanwhile pushes
// nothing, and a request still waiting a second later is one whose route never came.
const WAITS_MS = 1000;

function slot<T>(read: () => Pending<T>, write: (pending: Pending<T>) => void) {
  return {
    request: (value: T): boolean => {
      const pending = read();

      if (pending && Date.now() - pending.at < WAITS_MS) return false;
      write({ value, at: Date.now() });

      return true;
    },
    take: (): T | null => {
      const pending = read();

      write(null);

      return pending?.value ?? null;
    },
    drop: () => write(null),
  };
}

const { getState, setState } = usePantryAddSheet;

export const pantryAddStart = slot(
  () => getState().start,
  (start) => setState({ start })
);
export const pantryEntry = slot(
  () => getState().entry,
  (entry) => setState({ entry })
);
