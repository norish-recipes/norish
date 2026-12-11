/** The sign-in wall's food photos, in the order the walls place them; each app ships one file per name. */
export const SIGN_IN_PHOTOS = [
  "pancakes-syrup",
  "salad-lettuce",
  "food-burger",
  "mexican-tacos",
  "waffles-breakfast",
  "salmon-zucchini",
  "pasta-salad",
  "pho-soup",
  "bowl-soup",
  "tomatoes-bocconcini",
  "pizza-cheese",
  "pancake-raspberry",
] as const;

export type SignInPhoto = (typeof SIGN_IN_PHOTOS)[number];
