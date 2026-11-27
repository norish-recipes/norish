"use client";

import { useTranslations } from "next-intl";

import type { HouseholdShareView, ShareMessage } from "@norish/shared-react/reader";
import { householdShareFacts } from "@norish/shared-react/reader";

/** A shared message in the reader's language, and a share's facts as one line. */
export function useShareText() {
  const t = useTranslations();
  const text = (message: ShareMessage) => t(message.key, message.values);

  return {
    text,
    facts: (share: HouseholdShareView) => householdShareFacts(share).map(text).join(" · "),
  };
}
