/** A text typed in the Pantry's field, and what the server and the screens each make of it. */
interface TypedPantryText {
  text: string;
  /** The name the field sends, where its reading of the amounts changes the text. */
  sent?: string;
  /** The foods the server adds, in order. */
  added: string[];
  /** The entry shown until the server answers; Add is enabled for every text here. */
  unsynced: string;
  /** The found food the iPhone's sheet picks on submit; null where it sends the text. */
  picked: string | null;
  /** The entry shown where nothing was found, such as offline, if another. */
  unsyncedOffline?: string;
}

/** The foods the household keeps, and the others its catalogue knows. */
export const KEPT_FOODS = ["chicken", "coconut milk"];
export const OTHER_FOODS = ["chicken, diced", "coconut", "milk", "bread", "I Love Milk 1,5%"];

export const TYPED_PANTRY_TEXTS: TypedPantryText[] = [
  { text: "bread, milk", added: ["bread", "milk"], unsynced: "bread and milk", picked: null },
  {
    text: "coconut, milk",
    added: ["coconut", "milk"],
    unsynced: "coconut and milk",
    picked: null,
  },
  {
    text: "coconut and milk",
    added: ["coconut", "milk"],
    unsynced: "coconut and milk",
    picked: null,
  },
  {
    text: "chicken, diced",
    added: ["chicken, diced"],
    unsynced: "chicken, diced",
    picked: "chicken, diced",
    unsyncedOffline: "chicken and diced",
  },
  {
    text: "chicken, bread",
    added: ["chicken", "bread"],
    unsynced: "chicken and bread",
    picked: null,
  },
  // Only the server knows the "I" here is no Polish "and": no search finds both foods.
  {
    text: "bread, I Love Milk 1,5%",
    sent: "bread, I Love Milk 1.5%",
    added: ["bread", "I Love Milk 1,5%"],
    unsynced: "bread and Love Milk 1.5%",
    picked: null,
  },
  {
    text: "milk 1,5%",
    sent: "milk 1.5%",
    added: ["milk"],
    unsynced: "milk 1.5%",
    picked: null,
  },
  { text: "bread,", added: ["bread"], unsynced: "bread", picked: "bread" },
  { text: ",bread", added: ["bread"], unsynced: "bread", picked: "bread" },
  { text: "bread,, milk", added: ["bread", "milk"], unsynced: "bread and milk", picked: null },
  {
    text: "bread, milk, and eggs",
    added: ["bread", "milk", "eggs"],
    unsynced: "bread and milk and eggs",
    picked: null,
  },
  {
    text: "bread (white, sliced), milk",
    added: ["bread", "milk"],
    unsynced: "bread (white, sliced) and milk",
    picked: null,
  },
];
