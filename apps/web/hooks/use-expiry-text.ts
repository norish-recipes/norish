import { useFormatter, useTranslations } from "next-intl";

import { useToday } from "@norish/shared-react/reader";
import { pantryExpiryState } from "@norish/shared/lib/pantry";

/** An Expiry Date in words and colour on the reader's day, so a state is never only a colour. */
export function useExpiryText() {
  const t = useTranslations("groceries.pantry");
  const format = useFormatter();
  const today = useToday();

  return (expiryDate: string) => {
    const state = pantryExpiryState(expiryDate, today);
    const date = format.dateTime(new Date(`${expiryDate}T00:00:00Z`), {
      day: "numeric",
      month: "short",
      year: expiryDate.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
      timeZone: "UTC",
    });
    const text =
      state === "expired"
        ? t("expired", { date })
        : state === "today"
          ? t("expiresToday")
          : state === "tomorrow"
            ? t("expiresTomorrow")
            : t("expiresOn", { date });
    const className =
      state === "expired"
        ? "text-danger"
        : state === "later"
          ? "text-muted"
          : "text-warning-ink font-semibold";

    return { text, className, expired: state === "expired" };
  };
}
