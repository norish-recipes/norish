// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type FieldProps = {
  autoCorrect?: boolean;
  spellCheck?: boolean;
  multiline?: boolean;
  submitBehavior?: string;
};

vi.mock("react-native", () => ({
  Pressable: () => null,
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("heroui-native", () => ({
  cn: () => "",
  Input: () => null,
  TextField: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useThemeColor: () => [],
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/pill", () => ({ Pill: () => null }));
vi.mock("@/components/sheet-input", () => ({
  SHEET_FIELD: "",
  SheetInput: ({ autoCorrect, spellCheck, multiline, submitBehavior }: FieldProps) => (
    <input
      data-multiline={String(multiline ?? false)}
      data-submit={submitBehavior}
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

describe("NameField pasted lines", () => {
  it("grows by its text only where it takes lines", () => {
    const { unmount } = render(<NameField {...props} value="long entry" />);

    expect(screen.queryByText("long entry")).toBeNull();
    unmount();
    render(<NameField {...props} takesLines value="long entry" />);

    expect(screen.getByText("long entry")).toBeTruthy();
  });

  it("is multiline only where it takes lines, Return still submitting", () => {
    const { unmount } = render(<NameField {...props} />);

    expect(screen.getByTestId("field").dataset.multiline).toBe("false");
    unmount();
    render(<NameField {...props} takesLines />);

    expect(screen.getByTestId("field").dataset.multiline).toBe("true");
    expect(screen.getByTestId("field").dataset.submit).toBe("blurAndSubmit");
  });
});
