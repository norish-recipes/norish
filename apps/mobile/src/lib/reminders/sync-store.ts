import { useSyncExternalStore } from "react";
import { storage } from "@/lib/storage/mmkv";

import type { SyncLink } from "./reconcile";

const REMINDERS_SYNC_KEY = "preferences.remindersSync";

export type RemindersSyncState = {
  enabled: boolean;
  calendarId: string | null;
  calendarTitle: string | null;
  links: SyncLink[];
};

const EMPTY: RemindersSyncState = {
  enabled: false,
  calendarId: null,
  calendarTitle: null,
  links: [],
};

function load(): RemindersSyncState {
  try {
    const content = storage.getString(REMINDERS_SYNC_KEY);

    if (!content) return EMPTY;

    const parsed = JSON.parse(content) as Partial<RemindersSyncState>;
    const calendarId = typeof parsed.calendarId === "string" ? parsed.calendarId : null;

    return {
      enabled: parsed.enabled === true && calendarId !== null,
      calendarId,
      calendarTitle: typeof parsed.calendarTitle === "string" ? parsed.calendarTitle : null,
      links: Array.isArray(parsed.links) ? parsed.links : [],
    };
  } catch {
    return EMPTY;
  }
}

let state = load();
const listeners = new Set<() => void>();

function commit(next: RemindersSyncState) {
  state = next;
  storage.set(REMINDERS_SYNC_KEY, JSON.stringify(next));
  listeners.forEach((listener) => listener());
}

export function getRemindersSyncState(): RemindersSyncState {
  return state;
}

export function enableRemindersSync(calendar: { id: string; title: string }) {
  // Links belong to one Reminders list; switching lists starts a fresh pairing.
  const links = state.calendarId === calendar.id ? state.links : [];

  commit({ enabled: true, calendarId: calendar.id, calendarTitle: calendar.title, links });
}

export function disableRemindersSync() {
  commit(EMPTY);
}

export function setRemindersSyncLinks(links: SyncLink[]) {
  commit({ ...state, links });
}

export function useRemindersSyncState(): RemindersSyncState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    getRemindersSyncState,
    getRemindersSyncState
  );
}
