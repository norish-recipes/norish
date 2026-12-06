import type { IngredientLine } from "@norish/shared/lib/ingredient-line";

/** A line of text and the stored line the shipped units map parses it to. Add a key per column. */
export interface GoldenLine {
  lang: string;
  text: string;
  line: IngredientLine;
  /** The grocery parse, where it differs: a grocery's name is never a heading. A grocery has one
   * amount, a range's upper one, and no `amountMax`. */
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
  // Shop and nutrition spellings of the map's units (ltr, mg, decilitres); "lt" stays a word (light, laut).
  { lang: "de", text: "150 ltr Milch", line: line(150, "liter", "Milch") },
  { lang: "de", text: "2 lt Wasser", line: line(2, null, "lt Wasser") },
  { lang: "en", text: "1 lt brown sugar", line: line(1, null, "lt brown sugar") },
  { lang: "de", text: "1 Ltr. Milch", line: line(1, "liter", "Milch") },
  { lang: "de", text: "500 mg Salz", line: line(500, "milligram", "Salz") },
  { lang: "en", text: "2 decilitres milk", line: line(2, "deciliter", "milk") },
  { lang: "en", text: "1 ltr of milk", line: line(1, "liter", "milk") },
  { lang: "de", text: "2 Fl. Wein", line: line(2, "bottle", "Wein") },
  { lang: "de", text: "1 kleine Zwiebel", line: line(1, null, "kleine Zwiebel") },
  // The parser's own sizes are words of the name, as "kleine" is, unless a map unit starts with one.
  { lang: "en", text: "2 large eggs", line: line(2, null, "large eggs") },
  { lang: "en", text: "1 Medium onion", line: line(1, null, "Medium onion") },
  { lang: "en", text: "3 sm. potatoes", line: line(3, null, "sm. potatoes") },
  { lang: "en", text: "2 large cans tomatoes", line: line(2, null, "large cans tomatoes") },
  { lang: "en", text: "2-3 large eggs", line: line(2, null, "large eggs", 3) },
  { lang: "en", text: "2 x large eggs", line: line(2, null, "large eggs") },
  { lang: "en", text: "1 large pinch salt", line: line(1, "generous_pinch", "salt") },
  { lang: "en", text: "2 small splashes milk", line: line(2, "small_splash", "milk") },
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
  { lang: "nl", text: "2 plakken kaas", line: line(2, "slice", "kaas") },
  { lang: "nl", text: "1 plak kaas", line: line(1, "slice", "kaas") },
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
  {
    lang: "de",
    text: "1-2 Äpfel",
    line: line(1, null, "Äpfel", 2),
    grocery: line(2, null, "Äpfel"),
  },
  {
    lang: "de",
    text: "1 bis 2 EL Öl",
    line: line(1, "tablespoon", "Öl", 2),
    grocery: line(2, "tablespoon", "Öl"),
  },
  // Range words between anything but two leading numbers stay words.
  { lang: "de", text: "Mehl bis zur Hälfte", line: line(null, null, "Mehl bis zur Hälfte") },
  { lang: "de", text: "2 EL bis zum Rand", line: line(2, "tablespoon", "bis zum Rand") },
  { lang: "de", text: "1 bisschen Salz", line: line(1, null, "bisschen Salz") },
  { lang: "en", text: "1 tomato to 2", line: line(1, null, "tomato to 2") },
  { lang: "nl", text: "1 tomaat tot 2", line: line(1, null, "tomaat tot 2") },
  // A multiplier sign kept after a range opens its name; before a count of things it comes out.
  {
    lang: "de",
    text: "2-3× M Eier",
    line: line(2, null, "× M Eier", 3),
    grocery: line(3, null, "× M Eier"),
  },
  { lang: "en", text: "2-3 × x2", line: line(2, null, "x2", 3), grocery: line(3, null, "x2") },
  { lang: "de", text: "1 bis 2 × ü", line: line(1, null, "ü", 2), grocery: line(2, null, "ü") },
  // An upper amount below the lower one is no range.
  { lang: "en", text: "2-1 cups milk", line: line(2, "cup", "milk") },
  { lang: "en", text: "2-2 eggs", line: line(2, null, "eggs") },
  // A line that is not a clean range parses as it did before ranges: no amount from a name's middle,
  // a third number, a dot, a trailing symbol or dash, a leading zero, no food.
  { lang: "de", text: "Type 405-550 Mehl", line: line(405, null, "Type Mehl") },
  { lang: "en", text: "1-2-3 cups milk", line: line(1, null, "-3 cups milk") },
  { lang: "en", text: "1 - 2 - 3 cups milk", line: line(1, null, "- 3 cups milk") },
  { lang: "en", text: "1-2−3 cups milk", line: line(1, null, "−3 cups milk") },
  { lang: "de", text: "1 bis 2 bis 3 EL Öl", line: line(1, null, "bis 2 bis 3 EL Öl") },
  { lang: "en", text: "1 to 2 to 3 cups milk", line: line(1, null, "to 2 to 3 cups milk") },
  { lang: "en", text: "2-3% milk", line: line(2, null, "% milk") },
  { lang: "en", text: "1-2 3 cups milk", line: line(1, null, "3 cups milk") },
  { lang: "en", text: "1-2 - finely chopped", line: line(1, null, "- finely chopped") },
  {
    lang: "fr",
    text: "0 – 2 cuillères à soupe farine",
    line: line(2, null, "0 – cuillères à soupe farine"),
  },
  { lang: "de", text: "1 1/2 bis 2", line: line(1.5, null, "bis 2") },
  { lang: "en", text: "1 1/2-2 1/2", line: line(0.5, null, "1 1/2") },
  { lang: "en", text: "1. - 2 cups flour", line: line(1, null, ". - 2 cups flour") },
  { lang: "de", text: "1 bis 2", line: line(1, null, "bis 2") },
  { lang: "es", text: "1 a 2", line: line(1, null, "a 2") },
  { lang: "en", text: "1-2", line: line(null, null, "1-2") },
  // A range's unit and name are always what its upper amount + rest parses to alone.
  { lang: "pl", text: "2 do 300ml", line: line(2, null, "ml 300ml", 300) },
  { lang: "fi", text: "1 tai 2dl", line: line(1, null, "dl 2dl", 2) },
  { lang: "de", text: "1,5-2,5cup", line: line(1.5, null, "cup 2.5cup", 2.5) },
  { lang: "fi", text: "1,5 tai 2dl", line: line(1.5, null, "dl 2dl", 2) },
  { lang: "en", text: "1 1/2-2 1/2cup", line: line(1.5, null, "cup 1/2cup", 2.5) },
  { lang: "de", text: "1 bis 2 1/2ml", line: line(1, null, "ml 1/2ml", 2.5) },
  // "~" and range words act only between two numbers.
  { lang: "de", text: "~2 EL Öl", line: line(null, null, "~2 EL Öl") },
  { lang: "de", text: "~ 2 EL", line: line(2, null, "~ EL") },
  { lang: "es", text: "1 a 2 cucharadas", line: line(1, null, "cucharadas", 2) },
  { lang: "es", text: "2 a gusto", line: line(2, null, "a gusto") },
  { lang: "it", text: "pan a la plancha", line: line(null, null, "pan a la plancha") },
  { lang: "pl", text: "1 do 2 jabłka", line: line(1, null, "jabłka", 2) },
  { lang: "pl", text: "2 cebule do smażenia", line: line(2, null, "cebule do smażenia") },
  { lang: "no", text: "1 til 2 dl melk", line: line(1, "deciliter", "melk", 2) },
  { lang: "no", text: "1 dl vann til deigen", line: line(1, "deciliter", "vann til deigen") },
  { lang: "fi", text: "1 tai 2 dl maitoa", line: line(1, "deciliter", "maitoa", 2) },
  { lang: "fi", text: "2 dl maitoa tai vettä", line: line(2, "deciliter", "maitoa tai vettä") },
  { lang: "fr", text: "1 c. à s. huile", line: line(1, "tablespoon", "huile") },
  { lang: "fr", text: "2 cuillères à soupe", line: line(2, null, "cuillères à soupe") },
  // Hyphens in a name and pack sizes are no range.
  { lang: "en", text: "1 7-up", line: line(1, null, "7-up") },
  { lang: "en", text: "2 half-and-half", line: line(2, null, "half-and-half") },
  { lang: "en", text: "1 all-purpose flour", line: line(1, null, "all-purpose flour") },
  { lang: "en", text: "1 400-g can tomatoes", line: line(1, null, "400-g can tomatoes") },
  { lang: "en", text: "1 (14-oz) can tomatoes", line: line(1, "can", "(14-oz) tomatoes") },
  { lang: "en", text: "2 x 400 g tomatoes", line: line(2, null, "x 400 g tomatoes") },
  // Fractions, decimals, glued units, minus dash and parentheses in ranges.
  { lang: "en", text: "1/2-1 cup", line: line(0.5, null, "cup", 1) },
  { lang: "en", text: "1 1/2 to 2 cups", line: line(1.5, null, "cups", 2) },
  { lang: "de", text: "½–1 TL", line: line(0.5, null, "TL", 1) },
  { lang: "de", text: "1,5-2 l", line: line(1.5, null, "l", 2) },
  { lang: "de", text: "400-500g Mehl", line: line(400, "gram", "Mehl", 500) },
  { lang: "de", text: "1-2EL Öl", line: line(1, "tablespoon", "Öl", 2) },
  { lang: "en", text: "1−2 cups milk", line: line(1, "cup", "milk", 2) },
  { lang: "en", text: "1-2 (small) onions", line: line(1, null, "(small) onions", 2) },
  {
    lang: "fr",
    text: "1–2 cuillères à soupe d'huile",
    line: line(1, "tablespoon", "d'huile", 2),
  },
  { lang: "en", text: "1 ½ - 2 cups sugar", line: line(1.5, "cup", "sugar", 2) },
  { lang: "en", text: "2 ½ – 5 tbsp oil", line: line(2.5, "tablespoon", "oil", 5) },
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
  // A "#" line is a heading with its number in the title; a grocery has no heading rule.
  {
    lang: "de",
    text: "# Teig 2",
    line: line(null, null, "# Teig 2"),
    grocery: line(2, null, "# Teig"),
  },
  {
    lang: "it",
    text: "- # INGREDIENTI per 12 persone",
    line: line(null, null, "# INGREDIENTI per 12 persone"),
    grocery: line(12, null, "# INGREDIENTI per persone"),
  },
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
