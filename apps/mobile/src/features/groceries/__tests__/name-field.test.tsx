// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type FieldProps = { autoCorrect?: boolean; spellCheck?: boolean };

vi.mock("react-native", () => ({
  Pressable: () => null,
  Text: () => null,
  View: () => null,
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("heroui-native", () => ({
  Input: () => null,
  TextField: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useThemeColor: () => [],
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/pill", () => ({ Pill: () => null }));
vi.mock("@/components/sheet-input", () => ({
  SheetInput: ({ autoCorrect, spellCheck }: FieldProps) => (
    <input
      data-autocorrect={String(autoCorrect)}
      data-spellcheck={String(spellCheck)}
      data-testid="field"
    />
  ),
}));
vi.mock("../hooks/use-recurrence-label", () => ({ useRecurrenceLabel: () => () => "" }));

const { NameField } = await import("../components/form-parts");

const props = {
  placeholderId: "p",
  testID: "t",
  value: "",
  onChange: vi.fn(),
  onSubmit: vi.fn(),
};

describe("NameField predictions", () => {
  it("keeps the keyboard's predictions by default", () => {
    render(<NameField {...props} />);

    expect(screen.getByTestId("field").dataset.autocorrect).toBe("true");
    expect(screen.getByTestId("field").dataset.spellcheck).toBe("true");
  });

  it("turns them off only when our names stand in for them", () => {
    render(<NameField {...props} completes />);

    expect(screen.getByTestId("field").dataset.autocorrect).toBe("false");
    expect(screen.getByTestId("field").dataset.spellcheck).toBe("false");
  });
});
