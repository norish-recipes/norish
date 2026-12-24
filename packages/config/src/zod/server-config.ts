import { z } from "zod";

// ============================================================================
// Server Configuration Keys
// ============================================================================

export const ServerConfigKeys = {
  REGISTRATION_ENABLED: "registration_enabled",
  PASSWORD_AUTH_ENABLED: "password_auth_enabled",
  AUTH_PROVIDER_OIDC: "auth_provider_oidc",
  AUTH_PROVIDER_GITHUB: "auth_provider_github",
  AUTH_PROVIDER_GOOGLE: "auth_provider_google",
  UNITS: "units",
  CONTENT_INDICATORS: "content_indicators",
  RECURRENCE_CONFIG: "recurrence_config",
  AI_CONFIG: "ai_config",
  VIDEO_CONFIG: "video_config",
  TRANSCRIPTION_CONFIG: "transcription_config",
  IMAGE_GENERATION_CONFIG: "image_generation_config",
  DECISION_CONFIG: "decision_config",
  SCHEDULER_CLEANUP_MONTHS: "scheduler_cleanup_months",
  JOB_RETENTION: "job_retention",
  RECIPE_PERMISSION_POLICY: "recipe_permission_policy",
  INGREDIENT_SEED_STATE: "ingredient_seed_state",
  PROMPTS: "prompts",
  LOCALE_CONFIG: "locale_config",
  TIMER_KEYWORDS: "timer_keywords",
  INGREDIENT_WORDS: "ingredient_words",
  PAGE_RENDERERS: "page_renderers",
  BARCODE_LOOKUP_ENABLED: "barcode_lookup_enabled",
  MASTER_KEY_FINGERPRINT: "master_key_fingerprint",
} as const;

export type ServerConfigKey = (typeof ServerConfigKeys)[keyof typeof ServerConfigKeys];

/** The keys Admin settings read and restore: all but the Master Key's fingerprint, boot's alone. */
export const AdminConfigKeySchema = z.enum(ServerConfigKeys).exclude(["MASTER_KEY_FINGERPRINT"]);

// ============================================================================
// Auth Provider Schemas
// ============================================================================

// ============================================================================
// OIDC Claim Mapping Schema
// ============================================================================

export const OIDCClaimConfigSchema = z.object({
  // Whether claim mapping is enabled (disabled by default for security)
  enabled: z.boolean().default(false),
  // Additional scopes to request (e.g., ["groups"] for Keycloak)
  scopes: z.array(z.string()).default([]),
  // Claim name that contains groups/roles
  groupsClaim: z.string().default("groups"),
  // Group name that grants admin role (case-insensitive)
  adminGroup: z.string().default("norish_admin"),
  // Prefix for household groups
  householdPrefix: z.string().default("norish_household_"),
});

export type OIDCClaimConfig = z.infer<typeof OIDCClaimConfigSchema>;

// Base schema with isOverridden for storage
export const AuthProviderOIDCSchema = z.object({
  name: z.string().min(1, "Provider name is required"),
  issuer: z.url("Issuer must be a valid URL"),
  clientId: z.string().min(1, "Client ID is required"),
  clientSecret: z.string().optional(), // Optional on update, server preserves existing
  wellknown: z.url("Well-known URL must be valid").optional(),
  isOverridden: z.boolean().default(false), // True if admin edited, false means env-managed
  claimConfig: OIDCClaimConfigSchema.optional(), // Claim-based role and household assignment
});

export type AuthProviderOIDC = z.infer<typeof AuthProviderOIDCSchema>;

export const OIDCClaimConfigInputSchema = OIDCClaimConfigSchema;
export type OIDCClaimConfigInput = z.infer<typeof OIDCClaimConfigInputSchema>;

export const AuthProviderOIDCInputSchema = AuthProviderOIDCSchema.omit({ isOverridden: true });
export type AuthProviderOIDCInput = z.infer<typeof AuthProviderOIDCInputSchema>;

export const AuthProviderGitHubSchema = z.object({
  clientId: z.string().min(1, "Client ID is required"),
  clientSecret: z.string().optional(), // Optional on update, server preserves existing
  isOverridden: z.boolean().default(false), // True if admin edited, false means env-managed
});

export type AuthProviderGitHub = z.infer<typeof AuthProviderGitHubSchema>;

export const AuthProviderGitHubInputSchema = AuthProviderGitHubSchema.omit({ isOverridden: true });
export type AuthProviderGitHubInput = z.infer<typeof AuthProviderGitHubInputSchema>;

export const AuthProviderGoogleSchema = z.object({
  clientId: z.string().min(1, "Client ID is required"),
  clientSecret: z.string().optional(), // Optional on update, server preserves existing
  isOverridden: z.boolean().default(false), // True if admin edited, false means env-managed
});

export type AuthProviderGoogle = z.infer<typeof AuthProviderGoogleSchema>;

export const AuthProviderGoogleInputSchema = AuthProviderGoogleSchema.omit({ isOverridden: true });
export type AuthProviderGoogleInput = z.infer<typeof AuthProviderGoogleInputSchema>;

// ============================================================================
// Content Indicators Schema
// ============================================================================

export const ContentIndicatorsSchema = z.object({
  schemaIndicators: z.array(z.string()),
  contentIndicators: z.array(z.string()),
});

export type ContentIndicatorsConfig = z.infer<typeof ContentIndicatorsSchema>;

// ============================================================================
// Timer Keywords Schema
// ============================================================================

export const TimerKeywordsSchema = z.object({
  enabled: z.boolean().default(true),
  hours: z.array(z.string()).default([]),
  minutes: z.array(z.string()).default([]),
  seconds: z.array(z.string()).default([]),
  isOverridden: z.boolean().default(false),
});

export type TimerKeywordsConfig = z.infer<typeof TimerKeywordsSchema>;

export const TimerKeywordsInputSchema = TimerKeywordsSchema.omit({ isOverridden: true });
export type TimerKeywordsInput = z.infer<typeof TimerKeywordsInputSchema>;

// ============================================================================
// Prompts Schema
// ============================================================================

/**
 * The stored prompts row holds only administrator overrides: a field is
 * present exactly when the administrator's prompt differs from the shipped
 * default. Defaults live in the shipped prompt files and are merged in at
 * read time, so a new release's prompts reach every deployment that never
 * customized them.
 */
export const PromptsConfigSchema = z.object({
  recipeExtraction: z.string().optional(),
  unitConversion: z.string().optional(),
  nutritionEstimation: z.string().optional(),
  autoTagging: z.string().optional(),
  recipeProvenance: z.string().optional(),
  ingredientLinking: z.string().optional(),
  ingredientResolution: z.string().optional(),
  ingredientMatch: z.string().optional(),
  imageExtraction: z.string().optional(),
  autoCategorization: z.string().optional(),
  allergyDetection: z.string().optional(),
  imageGenerationBrief: z.string().optional(),
  imageGenerationStyle: z.string().optional(),
  ingredientIconStyle: z.string().optional(),
  ingredientPlainName: z.string().optional(),
  ingredientSpellingCheck: z.string().optional(),
  ingredientNutrition: z.string().optional(),
  videoThumbnailSelection: z.string().optional(),
  groceryPhoto: z.string().optional(),
  spokenFoods: z.string().optional(),
});

export type PromptsConfig = z.infer<typeof PromptsConfigSchema>;

/** One text per prompt, nothing missing: the shape of shipped defaults and of the merged admin view. */
export type PromptValues = Required<PromptsConfig>;

// ============================================================================
// i18n Locale Configuration Schema
// ============================================================================

export const I18nLocaleEntrySchema = z.object({
  name: z.string(),
  enabled: z.boolean(),
});

export type I18nLocaleEntry = z.infer<typeof I18nLocaleEntrySchema>;

export const I18nLocaleConfigSchema = z.object({
  defaultLocale: z.string(),
  locales: z.record(z.string(), I18nLocaleEntrySchema),
});

export type I18nLocaleConfig = z.infer<typeof I18nLocaleConfigSchema>;

// ============================================================================
// Units Schema
// ============================================================================

// Locale-aware units configuration
export const UnitsMapSchema = z.record(
  z.string(),
  z.object({
    short: z.array(z.object({ locale: z.string().min(1), name: z.string().min(1) })).min(1),
    plural: z.array(z.object({ locale: z.string().min(1), name: z.string().min(1) })).min(1),
    alternates: z.array(z.string()),
  })
);

export type UnitsMap = z.infer<typeof UnitsMapSchema>;

// Units configuration with isOverridden flag (for database storage)
export const UnitsConfigSchema = z.object({
  units: UnitsMapSchema,
  isOverridden: z.boolean().default(false),
});

export type UnitsConfig = z.infer<typeof UnitsConfigSchema>;

// ============================================================================
// Ingredient Words Schema
// ============================================================================

/**
 * The words of one language an ingredient name is read by (ADR-0037): what
 * the resolver's second rung strips from a name, what files a new food under
 * a known one, and what a plural's ending stands for. Written as a cook
 * writes them; folded when read.
 */
export const IngredientWordsLanguageSchema = z.object({
  /** What is done to a food, never which food: "chopped", "fijngesneden". */
  preparation: z.array(z.string()).default([]),
  /** How a preparation was done, read only right after it: "chopped fine", never "fine sugar". */
  qualifiers: z.array(z.string()).default([]),
  /** The word between two preparations: "peeled and chopped". */
  joiners: z.array(z.string()).default([]),
  /** The words between foods needed together in one name: "zout en peper". */
  together: z.array(z.string()).default([]),
  /** The words between foods any one of which will do: "boter of olie". */
  alternatives: z.array(z.string()).default([]),
  /** The word between a leading measure and its food: "a pinch of nutmeg". */
  connectors: z.array(z.string()).default([]),
  /** The words a name ends before, which start what it comes in or a note: "greek yogurt for topping". */
  endsBefore: z.array(z.string()).default([]),
  /** Words that never name a food alone, however another language spells one with them. */
  notFoods: z.array(z.string()).default([]),
  /** Words that say an amount is a guess: "about", "ongeveer". */
  approximately: z.array(z.string()).default([]),
  /** Sizes: "large", "grote". A line's unit that is one counts a piece. */
  sizes: z.array(z.string()).default([]),
  /** Cuts and forms of a food, after its name: "mango blokjes", "chicken strips". */
  forms: z.array(z.string()).default([]),
  /** Plural and diminutive endings, each with the ending of the form it stands for. */
  inflections: z.array(z.tuple([z.string(), z.string()])).default([]),
});

export type IngredientWordsLanguage = z.infer<typeof IngredientWordsLanguageSchema>;

/** Every language's ingredient words, by locale: read together, since a recipe's language is not recorded. */
export const IngredientWordsMapSchema = z.record(z.string(), IngredientWordsLanguageSchema);

export type IngredientWordsMap = z.infer<typeof IngredientWordsMapSchema>;

/** The ingredient words as stored, with whether an administrator edited them. */
export const IngredientWordsConfigSchema = z.object({
  words: IngredientWordsMapSchema,
  isOverridden: z.boolean().default(false),
});

export type IngredientWordsConfig = z.infer<typeof IngredientWordsConfigSchema>;

// Flat units map (for parse-ingredient library compatibility)
export type FlatUnitsMap = Record<
  string,
  {
    short: string;
    plural: string;
    alternates: string[];
  }
>;

// ============================================================================
// Recurrence Config Schema
// ============================================================================

export const IntervalHintSchema = z.object({
  phrases: z.array(z.string()),
  interval: z.number().int().positive(),
  rule: z.string(),
});

export const LocaleConfigSchema = z.object({
  everyWords: z.array(z.string()),
  otherWords: z.array(z.string()),
  onWords: z.array(z.string()),
  numberWords: z.record(z.string(), z.number().int().positive()),
  unitWords: z.object({
    day: z.array(z.string()),
    week: z.array(z.string()),
    month: z.array(z.string()),
    year: z.array(z.string()),
  }),
  weekdayWords: z.record(z.string(), z.number().int().min(0).max(6)),
  intervalHints: z.array(IntervalHintSchema),
});

export const RecurrenceLocalesSchema = z.record(z.string(), LocaleConfigSchema);

/** The recurrence words as stored, with whether an administrator edited them. */
export const RecurrenceConfigSchema = z.object({
  locales: RecurrenceLocalesSchema,
  isOverridden: z.boolean().default(false),
});

export type RecurrenceConfig = z.infer<typeof RecurrenceConfigSchema>;

// ============================================================================
// AI Configuration Schema
// ============================================================================

export const AIProviderSchema = z.enum([
  "openai",
  "ollama",
  "lm-studio",
  "generic-openai",
  "perplexity",
  "azure",
  "mistral",
  "anthropic",
  "deepseek",
  "google",
  "groq",
]);

export type AIProvider = z.infer<typeof AIProviderSchema>;

/** How auto-tagging picks tag names. Independent of whether auto-tagging runs automatically. */
export const TagStrategySchema = z.enum(["predefined", "predefined_db", "freeform"]);

export type TagStrategy = z.infer<typeof TagStrategySchema>;

/**
 * How provenance inference picks Cuisine names: `existing` restricts it to the
 * administrator's current vocabulary, `extend` permits it to add rows.
 *
 * The tag strategy's value names are deliberately not reused — that enum has
 * three values and its `predefined` mode names a compile-time list with no
 * cuisine equivalent. Like the tag strategy, this is independent of whether the
 * kind runs automatically: how names are picked and whether the kind runs are
 * orthogonal axes.
 */
export const CuisineStrategySchema = z.enum(["existing", "extend"]);

export type CuisineStrategy = z.infer<typeof CuisineStrategySchema>;

/**
 * One independent switch per Recipe Enrichment kind. Each only decides whether the
 * kind is enrolled automatically for a newly usable recipe; Manual Recipe Enrichment
 * stays available whenever AI is enabled.
 */
export const AutomaticEnrichmentSchema = z.object({
  autoTagging: z.boolean(),
  allergyDetection: z.boolean(),
  autoCategorization: z.boolean(),
  nutritionEstimation: z.boolean(),
  recipeProvenance: z.boolean(),
  ingredientLinking: z.boolean(),
  imageGeneration: z.boolean(),
});

export type AutomaticEnrichmentConfig = z.infer<typeof AutomaticEnrichmentSchema>;

/**
 * Auto-tagging and allergy detection keep the effective enabledness of the settings
 * they replace. Auto-categorization, nutrition estimation, and Recipe Provenance are
 * newly automatic, so they stay off until an administrator opts in — an upgrade must
 * not silently spend AI.
 */
export const DEFAULT_AUTOMATIC_ENRICHMENT: AutomaticEnrichmentConfig = {
  autoTagging: false,
  allergyDetection: true,
  autoCategorization: false,
  nutritionEstimation: false,
  recipeProvenance: false,
  ingredientLinking: false,
  imageGeneration: false,
};

/**
 * What AI does to a newly minted food, each off until an administrator opts in: clean it up
 * (merge, parent, Plain Name), fill its missing nutrition and conversions, draw its missing icon.
 */
export const AutomaticIngredientsSchema = z.object({
  cleanUp: z.boolean(),
  nutrition: z.boolean(),
  conversions: z.boolean(),
  icon: z.boolean(),
});

export type AutomaticIngredientsConfig = z.infer<typeof AutomaticIngredientsSchema>;

export const DEFAULT_AUTOMATIC_INGREDIENTS: AutomaticIngredientsConfig = {
  cleanUp: false,
  nutrition: false,
  conversions: false,
  icon: false,
};

export const DEFAULT_TAG_STRATEGY: TagStrategy = "predefined";

/** Restrictive by default: an administrator opts in to letting AI mint Cuisines. */
export const DEFAULT_CUISINE_STRATEGY: CuisineStrategy = "existing";

/** How long an AI request may run when the AI block stores no timeout. */
export const DEFAULT_AI_TIMEOUT_MS = 300_000;

export const AIConfigInputSchema = z.object({
  enabled: z.boolean(),
  provider: AIProviderSchema,
  // Blank is read as none: the environment may have seeded one.
  endpoint: z
    .string()
    .transform((typed) => typed.trim() || undefined)
    .pipe(z.url("Endpoint must be a valid URL").optional())
    .optional(),
  // Blank is read as it is stored: {@link missingAISetting} says it is missing.
  model: z.string(),
  visionModel: z.string().optional(), // Optional: separate model for vision/image tasks
  apiKey: z.string().optional(),
  temperature: z.number().min(0).max(2),
  maxTokens: z.number().int().positive(),
  timeoutMs: z.number().int().positive().optional().default(DEFAULT_AI_TIMEOUT_MS),
  alwaysUseAI: z.boolean().default(false),
  tagStrategy: TagStrategySchema.optional(),
  cuisineStrategy: CuisineStrategySchema.optional(),
  automaticEnrichment: AutomaticEnrichmentSchema.partial().optional(),
  automaticIngredients: AutomaticIngredientsSchema.partial().optional(),
});

/**
 * The canonical AI configuration contract: every setting a stored config
 * leaves out takes its default.
 */
export const AIConfigSchema = AIConfigInputSchema.transform(
  ({ tagStrategy, cuisineStrategy, automaticEnrichment, automaticIngredients, ...rest }) => {
    return {
      ...rest,
      tagStrategy: tagStrategy ?? DEFAULT_TAG_STRATEGY,
      cuisineStrategy: cuisineStrategy ?? DEFAULT_CUISINE_STRATEGY,
      automaticEnrichment: {
        autoTagging: automaticEnrichment?.autoTagging ?? DEFAULT_AUTOMATIC_ENRICHMENT.autoTagging,
        allergyDetection:
          automaticEnrichment?.allergyDetection ?? DEFAULT_AUTOMATIC_ENRICHMENT.allergyDetection,
        autoCategorization:
          automaticEnrichment?.autoCategorization ??
          DEFAULT_AUTOMATIC_ENRICHMENT.autoCategorization,
        nutritionEstimation:
          automaticEnrichment?.nutritionEstimation ??
          DEFAULT_AUTOMATIC_ENRICHMENT.nutritionEstimation,
        recipeProvenance:
          automaticEnrichment?.recipeProvenance ?? DEFAULT_AUTOMATIC_ENRICHMENT.recipeProvenance,
        ingredientLinking:
          automaticEnrichment?.ingredientLinking ?? DEFAULT_AUTOMATIC_ENRICHMENT.ingredientLinking,
        imageGeneration:
          automaticEnrichment?.imageGeneration ?? DEFAULT_AUTOMATIC_ENRICHMENT.imageGeneration,
      },
      automaticIngredients: { ...DEFAULT_AUTOMATIC_INGREDIENTS, ...automaticIngredients },
    };
  }
);

export type AIConfig = z.output<typeof AIConfigSchema>;
export type AIConfigInput = z.input<typeof AIConfigSchema>;

/** Providers reached by URL. Azure's is its resource's, without which the SDK has no address. */
export const AI_PROVIDERS_NEED_ENDPOINT = [
  "azure",
  "ollama",
  "lm-studio",
  "generic-openai",
] as const satisfies readonly AIProvider[];

export function aiProviderNeedsEndpoint(provider: AIProvider): boolean {
  return (AI_PROVIDERS_NEED_ENDPOINT as readonly string[]).includes(provider);
}

/** Every provider but a self-hosted one is a cloud API reached by key. */
export function aiProviderNeedsKey(provider: AIProvider): boolean {
  return provider === "azure" || !aiProviderNeedsEndpoint(provider);
}

/** What a block still lacks before it can serve a request. */
export type MissingSetting = "apiKey" | "endpoint" | "model" | "aiProvider";

type AISettings = { provider: AIProvider; endpoint?: string; apiKey?: string; model?: string };

/**
 * The one rule for the AI block. The server refuses what it calls missing and the admin rows say
 * it, so no caller decides on its own; likewise the two below for the other blocks.
 */
export function missingAISetting(config: AISettings): MissingSetting | null {
  if (aiProviderNeedsKey(config.provider) && !config.apiKey) return "apiKey";
  if (aiProviderNeedsEndpoint(config.provider) && !config.endpoint?.trim()) return "endpoint";

  return config.model?.trim() ? null : "model";
}

/** AI is on and lacks nothing: a request can be answered. */
export function isAIConfigValid(
  config: (AISettings & { enabled: boolean }) | null | undefined
): boolean {
  return !!config?.enabled && missingAISetting(config) === null;
}

// ============================================================================
// Transcription Configuration Schema
// ============================================================================

export const TranscriptionProviderSchema = z.enum([
  "openai",
  "groq",
  "mistral",
  "azure",
  "generic-openai",
  "ollama",
  "disabled",
]);

export type TranscriptionProvider = z.infer<typeof TranscriptionProviderSchema>;

/** All enabled (non-disabled) transcription providers. */
export const TRANSCRIPTION_PROVIDERS_ENABLED = [
  "openai",
  "groq",
  "mistral",
  "azure",
  "generic-openai",
  "ollama",
] as const satisfies readonly TranscriptionProvider[];

/** Cloud providers that require an API key. */
export const TRANSCRIPTION_PROVIDERS_CLOUD = [
  "openai",
  "groq",
  "mistral",
  "azure",
] as const satisfies readonly TranscriptionProvider[];

/** Providers that require an endpoint URL. */
export const TRANSCRIPTION_PROVIDERS_NEED_ENDPOINT = [
  "generic-openai",
  "azure",
  "ollama",
] as const satisfies readonly TranscriptionProvider[];

/** Providers that support dynamic model listing. */
export const TRANSCRIPTION_PROVIDERS_WITH_MODEL_LISTING = [
  "openai",
  "groq",
  "mistral",
  "generic-openai",
  "ollama",
] as const satisfies readonly TranscriptionProvider[];

/** Check if provider is a cloud provider (requires API key). */
export function isCloudTranscriptionProvider(provider: TranscriptionProvider): boolean {
  return (TRANSCRIPTION_PROVIDERS_CLOUD as readonly string[]).includes(provider);
}

/** Check if provider needs an endpoint URL. */
export function transcriptionProviderNeedsEndpoint(provider: TranscriptionProvider): boolean {
  return (TRANSCRIPTION_PROVIDERS_NEED_ENDPOINT as readonly string[]).includes(provider);
}

/** Check if provider supports dynamic model listing. */
export function transcriptionProviderSupportsModelListing(
  provider: TranscriptionProvider
): boolean {
  return (TRANSCRIPTION_PROVIDERS_WITH_MODEL_LISTING as readonly string[]).includes(provider);
}

/** Transcription's own block, for a video's speech and a spoken phrase alike. */
export const TranscriptionConfigSchema = z.object({
  provider: TranscriptionProviderSchema,
  endpoint: z.url("Endpoint must be a valid URL").optional(),
  apiKey: z.string().optional(),
  model: z.string().optional(),
});

export type TranscriptionConfig = z.infer<typeof TranscriptionConfigSchema>;

// ============================================================================
// Video Configuration Schema
// ============================================================================

/**
 * yt-dlp release Norish ships against.
 *
 * The single source for the `YT_DLP_VERSION` default, which is what a
 * development server downloads on its first import. The Docker image installs
 * the release pinned in apps/parser-api/pyproject.toml's `yt-dlp` group, which
 * must be moved with it; a repo-invariant test pins the two together.
 *
 * It is not what the admin screen shows. That is a report of the binary the
 * server is actually running, asked of the binary - quoting this constant there
 * is how the UI came to name a release the server had not used for two
 * upgrades.
 *
 * Sites that break as a site changes (Instagram most of all) are fixed in yt-dlp
 * releases, so this trails the newest release rather than leading it.
 */
export const DEFAULT_YT_DLP_VERSION = "2026.12.12";

/** Bytes. A default, so the boot backfill can fill a block saved before the field existed. */
export const DEFAULT_MAX_VIDEO_FILE_SIZE = 100 * 1024 * 1024;

export const VideoConfigSchema = z.object({
  enabled: z.boolean(),
  maxLengthSeconds: z.number().int().positive(),
  maxVideoFileSize: z.number().int().positive().default(DEFAULT_MAX_VIDEO_FILE_SIZE),
  /** Whether AI picks the recipe's image from the video's frames. */
  selectThumbnail: z.boolean().default(true),
  ytDlpProxy: z.string().optional(),
});

export type VideoConfig = z.infer<typeof VideoConfigSchema>;

/** Video imports run only with AI on too. */
export function areVideoImportsOn(
  ai: { enabled?: boolean } | null | undefined,
  video: { enabled?: boolean } | null | undefined
): boolean {
  return !!ai?.enabled && !!video?.enabled;
}

// ============================================================================
// Page Renderers (ADR-0019)
// ============================================================================

/** The browser services tried, in this order, for a page a plain fetch cannot read. */
export const PageRenderersConfigSchema = z.object({
  obscura: z
    .object({
      enabled: z.boolean(),
      endpoint: z.string().trim(),
      cdpToken: z.string().optional(),
    })
    .refine((obscura) => !obscura.enabled || obscura.endpoint !== "", {
      message: "Endpoint is required",
      path: ["endpoint"],
    }),
  /** Any Chromium with a CDP endpoint; a hosted browser's token may ride in its query string. */
  chromium: z
    .object({
      enabled: z.boolean(),
      endpoint: z.string().trim(),
    })
    .refine((chromium) => !chromium.enabled || chromium.endpoint !== "", {
      message: "Endpoint is required",
      path: ["endpoint"],
    })
    .default({ enabled: false, endpoint: "" }),
  solver: z
    .object({
      enabled: z.boolean(),
      endpoint: z.url("Endpoint must be a valid URL").optional(),
    })
    .refine((solver) => !solver.enabled || solver.endpoint !== undefined, {
      message: "Endpoint is required",
      path: ["endpoint"],
    }),
  allowPrivateAddresses: z.boolean(),
  navigationTimeoutMs: z.number().int().positive(),
});

export type PageRenderersConfig = z.infer<typeof PageRenderersConfigSchema>;

// ============================================================================
// Image Generation Configuration Schema
// ============================================================================

/**
 * Providers whose installed AI SDK package exposes an image model, plus
 * `disabled` (ADR-0024). Anthropic, Mistral, DeepSeek, Groq and Perplexity
 * expose none, which is why Image Generation reads its own provider block
 * rather than the server's. Ollama joined when the AI SDK line moved to 7:
 * `ai-sdk-ollama` 4 exposes an image model for Ollama's experimental image
 * models. This is a fact about the installed provider packages, not about any
 * model — re-check it when the AI SDK line moves.
 */
export const ImageGenerationProviderSchema = z.enum([
  "openai",
  "google",
  "azure",
  "ollama",
  "lm-studio",
  "generic-openai",
  "disabled",
]);

export type ImageGenerationProvider = z.infer<typeof ImageGenerationProviderSchema>;

/** All enabled (non-disabled) image generation providers. */
export const IMAGE_GENERATION_PROVIDERS_ENABLED = [
  "openai",
  "google",
  "azure",
  "ollama",
  "lm-studio",
  "generic-openai",
] as const satisfies readonly ImageGenerationProvider[];

/** Cloud providers that require an API key. */
export const IMAGE_GENERATION_PROVIDERS_CLOUD = [
  "openai",
  "google",
  "azure",
] as const satisfies readonly ImageGenerationProvider[];

/** Providers that require an endpoint URL. */
export const IMAGE_GENERATION_PROVIDERS_NEED_ENDPOINT = [
  "azure",
  "ollama",
  "lm-studio",
  "generic-openai",
] as const satisfies readonly ImageGenerationProvider[];

/** Check if provider is a cloud provider (requires API key). */
export function isCloudImageGenerationProvider(provider: ImageGenerationProvider): boolean {
  return (IMAGE_GENERATION_PROVIDERS_CLOUD as readonly string[]).includes(provider);
}

/** Check if provider needs an endpoint URL. */
export function imageGenerationProviderNeedsEndpoint(provider: ImageGenerationProvider): boolean {
  return (IMAGE_GENERATION_PROVIDERS_NEED_ENDPOINT as readonly string[]).includes(provider);
}

/**
 * The Image Generation block: its own provider, model, endpoint and key,
 * following transcription's shape (ADR-0024). Deliberately no timeout — the
 * existing AI timeout governs every model request (ADR-0015). Ships
 * unconfigured: no stored row means no image provider.
 */
export const ImageGenerationConfigSchema = z.object({
  provider: ImageGenerationProviderSchema,
  model: z.string().optional(),
  endpoint: z.url("Endpoint must be a valid URL").optional(),
  apiKey: z.string().optional(),
});

export type ImageGenerationConfig = z.infer<typeof ImageGenerationConfigSchema>;

type AIProviderSettings = { provider: string; endpoint?: string; apiKey?: string };

/**
 * The endpoint and key an image or transcription request runs with: the block's own, else the AI
 * configuration's when the provider matches, as another provider would refuse them.
 */
export function resolveProviderSettings(
  config: AIProviderSettings,
  aiConfig: AIProviderSettings | null | undefined
): { endpoint?: string; apiKey?: string } {
  const providerMatches = aiConfig?.provider === config.provider;

  return {
    endpoint: config.endpoint?.trim() || (providerMatches ? aiConfig?.endpoint?.trim() : undefined),
    // Ollama's requests carry no key, whatever is stored.
    apiKey:
      config.provider === "ollama"
        ? undefined
        : config.apiKey || (providerMatches ? aiConfig?.apiKey : undefined),
  };
}

/** Whether a transcription provider is set and lacks nothing. */
export function isTranscriptionConfigValid(
  config: TranscriptionConfig | null | undefined,
  aiConfig: AIProviderSettings | null | undefined
): boolean {
  if (!config || config.provider === "disabled") return false;

  return missingTranscriptionSetting(config, aiConfig) === null;
}

/** Whether an Image Generation provider is set and lacks nothing, AI included. */
export function isImageGenerationConfigValid(
  imageConfig: ImageGenerationConfig | null | undefined,
  aiConfig: Parameters<typeof isAIConfigValid>[0]
): boolean {
  if (!imageConfig || imageConfig.provider === "disabled") return false;

  return missingImageGenerationSetting(imageConfig, aiConfig) === null;
}

/** As {@link missingAISetting}, for a transcription block that is not disabled. */
export function missingTranscriptionSetting(
  config: TranscriptionConfig,
  aiConfig: AIProviderSettings | null | undefined
): MissingSetting | null {
  const { endpoint, apiKey } = resolveProviderSettings(config, aiConfig);
  // Ollama without a URL is asked on the server itself, as it always was.
  const needsEndpoint =
    config.provider !== "ollama" && transcriptionProviderNeedsEndpoint(config.provider);

  if (isCloudTranscriptionProvider(config.provider) && !apiKey) return "apiKey";
  if (needsEndpoint && !endpoint) return "endpoint";
  // A blank model runs as whisper-1, which only these two can serve.
  if (config.provider === "openai" || config.provider === "generic-openai") return null;

  return config.model?.trim() ? null : "model";
}

/** As {@link missingAISetting}, for an Image Generation block that is not disabled: only an AI
 * provider that can answer lets it draw. */
export function missingImageGenerationSetting(
  config: ImageGenerationConfig,
  aiConfig: Parameters<typeof isAIConfigValid>[0]
): MissingSetting | null {
  return isAIConfigValid(aiConfig) ? missingImageProviderSetting(config, aiConfig) : "aiProvider";
}

/** What the Image Generation block itself lacks, whether or not AI is on. */
export function missingImageProviderSetting(
  config: ImageGenerationConfig,
  aiConfig: AIProviderSettings | null | undefined
): MissingSetting | null {
  const { endpoint, apiKey } = resolveProviderSettings(config, aiConfig);

  if (isCloudImageGenerationProvider(config.provider) && !apiKey) return "apiKey";
  if (imageGenerationProviderNeedsEndpoint(config.provider) && !endpoint) return "endpoint";

  return config.model?.trim() ? null : "model";
}

// ============================================================================
// Decision Model Configuration Schema (ADR-0035)
// ============================================================================

/**
 * The providers that can answer a Decision, plus `disabled`. One real member
 * on purpose: Vercel's AI Gateway also serves Jev, and when that is wanted it
 * is a second member and a base URL, not a redesign. The enum exists so the
 * admin form reads like its two sibling blocks and so `disabled` is a stored
 * fact rather than an absent key.
 */
export const DecisionProviderSchema = z.enum(["typesafe", "disabled"]);

export type DecisionProvider = z.infer<typeof DecisionProviderSchema>;

/**
 * What the Decision Model does for a household, each an administrator's
 * choice from one list. Import triage is deliberately not here: it serves
 * Norish's own import algorithm and is not a household preference.
 */
export const DecisionUseSchema = z.enum([
  "autoCategorization",
  "autoTagging",
  "allergyDetection",
  "recipeProvenance",
  "groceryLinking",
  "ingredientResolution",
  "validateEnrichments",
]);

export type DecisionUse = z.infer<typeof DecisionUseSchema>;

/** Every use, in the order the form lists them — and the default selection. */
export const DECISION_USES: readonly DecisionUse[] = DecisionUseSchema.options;

/** `jev-latest` follows TypeSafe's newest release. */
export const DEFAULT_DECISION_MODEL = "jev-latest";

/** TypeSafe's base URL; overridable for a proxy or gateway. */
export const DEFAULT_DECISION_ENDPOINT = "https://api.typesafe.ai/v1";

/**
 * The Decision Model block: its own provider, key, model and endpoint,
 * following the Image Generation shape (ADR-0024, ADR-0035), plus the list
 * of uses an administrator has selected. No fallback to the AI
 * configuration's key — the provider never matches — and no timeout, because
 * the one AI timeout governs a Decision (ADR-0015). Ships unconfigured: no
 * stored row means no Decision Model.
 *
 * `uses` absent means every use, so a block stored before a use existed gains
 * it, and a use added in a later release is on for everyone until an
 * administrator deselects it.
 */
export const DecisionConfigSchema = z.object({
  provider: DecisionProviderSchema,
  apiKey: z.string().optional(),
  model: z.string().optional(),
  endpoint: z.url("Endpoint must be a valid URL").optional(),
  uses: z.array(DecisionUseSchema).optional(),
});

export type DecisionConfig = z.infer<typeof DecisionConfigSchema>;

/**
 * The settings one Decision runs with: the stored values with the model and
 * endpoint defaults filled in. Blank strings count as unset.
 */
export function resolveDecisionSettings(
  config: Pick<DecisionConfig, "provider" | "apiKey" | "model" | "endpoint">
): { provider: DecisionProvider; apiKey?: string; model: string; endpoint: string } {
  return {
    provider: config.provider,
    apiKey: config.apiKey || undefined,
    model: config.model?.trim() || DEFAULT_DECISION_MODEL,
    endpoint: config.endpoint?.trim() || DEFAULT_DECISION_ENDPOINT,
  };
}

/**
 * Whether the stored Decision block can serve a request at all: a provider is
 * selected and the key it needs is present. One definition, shared by the
 * loader's one-question getters, the runtime's configuration error and the
 * admin form.
 */
export function isDecisionConfigValid(
  config: DecisionConfig | null | undefined
): config is ConfiguredDecisionConfig {
  if (!config || config.provider === "disabled") return false;

  return !!config.apiKey;
}

/** A Decision block that can serve a request: a real provider and its key. */
export type ConfiguredDecisionConfig = DecisionConfig & {
  provider: Exclude<DecisionProvider, "disabled">;
  apiKey: string;
};

/**
 * The `uses` list to store for a selection: `undefined` when every use is
 * selected, so a saved block keeps meaning "every use" and a use added in a
 * later release is on for it, exactly as for a block that never stored a
 * list; the selection itself otherwise.
 */
export function selectedDecisionUses(selected: readonly DecisionUse[]): DecisionUse[] | undefined {
  const chosen = new Set(selected);

  if (DECISION_USES.every((use) => chosen.has(use))) return undefined;

  return DECISION_USES.filter((use) => chosen.has(use));
}

/**
 * Whether a stored (and valid) block has this use selected. A block with no
 * `uses` list means every use.
 */
export function isDecisionUseSelected(
  config: DecisionConfig | null | undefined,
  use: DecisionUse
): boolean {
  if (!isDecisionConfigValid(config)) return false;

  return config.uses === undefined || config.uses.includes(use);
}

// ============================================================================
// Scheduler Configuration Schema
// ============================================================================

export const SchedulerCleanupMonthsSchema = z.number().int().min(1).max(24);

// ============================================================================
// Job Retention Schema (BullMQ removeOnComplete/removeOnFail)
// ============================================================================

export const JobRetentionConfigSchema = z.object({
  keepCompleted: z.number().int().min(10).max(5000).default(100),
  keepFailed: z.number().int().min(10).max(5000).default(100),
  maxAgeDays: z.number().int().min(1).max(90).default(7),
});

export type JobRetentionConfig = z.infer<typeof JobRetentionConfigSchema>;

export const DEFAULT_JOB_RETENTION: JobRetentionConfig = {
  keepCompleted: 100,
  keepFailed: 100,
  maxAgeDays: 7,
};

// ============================================================================
// Recipe Permission Policy Schema
// ============================================================================

/** Who outside a recipe's household may act on it: Everyone, or the Household alone (ADR-0041). */
const PermissionLevelSchema = z.enum(["everyone", "household"]);

export type PermissionLevel = z.infer<typeof PermissionLevelSchema>;

/** Whether `level` reaches further than `than`. */
function isWiderLevel(level: PermissionLevel, than: PermissionLevel): boolean {
  return level === "everyone" && than === "household";
}

type PolicyLevels = { view: PermissionLevel; edit: PermissionLevel; delete: PermissionLevel };

/** `policy` with edit and delete narrowed to view where they reach further, as 0091 left them. */
export function withinView<P extends PolicyLevels>(policy: P): P {
  const narrowed = (level: PermissionLevel) =>
    isWiderLevel(level, policy.view) ? policy.view : level;

  return { ...policy, edit: narrowed(policy.edit), delete: narrowed(policy.delete) };
}

/** View, edit and delete; nobody may edit or delete what they cannot view. */
export const RecipePermissionPolicySchema = z
  .object({
    view: PermissionLevelSchema.default("everyone"),
    edit: PermissionLevelSchema.default("household"),
    delete: PermissionLevelSchema.default("household"),
  })
  .refine(
    (policy) => {
      const kept = withinView(policy);

      return kept.edit === policy.edit && kept.delete === policy.delete;
    },
    { message: "Edit and delete cannot reach further than view" }
  );

export type RecipePermissionPolicy = z.infer<typeof RecipePermissionPolicySchema>;

export const DEFAULT_RECIPE_PERMISSION_POLICY: RecipePermissionPolicy = {
  view: "everyone",
  edit: "household",
  delete: "household",
};

/** What a reader does to a recipe or cookbook. `use` is view without Household Shares: what the
 * reader's own data may point at (favourite, rate, plan, file, link). */
export type PolicyAction = keyof RecipePermissionPolicy | "use";

/** Whose recipes and cookbooks a reader reaches with `action`: every household's (null) or those
 * listed. Only view reaches `sharers`, with a live recipe share to the reader's (ADR-0045). */
export function policyReach(
  policy: RecipePermissionPolicy,
  action: PolicyAction,
  readerHouseholdId: string,
  sharers: readonly string[] = []
): string[] | null {
  if (policy[action === "use" ? "view" : action] === "everyone") return null;

  return action === "view" ? [readerHouseholdId, ...sharers] : [readerHouseholdId];
}

/** Whether a live recipe Household Share widens view: always, except under the Everyone policy,
 * where every household's recipes show already and a share's recipes setting is inert (ADR-0045). */
export function recipeSharesWiden(policy: RecipePermissionPolicy): boolean {
  return policy.view !== "everyone";
}

/** Whether a reader in `readerHouseholdId` may act on a recipe or cookbook of `rowHouseholdId`. */
export function policyAllows(
  policy: RecipePermissionPolicy,
  action: PolicyAction,
  readerHouseholdId: string,
  rowHouseholdId: string,
  sharers: readonly string[] = []
): boolean {
  const reach = policyReach(policy, action, readerHouseholdId, sharers);

  return reach === null || reach.includes(rowHouseholdId);
}

/**
 * Where the ingredient catalogue seed stands (ADR-0038): the validators of
 * the last file applied, so the nightly fetch asks only for a newer one, and
 * whether existing Ingredients have been merged into the seed — a pass that
 * runs once. Written by the seed task alone.
 */
export const IngredientSeedStateSchema = z.object({
  etag: z.string().nullable().default(null),
  lastModified: z.string().nullable().default(null),
  appliedAt: z.string().nullable().default(null),
  entries: z.number().int().default(0),
  mergedExisting: z.boolean().default(false),
  /** The resolver's `RUNG_VERSION` the last pass over undecided mints ran under. */
  rungVersion: z.number().int().default(0),
  /** The version of Ingredient Nutrition's source table last applied (ADR-0039). */
  nutritionVersion: z.string().nullable().default(null),
  /** The first-start cleanup's `CLEANUP_VERSION` last run (ADR-0037). */
  cleanupVersion: z.number().int().default(0),
  /** The seed's `SEED_CORRECTIONS_VERSION` last made on the seeded foods. */
  correctionsVersion: z.number().int().default(0),
  /** The junk pile seed's version last put on the pile (`JUNK_SEED`). */
  junkSeedVersion: z.number().int().default(0),
  /** The upgrades from older releases last run (`UPGRADES_VERSION`, startup/upgrades). */
  upgradesVersion: z.number().int().default(0),
});

export type IngredientSeedState = z.infer<typeof IngredientSeedStateSchema>;

// ============================================================================
// Server Config Entry Schema (for database rows)
// ============================================================================

export const ServerConfigEntrySchema = z.object({
  id: z.uuid(),
  key: z.string(),
  value: z.any().nullable(),
  valueEnc: z.string().nullable(),
  isSensitive: z.boolean(),
  updatedBy: z.uuid().nullable(),
  version: z.number(),
  updatedAt: z.date(),
  createdAt: z.date(),
});

export type ServerConfigEntry = z.infer<typeof ServerConfigEntrySchema>;

// ============================================================================
// Config Key Metadata (for UI display)
// ============================================================================

export const ServerConfigMetadataSchema = z.object({
  key: z.string(),
  updatedAt: z.date(),
  updatedBy: z.uuid().nullable(),
  hasSensitiveData: z.boolean(),
});

export type ServerConfigMetadata = z.infer<typeof ServerConfigMetadataSchema>;

// ============================================================================
// User Server Role Schema
// ============================================================================

export const UserServerRoleSchema = z.object({
  isOwner: z.boolean(),
  isAdmin: z.boolean(),
});

export type UserServerRole = z.infer<typeof UserServerRoleSchema>;

// ============================================================================
// Validation helpers
// ============================================================================

/**
 * Get the appropriate Zod schema for a given config key
 */
export function getSchemaForConfigKey(key: ServerConfigKey): z.ZodType {
  switch (key) {
    case ServerConfigKeys.REGISTRATION_ENABLED:
    case ServerConfigKeys.BARCODE_LOOKUP_ENABLED:
      return z.boolean();
    case ServerConfigKeys.AUTH_PROVIDER_OIDC:
      return AuthProviderOIDCSchema;
    case ServerConfigKeys.AUTH_PROVIDER_GITHUB:
      return AuthProviderGitHubSchema;
    case ServerConfigKeys.AUTH_PROVIDER_GOOGLE:
      return AuthProviderGoogleSchema;
    case ServerConfigKeys.UNITS:
      return UnitsConfigSchema;
    case ServerConfigKeys.CONTENT_INDICATORS:
      return ContentIndicatorsSchema;
    case ServerConfigKeys.RECURRENCE_CONFIG:
      return RecurrenceConfigSchema;
    case ServerConfigKeys.AI_CONFIG:
      return AIConfigSchema;
    case ServerConfigKeys.VIDEO_CONFIG:
      return VideoConfigSchema;
    case ServerConfigKeys.TRANSCRIPTION_CONFIG:
      return TranscriptionConfigSchema;
    case ServerConfigKeys.IMAGE_GENERATION_CONFIG:
      return ImageGenerationConfigSchema;
    case ServerConfigKeys.DECISION_CONFIG:
      return DecisionConfigSchema;
    case ServerConfigKeys.SCHEDULER_CLEANUP_MONTHS:
      return SchedulerCleanupMonthsSchema;
    case ServerConfigKeys.JOB_RETENTION:
      return JobRetentionConfigSchema;
    case ServerConfigKeys.RECIPE_PERMISSION_POLICY:
      return RecipePermissionPolicySchema;
    case ServerConfigKeys.INGREDIENT_SEED_STATE:
      return IngredientSeedStateSchema;
    case ServerConfigKeys.PROMPTS:
      return PromptsConfigSchema;
    case ServerConfigKeys.LOCALE_CONFIG:
      return I18nLocaleConfigSchema;
    case ServerConfigKeys.TIMER_KEYWORDS:
      return TimerKeywordsSchema;
    case ServerConfigKeys.INGREDIENT_WORDS:
      return IngredientWordsConfigSchema;
    case ServerConfigKeys.PAGE_RENDERERS:
      return PageRenderersConfigSchema;
    case ServerConfigKeys.MASTER_KEY_FINGERPRINT:
      return z.string().regex(/^[0-9a-f]{64}$/);
    default:
      return z.any();
  }
}

/**
 * Normalize config values through key-specific migrations and the current schema.
 */
export function normalizeConfigValue(
  key: ServerConfigKey,
  value: unknown
): { success: true; data: unknown } | { success: false; error: z.ZodError } {
  const schema = getSchemaForConfigKey(key);

  return schema.safeParse(value);
}

/**
 * Validate config value against its schema
 */
export function validateConfigValue(
  key: ServerConfigKey,
  value: unknown
): { success: true; data: unknown } | { success: false; error: z.ZodError } {
  return normalizeConfigValue(key, value);
}

/**
 * Keys that contain sensitive data requiring encryption
 */
export const SENSITIVE_CONFIG_KEYS: ServerConfigKey[] = [
  ServerConfigKeys.AUTH_PROVIDER_OIDC,
  ServerConfigKeys.AUTH_PROVIDER_GITHUB,
  ServerConfigKeys.AUTH_PROVIDER_GOOGLE,
  ServerConfigKeys.AI_CONFIG,
  ServerConfigKeys.VIDEO_CONFIG,
  ServerConfigKeys.TRANSCRIPTION_CONFIG,
  ServerConfigKeys.IMAGE_GENERATION_CONFIG,
  ServerConfigKeys.DECISION_CONFIG,
  ServerConfigKeys.PAGE_RENDERERS,
];

/**
 * Keys that require server restart after change
 */
export const RESTART_REQUIRED_KEYS: ServerConfigKey[] = [
  ServerConfigKeys.AUTH_PROVIDER_OIDC,
  ServerConfigKeys.AUTH_PROVIDER_GITHUB,
  ServerConfigKeys.AUTH_PROVIDER_GOOGLE,
  // Retention is read once at queue initialization
  ServerConfigKeys.JOB_RETENTION,
];
