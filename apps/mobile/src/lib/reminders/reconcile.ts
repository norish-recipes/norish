/**
 * Pure three-way reconciliation between the household grocery list and an
 * Apple Reminders list. No native or React imports so it is unit-testable.
 *
 * Each synced pair stores the last state both sides agreed on (`SyncLink`).
 * Comparing each side to that snapshot tells us which side changed:
 * - only one side changed -> propagate it to the other side
 * - both changed          -> the grocery list wins (it is the shared household truth)
 * - one side vanished     -> the deletion is propagated
 */

export type SyncGrocery = {
  id: string;
  text: string;
  isDone: boolean;
};

export type SyncReminder = {
  id: string;
  title: string;
  completed: boolean;
};

export type SyncLink = {
  groceryId: string;
  reminderId: string;
  text: string;
  isDone: boolean;
};

export type ReminderOp =
  | { type: "create"; groceryId: string; title: string; completed: boolean }
  | { type: "update"; reminderId: string; title?: string; completed?: boolean }
  | { type: "delete"; reminderId: string };

export type GroceryOp =
  | { type: "create"; reminderId: string; text: string; isDone: boolean }
  | { type: "update"; groceryId: string; text: string }
  | { type: "toggle"; groceryId: string; isDone: boolean }
  | { type: "delete"; groceryId: string };

export type ReconcilePlan = {
  reminderOps: ReminderOp[];
  groceryOps: GroceryOp[];
  /** Links that are still valid and need no follow-up (already in sync or updated by an op). */
  links: SyncLink[];
};

export function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function reconcile(input: {
  groceries: SyncGrocery[];
  reminders: SyncReminder[];
  links: SyncLink[];
}): ReconcilePlan {
  const groceryById = new Map(input.groceries.map((g) => [g.id, g]));
  const reminderById = new Map(input.reminders.map((r) => [r.id, r]));

  const reminderOps: ReminderOp[] = [];
  const groceryOps: GroceryOp[] = [];
  const links: SyncLink[] = [];

  const linkedGroceryIds = new Set<string>();
  const linkedReminderIds = new Set<string>();

  for (const link of input.links) {
    const grocery = groceryById.get(link.groceryId);
    const reminder = reminderById.get(link.reminderId);

    if (!grocery && !reminder) {
      // Gone on both sides: forget the link.
      continue;
    }

    if (!grocery && reminder) {
      reminderOps.push({ type: "delete", reminderId: reminder.id });
      continue;
    }

    if (grocery && !reminder) {
      groceryOps.push({ type: "delete", groceryId: grocery.id });
      continue;
    }

    if (!grocery || !reminder) continue;

    linkedGroceryIds.add(grocery.id);
    linkedReminderIds.add(reminder.id);

    const groceryTextChanged = normalizeText(grocery.text) !== normalizeText(link.text);
    const groceryDoneChanged = grocery.isDone !== link.isDone;
    const reminderTextChanged = normalizeText(reminder.title) !== normalizeText(link.text);
    const reminderDoneChanged = reminder.completed !== link.isDone;

    let text = link.text;
    let isDone = link.isDone;

    if (groceryTextChanged) {
      text = grocery.text;
      if (normalizeText(reminder.title) !== normalizeText(grocery.text)) {
        reminderOps.push({ type: "update", reminderId: reminder.id, title: grocery.text });
      }
    } else if (reminderTextChanged) {
      text = reminder.title.trim();
      if (text) {
        groceryOps.push({ type: "update", groceryId: grocery.id, text });
      } else {
        text = link.text;
      }
    }

    if (groceryDoneChanged) {
      isDone = grocery.isDone;
      if (reminder.completed !== grocery.isDone) {
        reminderOps.push({ type: "update", reminderId: reminder.id, completed: grocery.isDone });
      }
    } else if (reminderDoneChanged) {
      isDone = reminder.completed;
      groceryOps.push({ type: "toggle", groceryId: grocery.id, isDone });
    }

    links.push({ groceryId: grocery.id, reminderId: reminder.id, text, isDone });
  }

  const unlinkedGroceries = input.groceries.filter(
    (g) => !linkedGroceryIds.has(g.id) && !isDeleted(g.id)
  );
  const unlinkedReminders = input.reminders.filter(
    (r) => !linkedReminderIds.has(r.id) && !isDeleted(r.id)
  );

  function isDeleted(id: string): boolean {
    return (
      groceryOps.some((op) => op.type === "delete" && op.groceryId === id) ||
      reminderOps.some((op) => op.type === "delete" && op.reminderId === id)
    );
  }

  // First pairing: link an untracked reminder to an untracked grocery with the
  // same text instead of duplicating both.
  const availableReminders = [...unlinkedReminders];

  for (const grocery of unlinkedGroceries) {
    const key = normalizeText(grocery.text);
    const matchIndex = availableReminders.findIndex((r) => normalizeText(r.title) === key);

    if (matchIndex >= 0) {
      const [match] = availableReminders.splice(matchIndex, 1);

      if (match.completed !== grocery.isDone) {
        reminderOps.push({ type: "update", reminderId: match.id, completed: grocery.isDone });
      }
      links.push({
        groceryId: grocery.id,
        reminderId: match.id,
        text: grocery.text,
        isDone: grocery.isDone,
      });
    } else {
      reminderOps.push({
        type: "create",
        groceryId: grocery.id,
        title: grocery.text,
        completed: grocery.isDone,
      });
    }
  }

  // Imported groceries are linked by the next pass, which pairs them with the
  // reminder by text (see "first pairing" above).
  for (const reminder of availableReminders) {
    const text = reminder.title.trim();

    if (!text) continue;

    groceryOps.push({ type: "create", reminderId: reminder.id, text, isDone: reminder.completed });
  }

  return { reminderOps, groceryOps, links };
}
