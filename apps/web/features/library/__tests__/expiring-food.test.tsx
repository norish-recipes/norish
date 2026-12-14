/** Why a recipe ranks up, from the entry the server ranked it on. */
import { ExpiringFood } from "@/features/library/components/grid/expiring-food";
import { screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { renderInEnglish } from "../../../__tests__/helpers/pantry-text";

vi.mock("../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-14",
}));
vi.mock("@/hooks/use-unit-formatter", () => ({ useUnitFormatter: () => ({}) }));

const chicken = { name: "chicken", localeNames: { nl: "kip" } };

it.each([
  ["2026-12-14", "Expires today: chicken"],
  ["2026-12-15", "Expires tomorrow: chicken"],
  ["2026-12-18", "Expires Dec 18: chicken"],
])("says when the food expires and which it is, for %s", (expiryDate, text) => {
  renderInEnglish(<ExpiringFood entry={{ ...chicken, expiryDate }} />);

  expect(screen.getByTestId("expiring-food")).toHaveTextContent(text);
});

it("wraps a long name instead of cutting it off, and holds it whole in its title", () => {
  const name = "boneless skinless chicken thighs";

  renderInEnglish(<ExpiringFood entry={{ name, localeNames: {}, expiryDate: "2026-12-15" }} />);

  expect(screen.getByTestId("expiring-food")).not.toHaveClass("truncate");
  expect(screen.getByTitle(`Expires tomorrow: ${name}`)).toBeInTheDocument();
});

it("names the food in the reader's language", () => {
  renderInEnglish(
    <NextIntlClientProvider locale="nl">
      <ExpiringFood entry={{ ...chicken, expiryDate: "2026-12-15" }} />
    </NextIntlClientProvider>
  );

  expect(screen.getByTestId("expiring-food")).toHaveTextContent(/: kip$/);
});
