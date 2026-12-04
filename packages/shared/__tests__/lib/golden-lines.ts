import type { IngredientLine } from "@norish/shared/lib/ingredient-line";

/** A line of text and the stored line the shipped units map parses it to. Add a key per column. */
export interface GoldenLine {
  lang: string;
  text: string;
  line: IngredientLine;
  /** The grocery parse, where it differs: a grocery's name is never a heading. */
  grocery?: IngredientLine;
}

const line = (
  amount: number | null,
  unit: string | null,
  name: string,
  amountMax: number | null = null
): IngredientLine => ({ amount, amountMax, unit, name });

export const GOLDEN_LINES: GoldenLine[] = [
  // Units
  { lang: "en", text: "2 cups flour", line: line(2, "cup", "flour") },
  { lang: "en", text: "1 tbsp olive oil", line: line(1, "tablespoon", "olive oil") },
  { lang: "en", text: "1 T butter", line: line(1, "tablespoon", "butter") },
  { lang: "en", text: "1 t salt", line: line(1, "teaspoon", "salt") },
  { lang: "en", text: "1/2 tsp salt", line: line(0.5, "teaspoon", "salt") },
  { lang: "en", text: "3 eggs", line: line(3, null, "eggs") },
  { lang: "en", text: "salt to taste", line: line(null, null, "salt to taste") },
  { lang: "en", text: "2 fl. oz. bourbon", line: line(2, "fluid_ounce", "bourbon") },
  { lang: "en", text: "2 fl oz bourbon", line: line(2, "fluid_ounce", "bourbon") },
  { lang: "en", text: "1 cup 2% milk", line: line(1, "cup", "2% milk") },
  // Spellings only the parser knows keep the parser's id where the map has it.
  { lang: "en", text: "2 lbs potatoes", line: line(2, "pound", "potatoes") },
  { lang: "en", text: "1 c flour", line: line(1, "cup", "flour") },
  { lang: "en", text: "1 c. flour", line: line(1, "cup", "flour") },
  { lang: "en", text: "1 C flour", line: line(1, "cup", "flour") },
  { lang: "en", text: "1 tablespoonful oil", line: line(1, "tablespoon", "oil") },
  { lang: "en", text: "1 teaspoonful salt", line: line(1, "teaspoon", "salt") },
  { lang: "de", text: "2 EL Austernsauce", line: line(2, "tablespoon", "Austernsauce") },
  { lang: "de", text: "1,5 l Milch", line: line(1.5, "liter", "Milch") },
  { lang: "de", text: "2 Fl. Wein", line: line(2, "bottle", "Wein") },
  { lang: "de", text: "1 kleine Zwiebel", line: line(1, null, "kleine Zwiebel") },
  { lang: "de", text: "n. B. Salz", line: line(null, "to_taste", "Salz") },
  {
    lang: "de",
    text: "500 g Weizenmehl Type 405",
    line: line(500, "gram", "Weizenmehl Type 405"),
  },
  // Chefkoch's "medium-sized" reads as the unit "m." the map doesn't know, kept as written.
  {
    lang: "de",
    text: "2 m.-große Knoblauchzehe(n)",
    line: line(2, "m.", "-große Knoblauchzehe(n)"),
  },
  { lang: "nl", text: "1 el olijfolie", line: line(1, "tablespoon", "olijfolie") },
  { lang: "nl", text: "200 gram bloem", line: line(200, "gram", "bloem") },
  { lang: "it", text: "patate 400 g lesse", line: line(400, "gram", "patate lesse") },
  { lang: "it", text: "farina 00", line: line(null, null, "farina 00") },
  {
    lang: "fr",
    text: "2 cuillères à soupe d'huile d'olive",
    line: line(2, "tablespoon", "d'huile d'olive"),
  },
  { lang: "ko", text: "2 큰술 간장", line: line(2, "tablespoon", "간장") },
  // Ranges keep their upper amount, written with a dash or each language's range word.
  { lang: "en", text: "1-2 tbsp olive oil", line: line(1, "tablespoon", "olive oil", 2) },
  { lang: "en", text: "1 to 2 tbsp olive oil", line: line(1, "tablespoon", "olive oil", 2) },
  { lang: "en", text: "1 1/2 to 2 cups flour", line: line(1.5, "cup", "flour", 2) },
  { lang: "en", text: "1 or 2 eggs", line: line(1, null, "eggs", 2) },
  { lang: "de", text: "1-2 EL Olivenöl", line: line(1, "tablespoon", "Olivenöl", 2) },
  { lang: "de", text: "1–2 EL Olivenöl", line: line(1, "tablespoon", "Olivenöl", 2) },
  { lang: "de", text: "1 — 2 EL Olivenöl", line: line(1, "tablespoon", "Olivenöl", 2) },
  { lang: "de", text: "1 bis 2 EL Olivenöl", line: line(1, "tablespoon", "Olivenöl", 2) },
  { lang: "de", text: "400-500 g Mehl", line: line(400, "gram", "Mehl", 500) },
  { lang: "de", text: "1,5-2 l Milch", line: line(1.5, "liter", "Milch", 2) },
  { lang: "nl", text: "1 tot 2 el olijfolie", line: line(1, "tablespoon", "olijfolie", 2) },
  { lang: "es", text: "2 a 3 dientes de ajo", line: line(2, "clove", "de ajo", 3) },
  {
    lang: "fr",
    text: "2 à 3 cuillères à soupe d'huile",
    line: line(2, "tablespoon", "d'huile", 3),
  },
  { lang: "ko", text: "1~2 큰술 간장", line: line(1, "tablespoon", "간장", 2) },
  { lang: "it", text: "10/15 pomodorini", line: line(10, null, "pomodorini", 15) },
  // Range words between anything but two leading numbers stay words.
  { lang: "de", text: "Mehl bis zur Hälfte", line: line(null, null, "Mehl bis zur Hälfte") },
  { lang: "de", text: "2 EL bis zum Rand", line: line(2, "tablespoon", "bis zum Rand") },
  { lang: "de", text: "1 bisschen Salz", line: line(1, null, "bisschen Salz") },
  { lang: "en", text: "1 tomato to 2", line: line(1, null, "tomato to 2") },
  { lang: "nl", text: "1 tomaat tot 2", line: line(1, null, "tomaat tot 2") },
  // An upper amount below the lower one is no range.
  { lang: "en", text: "2-1 cups milk", line: line(2, "cup", "milk") },
  // Headings
  {
    lang: "en",
    text: "For the sauce:",
    line: line(null, null, "# For the sauce"),
    grocery: line(null, null, "For the sauce:"),
  },
  {
    lang: "en",
    text: "## SAUCE",
    line: line(null, null, "# SAUCE"),
    grocery: line(null, null, "## SAUCE"),
  },
  {
    lang: "en",
    text: "Eggs:",
    line: line(null, null, "# Eggs"),
    grocery: line(null, null, "Eggs:"),
  },
  {
    lang: "en",
    text: "For the kids",
    line: line(null, null, "# For the kids"),
    grocery: line(null, null, "For the kids"),
  },
  { lang: "en", text: "# Eggs", line: line(null, null, "# Eggs") },
  // A "#" name keeps its amount and unit, as the heading rule always gave it.
  {
    lang: "en",
    text: "100 g #foo",
    line: line(100, "gram", "# foo"),
    grocery: line(100, "gram", "#foo"),
  },
  {
    lang: "nl",
    text: "Voor de saus:",
    line: line(null, null, "# Voor de saus"),
    grocery: line(null, null, "Voor de saus:"),
  },
  {
    lang: "it",
    text: "INGREDIENTI per 12 persone:",
    line: line(null, null, "# INGREDIENTI per 12 persone"),
    grocery: line(null, null, "INGREDIENTI per 12 persone:"),
  },
  { lang: "en", text: "For serving: ice cream", line: line(null, "to_serve", ": ice cream") },
  // Numbered headings read the number as an amount, as they do today.
  { lang: "de", text: "1. Für den Teig:", line: line(1, null, ". Für den Teig:") },
  { lang: "de", text: "1) Für die Füllung:", line: line(1, null, ") Für die Füllung:") },
  { lang: "en", text: "2. Sauce", line: line(2, null, ". Sauce") },
  // List markers
  { lang: "en", text: "- 2 cups flour", line: line(2, "cup", "flour") },
  { lang: "en", text: "• 1 tbsp oil", line: line(1, "tablespoon", "oil") },
];
