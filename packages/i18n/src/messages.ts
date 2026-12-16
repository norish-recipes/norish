import type { LocaleCatalogCode } from "./locales";

export const I18N_MESSAGE_SECTIONS = [
  "common",
  "recipes",
  "groceries",
  "calendar",
  "settings",
  "navbar",
  "auth",
] as const;

type MessageSection = (typeof I18N_MESSAGE_SECTIONS)[number];
type MessageLoader = () => Promise<{ default: Record<string, unknown> }>;

const MESSAGE_LOADERS: Record<LocaleCatalogCode, Partial<Record<MessageSection, MessageLoader>>> = {
  en: {
    common: () => import("./messages/en/common.json"),
    recipes: () => import("./messages/en/recipes.json"),
    groceries: () => import("./messages/en/groceries.json"),
    calendar: () => import("./messages/en/calendar.json"),
    settings: () => import("./messages/en/settings.json"),
    navbar: () => import("./messages/en/navbar.json"),
    auth: () => import("./messages/en/auth.json"),
  },
  fr: {
    common: () => import("./messages/fr/common.json"),
    recipes: () => import("./messages/fr/recipes.json"),
    groceries: () => import("./messages/fr/groceries.json"),
    calendar: () => import("./messages/fr/calendar.json"),
    settings: () => import("./messages/fr/settings.json"),
    navbar: () => import("./messages/fr/navbar.json"),
    auth: () => import("./messages/fr/auth.json"),
  },
  es: {
    common: () => import("./messages/es/common.json"),
    recipes: () => import("./messages/es/recipes.json"),
    groceries: () => import("./messages/es/groceries.json"),
    calendar: () => import("./messages/es/calendar.json"),
    settings: () => import("./messages/es/settings.json"),
    navbar: () => import("./messages/es/navbar.json"),
    auth: () => import("./messages/es/auth.json"),
  },
  "de-formal": {
    common: () => import("./messages/de-formal/common.json"),
    recipes: () => import("./messages/de-formal/recipes.json"),
    groceries: () => import("./messages/de-formal/groceries.json"),
    calendar: () => import("./messages/de-formal/calendar.json"),
    settings: () => import("./messages/de-formal/settings.json"),
    navbar: () => import("./messages/de-formal/navbar.json"),
    auth: () => import("./messages/de-formal/auth.json"),
  },
  "de-informal": {
    common: () => import("./messages/de-informal/common.json"),
    recipes: () => import("./messages/de-informal/recipes.json"),
    groceries: () => import("./messages/de-informal/groceries.json"),
    calendar: () => import("./messages/de-informal/calendar.json"),
    settings: () => import("./messages/de-informal/settings.json"),
    navbar: () => import("./messages/de-informal/navbar.json"),
    auth: () => import("./messages/de-informal/auth.json"),
  },
  nl: {
    common: () => import("./messages/nl/common.json"),
    recipes: () => import("./messages/nl/recipes.json"),
    groceries: () => import("./messages/nl/groceries.json"),
    calendar: () => import("./messages/nl/calendar.json"),
    settings: () => import("./messages/nl/settings.json"),
    navbar: () => import("./messages/nl/navbar.json"),
    auth: () => import("./messages/nl/auth.json"),
  },
  no: {
    common: () => import("./messages/no/common.json"),
    recipes: () => import("./messages/no/recipes.json"),
    groceries: () => import("./messages/no/groceries.json"),
    calendar: () => import("./messages/no/calendar.json"),
    settings: () => import("./messages/no/settings.json"),
    navbar: () => import("./messages/no/navbar.json"),
    auth: () => import("./messages/no/auth.json"),
  },
  ko: {
    common: () => import("./messages/ko/common.json"),
    recipes: () => import("./messages/ko/recipes.json"),
    groceries: () => import("./messages/ko/groceries.json"),
    calendar: () => import("./messages/ko/calendar.json"),
    settings: () => import("./messages/ko/settings.json"),
    navbar: () => import("./messages/ko/navbar.json"),
    auth: () => import("./messages/ko/auth.json"),
  },
  ru: {
    common: () => import("./messages/ru/common.json"),
    recipes: () => import("./messages/ru/recipes.json"),
    groceries: () => import("./messages/ru/groceries.json"),
    calendar: () => import("./messages/ru/calendar.json"),
    settings: () => import("./messages/ru/settings.json"),
    navbar: () => import("./messages/ru/navbar.json"),
    auth: () => import("./messages/ru/auth.json"),
  },
  pl: {
    common: () => import("./messages/pl/common.json"),
    recipes: () => import("./messages/pl/recipes.json"),
    groceries: () => import("./messages/pl/groceries.json"),
    calendar: () => import("./messages/pl/calendar.json"),
    settings: () => import("./messages/pl/settings.json"),
    navbar: () => import("./messages/pl/navbar.json"),
    auth: () => import("./messages/pl/auth.json"),
  },
  da: {
    common: () => import("./messages/da/common.json"),
    recipes: () => import("./messages/da/recipes.json"),
    groceries: () => import("./messages/da/groceries.json"),
    calendar: () => import("./messages/da/calendar.json"),
    settings: () => import("./messages/da/settings.json"),
    navbar: () => import("./messages/da/navbar.json"),
    auth: () => import("./messages/da/auth.json"),
  },
  it: {
    common: () => import("./messages/it/common.json"),
    recipes: () => import("./messages/it/recipes.json"),
    groceries: () => import("./messages/it/groceries.json"),
    calendar: () => import("./messages/it/calendar.json"),
    settings: () => import("./messages/it/settings.json"),
    navbar: () => import("./messages/it/navbar.json"),
    auth: () => import("./messages/it/auth.json"),
  },
  "pt-BR": {
    common: () => import("./messages/pt-BR/common.json"),
    recipes: () => import("./messages/pt-BR/recipes.json"),
    groceries: () => import("./messages/pt-BR/groceries.json"),
    calendar: () => import("./messages/pt-BR/calendar.json"),
    settings: () => import("./messages/pt-BR/settings.json"),
    navbar: () => import("./messages/pt-BR/navbar.json"),
    auth: () => import("./messages/pt-BR/auth.json"),
  },
  bg: {
    common: () => import("./messages/bg/common.json"),
    recipes: () => import("./messages/bg/recipes.json"),
    groceries: () => import("./messages/bg/groceries.json"),
    calendar: () => import("./messages/bg/calendar.json"),
    settings: () => import("./messages/bg/settings.json"),
    navbar: () => import("./messages/bg/navbar.json"),
    auth: () => import("./messages/bg/auth.json"),
  },
  fi: {
    common: () => import("./messages/fi/common.json"),
    recipes: () => import("./messages/fi/recipes.json"),
    groceries: () => import("./messages/fi/groceries.json"),
    calendar: () => import("./messages/fi/calendar.json"),
    settings: () => import("./messages/fi/settings.json"),
    navbar: () => import("./messages/fi/navbar.json"),
    auth: () => import("./messages/fi/auth.json"),
  },
  uk: {
    common: () => import("./messages/uk/common.json"),
    recipes: () => import("./messages/uk/recipes.json"),
    groceries: () => import("./messages/uk/groceries.json"),
    calendar: () => import("./messages/uk/calendar.json"),
    settings: () => import("./messages/uk/settings.json"),
    navbar: () => import("./messages/uk/navbar.json"),
    auth: () => import("./messages/uk/auth.json"),
  },
  sv: {
    common: () => import("./messages/sv/common.json"),
    recipes: () => import("./messages/sv/recipes.json"),
    groceries: () => import("./messages/sv/groceries.json"),
    calendar: () => import("./messages/sv/calendar.json"),
    settings: () => import("./messages/sv/settings.json"),
    navbar: () => import("./messages/sv/navbar.json"),
    auth: () => import("./messages/sv/auth.json"),
  },
  ar: {
    common: () => import("./messages/ar/common.json"),
    recipes: () => import("./messages/ar/recipes.json"),
    groceries: () => import("./messages/ar/groceries.json"),
    calendar: () => import("./messages/ar/calendar.json"),
    settings: () => import("./messages/ar/settings.json"),
    navbar: () => import("./messages/ar/navbar.json"),
    auth: () => import("./messages/ar/auth.json"),
  },
  cs: {
    common: () => import("./messages/cs/common.json"),
    recipes: () => import("./messages/cs/recipes.json"),
    groceries: () => import("./messages/cs/groceries.json"),
    calendar: () => import("./messages/cs/calendar.json"),
    settings: () => import("./messages/cs/settings.json"),
    navbar: () => import("./messages/cs/navbar.json"),
    auth: () => import("./messages/cs/auth.json"),
  },
  he: {
    common: () => import("./messages/he/common.json"),
    recipes: () => import("./messages/he/recipes.json"),
    groceries: () => import("./messages/he/groceries.json"),
    calendar: () => import("./messages/he/calendar.json"),
    settings: () => import("./messages/he/settings.json"),
    navbar: () => import("./messages/he/navbar.json"),
    auth: () => import("./messages/he/auth.json"),
  },
};

/** One section of a locale's catalogue, or null where the catalogue has none. */
export async function loadMessageSection(
  locale: LocaleCatalogCode,
  section: MessageSection
): Promise<Record<string, unknown> | null> {
  const load = MESSAGE_LOADERS[locale]?.[section];

  return load ? (await load()).default : null;
}

export async function loadLocaleMessages(locale: string): Promise<Record<string, unknown>> {
  const messages: Record<string, unknown> = {};
  const localeLoaders = MESSAGE_LOADERS[locale as LocaleCatalogCode] ?? {};

  for (const section of I18N_MESSAGE_SECTIONS) {
    const loadSection = localeLoaders[section];

    if (!loadSection) {
      continue;
    }

    try {
      const sectionMessages = (await loadSection()).default;

      messages[section] = sectionMessages;
    } catch {
      continue;
    }
  }

  return messages;
}
