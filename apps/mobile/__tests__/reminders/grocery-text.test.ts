import { groceryToReminderText } from "@/lib/reminders/grocery-text";
import { describe, expect, it } from "vitest";

describe("groceryToReminderText", () => {
  it("keeps a bare item bare", () => {
    expect(groceryToReminderText({ name: "milk", amount: null, unit: null })).toBe("milk");
    expect(groceryToReminderText({ name: "milk", amount: 1, unit: null })).toBe("milk");
  });

  it("writes the unit as the reader's word", () => {
    const words: Record<string, string> = { kilogram: "kg" };

    expect(
      groceryToReminderText(
        { name: "flour", amount: 2, unit: "kilogram" },
        (unit) => words[unit] ?? unit
      )
    ).toBe("2 kg flour");
  });

  it("leads with the amount and unit", () => {
    expect(groceryToReminderText({ name: "flour", amount: 2, unit: "kg" })).toBe("2 kg flour");
    expect(groceryToReminderText({ name: "eggs", amount: 12, unit: null })).toBe("12 eggs");
    expect(groceryToReminderText({ name: "oil", amount: 0.5, unit: "l" })).toBe("0.5 l oil");
  });
});
