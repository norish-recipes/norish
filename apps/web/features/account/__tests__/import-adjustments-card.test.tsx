import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { ReactNode } from "react";
import ImportAdjustmentsCard from "@/features/account/components/import-adjustments-card";

import type { UserPreferencesDto } from "@norish/shared/contracts/zod/user";

type Children = { children?: ReactNode };

const mocked = vi.hoisted(() => ({
  preferences: {} as UserPreferencesDto,
  isAIEnabled: true,
  updatePreferences: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@norish/shared-react/reader", () => ({
  useProfileQuery: () => ({ user: { preferences: mocked.preferences } }),
  usePreferencesMutation: () => ({
    updatePreferences: mocked.updatePreferences,
    isUpdatingPreferences: false,
  }),
  usePermissions: (select: (permissions: { isAIEnabled: boolean }) => boolean) =>
    select({ isAIEnabled: mocked.isAIEnabled }),
}));

vi.mock("@heroui/react", () => ({
  Accordion: ({ children }: Children) => <div>{children}</div>,
  Card: Object.assign(({ children }: Children) => <div>{children}</div>, {
    Header: ({ children }: Children) => <div>{children}</div>,
    Content: ({ children }: Children) => <div>{children}</div>,
  }),
  Switch: Object.assign(
    ({
      isSelected,
      isDisabled,
      onChange,
      "aria-label": ariaLabel,
    }: Children & {
      isSelected?: boolean;
      isDisabled?: boolean;
      onChange?: (selected: boolean) => void;
      "aria-label"?: string;
    }) => (
      <button
        aria-label={ariaLabel}
        aria-pressed={isSelected}
        disabled={isDisabled}
        type="button"
        onClick={() => onChange?.(!isSelected)}
      />
    ),
    {
      Control: ({ children }: Children) => <>{children}</>,
      Content: ({ children }: Children) => <>{children}</>,
      Thumb: () => null,
    }
  ),
}));

describe("ImportAdjustmentsCard", () => {
  beforeEach(() => {
    mocked.preferences = { measurementSystem: "metric" };
    mocked.isAIEnabled = true;
    mocked.updatePreferences.mockClear();
  });

  it("offers all three adjustments, each off until chosen", () => {
    render(<ImportAdjustmentsCard />);

    for (const name of ["simplifyTitle.title", "translate.title", "convertUnits.title"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("saves each adjustment as its own preference", () => {
    render(<ImportAdjustmentsCard />);

    fireEvent.click(screen.getByRole("button", { name: "simplifyTitle.title" }));
    fireEvent.click(screen.getByRole("button", { name: "translate.title" }));
    fireEvent.click(screen.getByRole("button", { name: "convertUnits.title" }));

    expect(mocked.updatePreferences.mock.calls).toEqual([
      [{ simplifyImportedTitles: true }],
      [{ translateImports: true }],
      [{ convertImportedUnits: true }],
    ]);
  });

  it("shows the stored choices", () => {
    mocked.preferences = {
      measurementSystem: "us",
      simplifyImportedTitles: true,
      convertImportedUnits: true,
    };

    render(<ImportAdjustmentsCard />);

    expect(screen.getByRole("button", { name: "simplifyTitle.title" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "translate.title" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "convertUnits.title" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("hides the wording adjustments when AI is off, keeping unit conversion", () => {
    mocked.isAIEnabled = false;

    render(<ImportAdjustmentsCard />);

    expect(screen.queryByRole("button", { name: "simplifyTitle.title" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "translate.title" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "convertUnits.title" })).toBeEnabled();
  });

  it("asks for a measurement system before converting units", () => {
    mocked.preferences = { measurementSystem: "off", convertImportedUnits: true };

    render(<ImportAdjustmentsCard />);

    const convert = screen.getByRole("button", { name: "convertUnits.title" });

    expect(convert).toBeDisabled();
    expect(convert).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("convertUnits.needsSystem")).toBeInTheDocument();
  });
});
