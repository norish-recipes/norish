import { SERVER_CONFIG } from "@norish/config/env-config-server";

/** The tRPC procedures a Demo Instance refuses a member; an entry ending in `.` is a whole router. */
export const DEMO_REFUSED_PROCEDURES = [
  "user.deleteAccount",
  "user.updateName",
  "user.uploadAvatar",
  "user.deleteAvatar",
  "user.apiKeys.",
  "siteAuthTokens.create",
  "siteAuthTokens.update",
  "siteAuthTokens.remove",
  "caldav.",
  "households.leave",
  "households.join",
  "households.transferAdmin",
  "householdShares.create",
  "householdShares.renewInvite",
  "householdShares.accept",
  // An archive import also skips the videos it embeds (archiveKeepsEmbeddedVideos).
  "recipes.uploadGalleryVideo",
  "recipes.requestEnrichment",
  "ingredients.generateIcon",
] as const;

/** The Better Auth endpoints it refuses a member; an entry ending in `/` is every endpoint under it. */
export const DEMO_REFUSED_AUTH_PATHS = [
  "/change-password",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  "/update-user",
  "/link-social",
  "/unlink-account",
  "/api-key/",
] as const;

const DEMO_REFUSED_PATHS: readonly string[] = [
  ...DEMO_REFUSED_PROCEDURES,
  ...DEMO_REFUSED_AUTH_PATHS,
];

export const DEMO_REFUSAL_MESSAGE = "Not available in the demo";

/** Whether a Demo Instance refuses this caller `path`, a procedure or an auth endpoint; never an admin. */
export const isDemoRefused = (path: string, isServerAdmin: boolean) =>
  SERVER_CONFIG.DEMO_MODE &&
  !isServerAdmin &&
  DEMO_REFUSED_PATHS.some((entry) =>
    /[./]$/.test(entry) ? path.startsWith(entry) : path === entry
  );

/** Whether an archive this importer brings in keeps the videos it embeds, an upload in all but name. */
export const archiveKeepsEmbeddedVideos = (isServerAdmin: boolean) =>
  !isDemoRefused("recipes.uploadGalleryVideo", isServerAdmin);

/** The imports and uploads a Demo Instance counts in their own window; the REST names come last. */
export const DEMO_IMPORT_PROCEDURES: readonly string[] = [
  "recipes.importFromUrl",
  "recipes.importFromPaste",
  "recipes.importFromImages",
  "archive.importArchive",
  "recipes.uploadImage",
  "recipes.uploadGalleryImage",
  "recipes.uploadStepImage",
  "cookbooks.uploadImage",
  "ingredients.uploadIcon",
  "pantry.readPhoto",
  "speech.readPhrase",
  "speech.hear",
  "recipeImportUrl",
  "recipeImportPaste",
];

const HOUR = 60 * 60;

export const DEMO_IMPORT_LIMIT = { window: "imports", max: 20, seconds: HOUR } as const;
export const DEMO_MUTATION_LIMIT = { window: "mutations", max: 300, seconds: HOUR } as const;

/** The window a Demo Instance counts mutation `path` in, per client IP; null when it counts none. */
export const demoLimitOf = (path: string) => {
  if (!SERVER_CONFIG.DEMO_MODE) return null;

  return DEMO_IMPORT_PROCEDURES.includes(path) ? DEMO_IMPORT_LIMIT : DEMO_MUTATION_LIMIT;
};
