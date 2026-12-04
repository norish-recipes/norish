import { PlannedForHeading } from "@/features/recipes/components/share/planned-for-heading";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";

describe("a planned recipe's day and slot", () => {
  it("names the day the plan holds, whatever the reader's time zone", () => {
    render(
      <NextIntlClientProvider
        locale="en-GB"
        messages={{ common: { slots: { dinner: "Dinner" } } }}
        timeZone="Pacific/Kiritimati"
      >
        <PlannedForHeading place={{ date: "2026-11-30", slot: "Dinner" }} />
      </NextIntlClientProvider>
    );

    expect(screen.getByTestId("shared-planned-for").textContent).toBe(
      "Monday 30 November · Dinner"
    );
  });
});
