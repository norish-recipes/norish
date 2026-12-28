import type { QueryKey } from "@tanstack/react-query";

import type {
  CaldavSyncStatusSummaryDto,
  CaldavSyncStatusViewDto,
  ConnectionTestResult,
  PlannedItemFromQuery,
  Slot,
  UserCaldavConfigWithoutPasswordDto,
} from "@norish/shared/contracts";
import type { CalendarRealtime } from "@norish/shared/contracts/realtime/calendar";
import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import type { PlannedItemEdit, PlannedItemWithRecipePayload } from "@norish/shared/contracts/zod";
import type { CalendarRange } from "@norish/shared/lib/helpers";
import type { SharedPlan } from "@norish/shared/lib/shared-plan";

import type { CalendarEntry } from "./plan-entries";

export type CalendarData = Record<string, CalendarEntry[]>;

/** A cached `calendar.listItems` range that holds data, with its key and plan. */
export type CachedCalendarRange = {
  key: QueryKey;
  range: CalendarRange;
  /** Undefined: the Reader's own plan alone. */
  plan: SharedPlan | undefined;
  items: PlannedItemFromQuery[];
};

export type CalendarCacheHelpers = {
  cachedRanges: () => CachedCalendarRange[];
  /** The cached ranges of a plan that holds the Reader's own entries. */
  ownRanges: () => CachedCalendarRange[];
  /** Place an item, by its date, in every cached range — a no-op where it already is. */
  upsertItemAcrossRanges: (item: PlannedItemWithRecipePayload) => void;
  /** Drop an item from every cached range. */
  removeItemAcrossRanges: (itemId: string) => void;
  /** Land a housemate's move in every cached range. */
  applyMoveEchoAcrossRanges: (payload: PayloadOf<CalendarRealtime, "itemMoved">) => void;
  /** Write one range, keeping it invalidated when it was. */
  writeRange: (key: QueryKey, items: PlannedItemFromQuery[]) => void;
  /** Reread every range once no write is pending. */
  rereadAllRanges: () => void;
  /** Reread the ranges of every plan that shows `householdId`'s shared entries. */
  rereadSharedRanges: (householdId: string) => void;
};

export type CalendarQueryResult = {
  calendarData: CalendarData;
  isLoading: boolean;
  /** The range holds a read, cached or seeded from another range; until then empty is unknown. */
  isRead: boolean;
};

/** A meal as its planner holds it, to change it on a day no cached range covers. */
export type JustPlanned = Pick<
  PlannedItemFromQuery,
  "id" | "householdId" | "date" | "servings" | "version"
>;

export type CalendarMutationsResult = {
  /** No servings: the server stores the recipe's. The new item; nothing when the household may not be planned for. */
  planRecipe: (
    date: string,
    slot: Slot,
    recipeId: string,
    servings?: number
  ) => JustPlanned | undefined;
  planNote: (date: string, slot: Slot, title: string) => void;
  deleteItem: (itemId: string) => void;
  /** No index: last in the target slot. */
  moveItem: (itemId: string, targetDate: string, targetSlot: Slot, targetIndex?: number) => void;
  /** An edit's text, day and slot as one write; a new day or slot puts it last there. */
  saveItem: (itemId: string, changes: PlannedItemEdit) => void;
  /** Resolves to the meal the next change starts from: as saved, or `planned` itself when it was
   * refused, which the reader is told. */
  savePlannedServings: (planned: JustPlanned, servings: number) => Promise<JustPlanned>;
};

type CaldavSyncStatusPage = {
  statuses: CaldavSyncStatusViewDto[];
  total: number;
  page: number;
  pageSize: number;
};

export type CaldavConfigQueryResult = {
  config: UserCaldavConfigWithoutPasswordDto | null;
  error: unknown;
  isLoading: boolean;
};

export type CaldavSyncStatusQueryResult = {
  statuses: CaldavSyncStatusViewDto[];
  total: number;
  page: number;
  pageSize: number;
  error: unknown;
  isLoading: boolean;
  /** The rows are the last page of the same filter, shown while this one loads. */
  isPlaceholderData: boolean;
};

export type CaldavSummaryQueryResult = {
  summary: CaldavSyncStatusSummaryDto;
  error: unknown;
  isLoading: boolean;
};

export type CaldavCacheHelpers = {
  cachedConfigVersion: () => number | undefined;
  /** What a config saved or deleted, here or on another device, changes in every read. */
  applySavedConfig: (config: UserCaldavConfigWithoutPasswordDto | null) => void;
  setStatuses: (
    updater: (prev: CaldavSyncStatusPage | undefined) => CaldavSyncStatusPage | undefined
  ) => void;
  invalidateConfig: () => void;
  invalidateSyncStatus: () => void;
  invalidateSummary: () => void;
};

export type SaveCaldavConfigInput = {
  version?: number;
  serverUrl: string;
  calendarUrl?: string | null;
  username: string;
  password: string;
  trustedCertificate?: string | null;
  enabled: boolean;
  breakfastTime: string;
  lunchTime: string;
  dinnerTime: string;
  snackTime: string;
};

type TestConnectionInput = {
  serverUrl: string;
  username: string;
  password: string;
  trustedCertificate?: string | null;
};

/** Each write's failure is shown to the reader through the platform; the caller only learns the outcome. */
export type CaldavMutationsResult = {
  /** Resolves whether the config was saved. */
  saveConfig: (input: SaveCaldavConfigInput) => Promise<boolean>;
  /** A request that fails answers as a failed test. */
  /** Null when the test was refused and a toast said so. */
  testConnection: (input: TestConnectionInput) => Promise<ConnectionTestResult | null>;
  /** Resolves whether the config was deleted. */
  deleteConfig: (deleteEvents?: boolean) => Promise<boolean>;
  triggerSync: () => void;
  isSavingConfig: boolean;
  isTestingConnection: boolean;
  isTriggeringSync: boolean;
};
