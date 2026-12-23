/**
 * Whether a Pantry Ingredient covers a line by spelling alone, as the
 * resolver's first two rungs decide it online: [the Pantry's text, the
 * line's text, covered]. Checked offline by `spelling-keys.test.ts` and
 * online, against the real resolver, by shared-server's `spelling-keys.test.ts`,
 * so the two can never disagree about these. Both read the default units
 * map, whose phrases rung 2 strips from either end of a text.
 */
export const SPELLING_CASES: ReadonlyArray<readonly [string, string, boolean]> = [
  ["onions", "onions", true],
  ["onions", "Onions!", true],
  ["onions", "onions, diced", true],
  ["onions", "onions (red)", true],
  ["onions", "onions [2]", true],
  ["onions, diced", "onions", true],
  ["onions, diced", "onions, sliced", true],
  ["onions (red)", "onions, sliced", true],
  ["Crème fraîche", "creme fraiche", true],
  ["onion", "onions", true],
  ["onions", "onion", true],
  ["salt", "salted butter", false],
  ["red onion", "onion", false],
  // Stray marks, doubled brackets, prices, notes and an amount are no part of the spelling.
  ["gyoza vellen", "gyoza vellen ((ontdooid))", true],
  ["gyoza vellen", "12 gyoza vellen", true],
  ["baking soda", "baking soda )", true],
  ["baking soda", "baking soda (($0.02))", true],
  ["sugar", "sugar (Note 1)", true],
  ["eggs", "+ eggs", true],
  ["salt", "salt to taste", true],
  ["salt", "Salt, to taste", true],
  ["nutmeg", "a pinch of nutmeg", true],
  ["zout", "naar smaak zout", true],
  ["sweet chilli sauce", "sweet chilli sauce to serve", true],
  ["parsley", "parsley for garnish", true],
  ["chilli flakes", "chilli flakes (optional)", true],
  ["chilli flakes", "chilli flakes optional", true],
  ["salt", "salt and pepper to taste", false],
  // Read up to a note, as the words before it are a food: "with sugar" sweetens the cream.
  ["cream", "cream to taste with sugar", true],
  ["olie", "olie om te bakken", true],
  ["pesto", "lekker met pesto", false],
  // Spanish "en" is a note, Dutch "en" joins foods: a word that joins foods is never a note.
  ["kip", "kip en ananas", false],
  ["garlic cloves", "garlic cloves crushed", true],
  ["onion", "onion finely chopped", true],
  ["onion", "finely chopped onion", true],
  ["ginger", "piece of ginger peeled and finely chopped", true],
  ["chickpeas", "can of chickpeas drained and rinsed", true],
  ["chickpeas", "can chickpeas drained", true],
  ["farina", "di farina", true],
  ["aglio", "d'aglio", true],
  ["farina", "farina di semola", false],
  ["coriander", "pack coriander roughly chopped", true],
  ["cherry tomatoes", "cherry tomatoes 5 chopped", true],
  ["ui", "ui gesnipperd", true],
  ["knoflook", "fijngehakte knoflook", true],
  ["beef", "ground beef", false],
  ["apricots", "dried apricots", false],
  ["onion", "onion pieces", false],
  ["chickpeas", "chickpeas, 1 can", true],
  // Plurals and diminutives, by the ingredient words of every language.
  ["bosui", "bosuien", true],
  ["bosui", "bosuitjes", true],
  ["tomato", "tomatoes", true],
  ["cherry", "cherries", true],
  ["Zwiebel", "Zwiebeln", true],
  ["cebolla", "cebollas", true],
  ["avocado", "avocado's", true],
  // A quantity an import left at the start, and sizes.
  ["bosui", "ongeveer 4 el fijngesneden bosui", true],
  ["ui", "grote ui", true],
  ["chickpeas", "400g can chickpeas", true],
  // A weight or a volume an import left at the start without its number.
  ["cherrytomaten", "GR CHERRYTOMATEN", true],
  ["buttermilk", "Cup (250ml) - Buttermilk", true],
  ["honing", "tl. honing", true],
  // Arabic: preparation and size words, its feminine plural, and its units.
  ["بصلة", "بصلة مقطعة", true],
  ["ثوم", "ثوم مهروس", true],
  ["بصلة", "بصلة متوسطة الحجم", true],
  ["بصلة", "بصلات", true],
  ["الطحين", "2 كوب من الطحين", true],
  ["ملح", "ملح حسب الرغبة", true],
  ["ماء", "ماء دافئ", true],
  // One onion (بصلة) is a spelling of onions (بصل).
  ["بصل", "بصلة صغيرة مفرومة", true],
];

/** The same for a qualifier, which only the resolver reads: a client keeps it (`foodKey`). */
export const QUALIFIER_CASES: typeof SPELLING_CASES = [
  // "Fine" after a preparation is how it was done: "finely chopped" goes...
  ["بصل", "بصلة صغيرة مفرومة ناعمة", true],
  // ...in the masculine form, after a masculine food (garlic)...
  ["ثوم", "ثوم مفروم ناعم", true],
  // ...as the adverb, whose diacritic folds away...
  ["ثوم", "ثوم مفروم ناعماً", true],
  // ...and "coarsely" in both genders.
  ["جوز", "جوز مفروم خشن", true],
  ["بصل", "بصلة مفرومة خشنة", true],
  // It names a kind of food where no preparation comes before it.
  ["سكر", "سكر ناعم", false],
  ["برغل", "برغل ناعم", false],
  ["ملح", "ملح خشن", false],
  // The same in other languages: dropped after a preparation, kept on its own.
  ["onion", "onion chopped fine", true],
  ["carrot", "carrot sliced thin", true],
  ["salt", "coarse salt", false],
  ["oignon", "oignon émincé fin", true],
  ["sel", "sel fin", false],
  ["zanahoria", "zanahoria rallada fina", true],
  ["sal", "sal gruesa", false],
  ["carota", "carota grattugiata fine", true],
  ["sale", "sale grosso", false],
  ["cenoura", "cenoura ralada fina", true],
  ["sal", "sal grosso", false],
];
