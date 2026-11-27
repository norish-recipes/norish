import { useText } from "@/lib/i18n/use-text";

import type { HouseholdShareView, ShareMessage } from "@norish/shared-react/reader";
import { householdShareFacts } from "@norish/shared-react/reader";

/** A shared message in the reader's language, and a share's facts as one line. */
export function useShareText() {
  const text = useText();
  const say = (message: ShareMessage) => text(message.key, message.values);

  return {
    text,
    say,
    facts: (share: HouseholdShareView) => householdShareFacts(share).map(say).join(" · "),
  };
}
