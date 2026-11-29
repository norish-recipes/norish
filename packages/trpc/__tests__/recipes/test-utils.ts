import type {
  FullRecipeDTO,
  HouseholdWithUsersNamesDto,
  RecipeDashboardDTO,
  User,
} from "@norish/shared/contracts";

/**
 * Create a mock user for testing
 */
export function createMockUser(overrides: Partial<User> = {}): User {
  return {
    id: "test-user-id",
    email: "test@example.com",
    name: "Test User",
    image: null,
    isServerAdmin: false,
    ...overrides,
  };
}

/**
 * Create a mock household for testing
 */
export function createMockHousehold(
  overrides: Partial<HouseholdWithUsersNamesDto> = {}
): HouseholdWithUsersNamesDto {
  return {
    id: "test-household-id",
    name: "Test Household",
    adminUserId: "test-user-id",
    joinCode: null,
    joinCodeExpiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    users: [
      { id: "test-user-id", name: "Test User" },
      { id: "household-member-id", name: "Household Member" },
    ],
    ...overrides,
  };
}

/**
 * Create a mock authed context for tRPC procedure testing
 */
export function createMockAuthedContext(
  user: User = createMockUser(),
  // null: the user's own household of one, which every account has at least.
  household: HouseholdWithUsersNamesDto | null = createMockHousehold()
) {
  household ??= createMockHousehold({
    id: `household-of-${user.id}`,
    adminUserId: user.id,
    users: [{ id: user.id, name: user.name ?? "" }],
  });

  const allUserIds = [user.id, ...household.users.map((u) => u.id)].filter(
    (id, i, arr) => arr.indexOf(id) === i
  );

  return {
    user,
    household,
    householdId: household.id,
    userIds: allUserIds,
    isServerAdmin: user.isServerAdmin ?? false,
  };
}

/**
 * Create a mock recipe dashboard item for testing
 */
export function createMockRecipeDashboard(
  overrides: Partial<RecipeDashboardDTO> = {}
): RecipeDashboardDTO {
  const now = new Date();

  return {
    id: `recipe-${crypto.randomUUID()}`,
    userId: "test-user-id",
    householdId: "99999999-9999-4999-8999-999999999999",
    name: "Test Recipe",
    description: "A test recipe description",
    url: "https://example.com/recipe",
    image: "/recipes/images/test.jpg",
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 30,
    totalMinutes: 45,
    calories: null,
    notes: null,
    originCountry: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    tags: [
      { name: "dinner", version: 1 },
      { name: "easy", version: 1 },
    ],
    categories: ["Dinner"],
    author: { id: "test-user-id", name: "Test User", image: null, version: 1 },
    ...overrides,
  };
}

/**
 * Create a mock full recipe for testing
 */
export function createMockFullRecipe(overrides: Partial<FullRecipeDTO> = {}): FullRecipeDTO {
  const now = new Date();

  return {
    id: `recipe-${crypto.randomUUID()}`,
    userId: "test-user-id",
    householdId: "99999999-9999-4999-8999-999999999999",
    name: "Test Recipe",
    description: "A test recipe description",
    url: "https://example.com/recipe",
    dishColor: null,
    youtubeVideoId: null,
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 30,
    totalMinutes: 45,
    calories: null,
    fat: null,
    carbs: null,
    protein: null,
    originCountry: null,
    originCountryName: null,
    originRegion: null,
    provenanceNote: null,
    systemUsed: "metric",
    originalSystem: null,
    createdAt: now,
    updatedAt: now,
    tags: [{ name: "dinner" }],
    cuisines: [],
    categories: ["Dinner"],
    recipeIngredients: [
      {
        id: "ri-1",
        ingredientId: "ing-1",
        ingredientName: "Flour",
        amount: 200,
        unit: "g",
        systemUsed: "metric",
        order: 0,
      },
    ],
    steps: [
      {
        step: "Mix all ingredients",
        systemUsed: "metric",
        order: 0,
        images: [],
        stepIngredients: [],
      },
    ],
    author: { id: "test-user-id", name: "Test User", image: null },
    images: [],
    videos: [],
    ...overrides,
  };
}
