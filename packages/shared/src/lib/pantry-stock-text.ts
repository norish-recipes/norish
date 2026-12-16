import type { PantryExpiringDto, PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { foodDisplayName, ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { pantryExpiryState } from "@norish/shared/lib/pantry";

type DateWord = "expired" | "expiresToday" | "expiresTomorrow" | "expiresOn" | "noDate";

/** The messages an entry is written with, under `groceries.pantry`; `inLine` ones follow an amount. */
export type PantryStockMessage =
  DateWord | `inLine.${DateWord}` | "had" | "more" | "runOut" | "date" | "editEntry";

/** How an Expiry Date is coloured: gone off, within the week, or neither. */
export type ExpiryTone = "expired" | "soon" | "none";

export interface ExpiryText {
  text: string;
  tone: ExpiryTone;
}

type Entry = Pick<PantryIngredientDto, "amount" | "unit" | "expiryDate" | "runOut">;

/** A food on the "to add" list: a name, or the Ingredient it was picked as. */
type ToAddFood = Parameters<typeof foodDisplayName>[0];

/** What a kept food's entries say, in both apps: an Expiry Date in words on the reader's day, so a
 * state is never only a colour, and its amount in the reader's units. */
export function createPantryStockText({
  locale,
  today,
  say,
  formatAmountUnit,
}: {
  locale: string;
  today: string;
  say: (message: PantryStockMessage, values?: Record<string, string | number>) => string;
  formatAmountUnit: (amount: number | null, unit: string | null) => string;
}) {
  /** A date as `style` has it, with its year where that is not the reader's. */
  const writeDate = (date: string, style: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, {
      ...style,
      year: date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));
  /** A date as short as it is read at a glance: "22 Dec", "3 Mar 2027" outside the reader's year. */
  const shortDate = (date: string) => writeDate(date, { day: "numeric", month: "short" });
  const write = (expiryDate: string | null, as: (word: DateWord) => PantryStockMessage) => {
    if (expiryDate === null) return { text: say(as("noDate")), tone: "none" } satisfies ExpiryText;
    const state = pantryExpiryState(expiryDate, today);

    if (state === "today") return { text: say(as("expiresToday")), tone: "soon" as const };
    if (state === "tomorrow") return { text: say(as("expiresTomorrow")), tone: "soon" as const };
    const date = shortDate(expiryDate);

    return {
      text: say(as(state === "expired" ? "expired" : "expiresOn"), { date }),
      tone: state === "later" ? ("none" as const) : state,
    };
  };

  /** An Expiry Date standing on its own; null is one not given. */
  const expiry = (expiryDate: string | null): ExpiryText => write(expiryDate, (word) => word);
  const amount = (entry: Entry): string => formatAmountUnit(entry.amount, entry.unit);

  /** Parts a screen reader says one after another, as the locale lists things. */
  const spoken = (...parts: string[]) =>
    new Intl.ListFormat(locale, { type: "unit" }).format(parts.filter(Boolean));

  /** A date written out with its weekday, as under the calendar it was picked on. */
  const longDate = (date: string) =>
    writeDate(date, { weekday: "long", day: "numeric", month: "long" });

  return {
    expiry,
    spoken,
    shortDate,
    longDate,
    /** A row of the "to add" list: its name, amount ("2 × 1 l" for packs counted), its date chip's
     * words ("Date" where none is set), and `label`, what opening it to correct says. A scanned row
     * gives its packs: how many, one's size, and whether its amount follows them. */
    toAdd: (
      row: Omit<Entry, "runOut"> & {
        food: ToAddFood;
        scans?: number;
        size?: { amount: number; unit: string | null } | null;
        counted?: boolean;
      }
    ) => {
      const name = foodDisplayName(row.food, locale);
      const { scans = 0, size = null, counted = false } = row;
      const held =
        counted && size && scans > 1
          ? `${scans} × ${formatAmountUnit(size.amount, size.unit)}`
          : formatAmountUnit(row.amount, row.unit);
      const { expiryDate } = row;

      return {
        name,
        amount: held,
        chip: expiryDate ? shortDate(expiryDate) : say("date"),
        label: say("editEntry", {
          entry: spoken(name, held, expiryDate ? longDate(expiryDate) : ""),
        }),
      };
    },
    /** Why a recipe ranks up, in the words `say` puts its food and date in. */
    expiring: (
      entry: PantryExpiringDto,
      say: (parts: Record<"expiry" | "food", string>) => string
    ) => {
      const { text, tone } = expiry(entry.expiryDate);

      return { text: say({ expiry: text, food: ingredientDisplayName(entry, locale) }), tone };
    },
    /** An entry's amount, "" where none is known, and its date; `name` says both, which tells it
     * from the food's others. */
    entry: (entry: Entry) => {
      const held = amount(entry);
      const date = expiry(entry.expiryDate);

      return { amount: held, expiry: date, name: spoken(held, date.text) };
    },
    /** An entry on one line: the amount, then the date as it follows one ("6× · expires today"). */
    line: (entry: Entry) => {
      const before = amount(entry);

      return {
        before: before && `${before} · `,
        expiry: before
          ? write(entry.expiryDate, (word) => `inLine.${word}`)
          : expiry(entry.expiryDate),
      };
    },
    /** A food's card: what is known of its first entry and how many more, and that entry's date;
     * `label` says the food and all of it. */
    card: ({ entries }: PantryFood) => {
      const first = entries[0]!;
      const held = amount(first);
      const stock = first.runOut
        ? [held && say("had", { amount: held })]
        : [held, entries.length > 1 ? say("more", { count: entries.length - 1 }) : ""];
      const date = first.expiryDate ? expiry(first.expiryDate) : null;

      return {
        stock: stock.filter(Boolean).join(" · "),
        expiry: date,
        label: spoken(
          ingredientDisplayName(first, locale),
          ...stock,
          first.runOut ? say("runOut") : (date?.text ?? "")
        ),
      };
    },
  };
}
