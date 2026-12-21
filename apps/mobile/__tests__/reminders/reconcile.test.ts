import type { SyncGrocery, SyncLink, SyncReminder } from "@/lib/reminders/reconcile";
import { reconcile } from "@/lib/reminders/reconcile";
import { describe, expect, it } from "vitest";

const g = (id: string, text: string, isDone = false): SyncGrocery => ({ id, text, isDone });
const r = (id: string, title: string, completed = false): SyncReminder => ({
  id,
  title,
  completed,
});
const link = (groceryId: string, reminderId: string, text: string, isDone = false): SyncLink => ({
  groceryId,
  reminderId,
  text,
  isDone,
});

describe("reconcile", () => {
  it("does nothing when both sides match the snapshot", () => {
    const plan = reconcile({
      groceries: [g("g1", "2 milk")],
      reminders: [r("r1", "2 milk")],
      links: [link("g1", "r1", "2 milk")],
    });

    expect(plan.reminderOps).toEqual([]);
    expect(plan.groceryOps).toEqual([]);
    expect(plan.links).toEqual([link("g1", "r1", "2 milk")]);
  });

  it("creates a reminder for a new grocery", () => {
    const plan = reconcile({ groceries: [g("g1", "eggs", true)], reminders: [], links: [] });

    expect(plan.reminderOps).toEqual([
      { type: "create", groceryId: "g1", title: "eggs", completed: true },
    ]);
  });

  it("creates a grocery for a new reminder", () => {
    const plan = reconcile({ groceries: [], reminders: [r("r1", " bread ")], links: [] });

    expect(plan.groceryOps).toEqual([
      { type: "create", reminderId: "r1", text: "bread", isDone: false },
    ]);
  });

  it("pairs untracked items with the same text instead of duplicating", () => {
    const plan = reconcile({
      groceries: [g("g1", "Milk")],
      reminders: [r("r1", "milk", true)],
      links: [],
    });

    expect(plan.groceryOps).toEqual([]);
    expect(plan.reminderOps).toEqual([{ type: "update", reminderId: "r1", completed: false }]);
    expect(plan.links).toEqual([link("g1", "r1", "Milk")]);
  });

  it("pushes a grocery check-off to the reminder", () => {
    const plan = reconcile({
      groceries: [g("g1", "milk", true)],
      reminders: [r("r1", "milk")],
      links: [link("g1", "r1", "milk")],
    });

    expect(plan.reminderOps).toEqual([{ type: "update", reminderId: "r1", completed: true }]);
    expect(plan.links[0].isDone).toBe(true);
  });

  it("pulls a reminder completion into the grocery list", () => {
    const plan = reconcile({
      groceries: [g("g1", "milk")],
      reminders: [r("r1", "milk", true)],
      links: [link("g1", "r1", "milk")],
    });

    expect(plan.groceryOps).toEqual([{ type: "toggle", groceryId: "g1", isDone: true }]);
  });

  it("pushes and pulls text edits", () => {
    const pushed = reconcile({
      groceries: [g("g1", "oat milk")],
      reminders: [r("r1", "milk")],
      links: [link("g1", "r1", "milk")],
    });
    expect(pushed.reminderOps).toEqual([{ type: "update", reminderId: "r1", title: "oat milk" }]);

    const pulled = reconcile({
      groceries: [g("g1", "milk")],
      reminders: [r("r1", "soy milk")],
      links: [link("g1", "r1", "milk")],
    });
    expect(pulled.groceryOps).toEqual([{ type: "update", groceryId: "g1", text: "soy milk" }]);
  });

  it("lets the grocery list win when both sides changed", () => {
    const plan = reconcile({
      groceries: [g("g1", "oat milk", true)],
      reminders: [r("r1", "soy milk", false)],
      links: [link("g1", "r1", "milk")],
    });

    expect(plan.groceryOps).toEqual([]);
    expect(plan.reminderOps).toEqual([
      { type: "update", reminderId: "r1", title: "oat milk" },
      { type: "update", reminderId: "r1", completed: true },
    ]);
  });

  it("propagates deletions in both directions", () => {
    const groceryDeleted = reconcile({
      groceries: [],
      reminders: [r("r1", "milk")],
      links: [link("g1", "r1", "milk")],
    });
    expect(groceryDeleted.reminderOps).toEqual([{ type: "delete", reminderId: "r1" }]);
    expect(groceryDeleted.groceryOps).toEqual([]);

    const reminderDeleted = reconcile({
      groceries: [g("g1", "milk")],
      reminders: [],
      links: [link("g1", "r1", "milk")],
    });
    expect(reminderDeleted.groceryOps).toEqual([{ type: "delete", groceryId: "g1" }]);
    expect(reminderDeleted.reminderOps).toEqual([]);
  });

  it("drops links that vanished on both sides", () => {
    const plan = reconcile({ groceries: [], reminders: [], links: [link("g1", "r1", "milk")] });

    expect(plan.links).toEqual([]);
    expect(plan.reminderOps).toEqual([]);
    expect(plan.groceryOps).toEqual([]);
  });

  it("ignores reminders with an empty title", () => {
    const plan = reconcile({ groceries: [], reminders: [r("r1", "   ")], links: [] });

    expect(plan.groceryOps).toEqual([]);
  });
});
