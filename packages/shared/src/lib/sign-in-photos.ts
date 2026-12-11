/** The sign-in wall's food photos, in the order of `.scratch/ios-duo/sign-in-photos.md`; each app
 * ships its own file per name. */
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
