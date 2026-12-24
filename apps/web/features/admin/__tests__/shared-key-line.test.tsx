import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { SharedKeyLine } from "@/features/admin/components/ai/shared-key-line";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

describe("SharedKeyLine", () => {
  it("offers another key only where there is a field for one", () => {
    const { rerender } = render(<SharedKeyLine label="key" provider="OpenAI" />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(<SharedKeyLine label="key" provider="OpenAI" onUseAnother={vi.fn()} />);

    expect(screen.getByRole("button", { name: "useAnotherKey" })).toBeInTheDocument();
  });
});
