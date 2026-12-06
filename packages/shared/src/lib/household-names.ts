import { z } from "zod";

const ADJECTIVES = [
  "Amber",
  "Brave",
  "Bright",
  "Bubbly",
  "Buttery",
  "Calm",
  "Cheerful",
  "Cosy",
  "Crispy",
  "Crunchy",
  "Curious",
  "Dapper",
  "Dreamy",
  "Eager",
  "Fancy",
  "Fizzy",
  "Fluffy",
  "Friendly",
  "Gentle",
  "Golden",
  "Happy",
  "Hearty",
  "Honest",
  "Humble",
  "Jolly",
  "Juicy",
  "Kind",
  "Lively",
  "Lucky",
  "Mellow",
  "Merry",
  "Mighty",
  "Nimble",
  "Peppery",
  "Plucky",
  "Quiet",
  "Rosy",
  "Rustic",
  "Saucy",
  "Silly",
  "Smoky",
  "Snug",
  "Spicy",
  "Sunny",
  "Sweet",
  "Tangy",
  "Tidy",
  "Toasty",
  "Warm",
  "Zesty",
];

const NOUNS = [
  "Apron",
  "Bagel",
  "Basil",
  "Biscuit",
  "Blender",
  "Bowl",
  "Brownie",
  "Butter",
  "Cabbage",
  "Carrot",
  "Casserole",
  "Cauldron",
  "Cherry",
  "Colander",
  "Cookie",
  "Crumpet",
  "Cupcake",
  "Dumpling",
  "Fig",
  "Fork",
  "Garlic",
  "Ginger",
  "Griddle",
  "Kettle",
  "Ladle",
  "Lemon",
  "Mango",
  "Muffin",
  "Mustard",
  "Noodle",
  "Nutmeg",
  "Olive",
  "Oven",
  "Pancake",
  "Pantry",
  "Pepper",
  "Pickle",
  "Pie",
  "Pretzel",
  "Pudding",
  "Radish",
  "Saffron",
  "Skillet",
  "Spatula",
  "Spoon",
  "Strudel",
  "Teapot",
  "Toast",
  "Waffle",
  "Whisk",
];

/** A draw past the last whole multiple of the list's length is taken again, so no word is likelier. */
const pick = (words: readonly string[]) => {
  const fair = 2 ** 32 - (2 ** 32 % words.length);
  let draw = fair;

  while (draw >= fair) draw = crypto.getRandomValues(new Uint32Array(1))[0]!;

  return words[draw % words.length]!;
};

/** A new household's default name: "Adjective Noun". */
export const randomHouseholdName = (): string => `${pick(ADJECTIVES)} ${pick(NOUNS)}`;

export const HOUSEHOLD_NAME_MAX = 50;

/** What a rename stores: trimmed, never empty, at most `HOUSEHOLD_NAME_MAX` characters. */
export const HouseholdNameSchema = z.string().trim().min(1).max(HOUSEHOLD_NAME_MAX);
