import type { GroceryDto } from "@norish/shared/contracts";

/**
 * "2 kg flour" for a counted or measured grocery; a bare item ("milk") stays bare.
 * `unitWord` turns a stored unit id into the word the reader sees ("kg"), so the
 * Reminders line reads naturally and parses back to the same unit.
 */
export function groceryToReminderText(
  item: Pick<GroceryDto, "name" | "amount" | "unit">,
  unitWord: (unit: string, amount: number | null) => string = (unit) => unit
): string {
  const name = item.name ?? "";
  const hasQuantity = !(item.unit == null && (item.amount == null || item.amount === 1));

  if (!hasQuantity) return name;

  const amount = item.amount == null ? null : String(Number(item.amount.toFixed(3)));
  const unit = item.unit == null ? null : unitWord(item.unit, item.amount);

  return [amount, unit, name].filter(Boolean).join(" ");
}
