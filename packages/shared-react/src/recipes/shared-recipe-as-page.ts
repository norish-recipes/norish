import type {
  CookbookSummaryDTO,
  FullRecipeDTO,
  PublicCookbookViewDTO,
  PublicRecipeViewDTO,
  PublicSharedViewDTO,
  RecipeDashboardDTO,
} from "@norish/shared/contracts";

/** How many of a shared cookbook's photos its cover mosaic shows. */
const COVER_IMAGES = 4;

/** The servings a shared Planned Meal is for, which its page starts at; none for another link. */
export const sharedMealServings = (view: PublicSharedViewDTO) =>
  view.kind === "plannedRecipe" ? view.servings : undefined;

/** A Share Link's recipe as the recipe page draws it, under `id`, the page's own key. The view names
 * no ids, foods or Owner, so lines and steps are keyed by their order and the rest is empty. */
export function sharedRecipeAsPage(view: PublicRecipeViewDTO, id: string): FullRecipeDTO {
  const at = new Date(0);

  return {
    id,
    userId: "",
    householdId: "",
    name: view.name,
    description: view.description,
    url: view.url,
    siteIcon: view.siteIcon,
    servings: view.servings,
    prepMinutes: view.prepMinutes,
    cookMinutes: view.cookMinutes,
    totalMinutes: view.totalMinutes,
    notes: view.notes,
    systemUsed: view.systemUsed,
    originalSystem: null,
    calories: view.calories,
    fat: view.fat,
    carbs: view.carbs,
    protein: view.protein,
    nutritionExtras: null,
    originCountry: null,
    originCountryName: null,
    originRegion: null,
    provenanceNote: null,
    dishColor: view.dishColor,
    createdAt: at,
    updatedAt: at,
    version: 1,
    recipeIngredients: view.recipeIngredients.map((line) => ({
      id: `${id}:${line.systemUsed}:${line.order}`,
      ingredientName: line.ingredientName,
      ingredientId: null,
      amount: line.amount,
      amountMax: line.amountMax ?? null,
      unit: line.unit,
      systemUsed: line.systemUsed,
      order: line.order,
      version: 1,
    })),
    steps: view.steps.map((step) => ({
      ...step,
      version: 1,
      images: step.images.map((image) => ({
        ...image,
        id: `${id}:step:${step.order}:${image.order}`,
        version: 1,
      })),
    })),
    tags: view.tags.map((tag) => ({ name: tag.name, version: 1 })),
    cuisines: [],
    categories: view.categories,
    author: undefined,
    images: view.images.map((image) => ({
      ...image,
      id: `${id}:image:${image.order}`,
      generated: false,
      version: 1,
    })),
    videos: view.videos.map((video) => ({
      ...video,
      id: `${id}:video:${video.order}`,
      version: 1,
    })),
  };
}

/** A Share Link's cookbook as the cookbook page draws it, under `id`, and its recipes as cards;
 * each card keeps its recipe's id, which opens it under the same link. */
export function sharedCookbookAsPage(
  view: PublicCookbookViewDTO,
  id: string
): { cookbook: CookbookSummaryDTO; recipes: RecipeDashboardDTO[] } {
  const at = new Date(0);
  const cookbook: CookbookSummaryDTO = {
    id,
    userId: "",
    householdId: "",
    title: view.title,
    createdAt: at,
    updatedAt: at,
    version: 1,
    image: view.image,
    memberCount: view.recipes.length,
    coverImages: view.recipes
      .flatMap((recipe) => (recipe.image ? [recipe.image] : []))
      .slice(0, COVER_IMAGES),
    memberTitles: [],
    memberTags: [],
    totalMinutes: null,
    minServings: null,
  };
  const recipes = view.recipes.map((recipe): RecipeDashboardDTO => ({
    id: recipe.id,
    userId: "",
    householdId: "",
    name: recipe.name,
    description: null,
    url: null,
    servings: recipe.servings,
    prepMinutes: null,
    cookMinutes: null,
    totalMinutes: recipe.totalMinutes,
    notes: null,
    calories: null,
    nutritionExtras: null,
    originCountry: null,
    createdAt: at,
    updatedAt: at,
    version: 1,
    image: recipe.image,
    tags: [],
    categories: [],
    author: undefined,
  }));

  return { cookbook, recipes };
}
