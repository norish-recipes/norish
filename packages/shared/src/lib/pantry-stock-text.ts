import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { pantryExpiryState } from "@norish/shared/lib/pantry";

type DateWord = "expired" | "expiresToday" | "expiresTomorrow" | "expiresOn" | "noDate";

/** The messages an entry is written with, under `groceries.pantry`; `inLine` ones follow an amount. */
export type PantryStockMessage = DateWord | `inLine.${DateWord}` | "had" | "more";

/** How an Expiry Date is coloured: gone off, within the week, or neither. */
export type ExpiryTone = "expired" | "soon" | "none";

export interface ExpiryText {
  text: string;
  tone: ExpiryTone;
}

type Entry = Pick<PantryIngredientDto, "amount" | "unit" | "expiryDate" | "runOut">;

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
  const write = (expiryDate: string | null, as: (word: DateWord) => PantryStockMessage) => {
    if (expiryDate === null) return { text: say(as("noDate")), tone: "none" } satisfies ExpiryText;
    const state = pantryExpiryState(expiryDate, today);

    if (state === "today") return { text: say(as("expiresToday")), tone: "soon" as const };
    if (state === "tomorrow") return { text: say(as("expiresTomorrow")), tone: "soon" as const };
    const date = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: expiryDate.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
      timeZone: "UTC",
    }).format(new Date(`${expiryDate}T00:00:00Z`));

    return {
      text: say(as(state === "expired" ? "expired" : "expiresOn"), { date }),
      tone: state === "later" ? ("none" as const) : state,
    };
  };

  /** An Expiry Date standing on its own; null is one not given. */
  const expiry = (expiryDate: string | null): ExpiryText => write(expiryDate, (word) => word);
  const amount = (entry: Entry): string => formatAmountUnit(entry.amount, entry.unit);

  return {
    expiry,
    /** An entry's amount, "" where none is known, and its date. */
    entry: (entry: Entry) => ({ amount: amount(entry), expiry: expiry(entry.expiryDate) }),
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
    /** A food's card: what is known of its first entry and how many more, and that entry's date. */
    card: ({ entries: [first, ...others] }: PantryFood) => {
      const held = amount(first!);

      return {
        stock: first!.runOut
          ? held && say("had", { amount: held })
          : [held, others.length > 0 && say("more", { count: others.length })]
              .filter(Boolean)
              .join(" · "),
        expiry: first!.expiryDate ? expiry(first!.expiryDate) : null,
      };
    },
  };
}
