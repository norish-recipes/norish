import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { ArrangeColumns } from "@/features/recipes/components/page/arrange-columns";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: { name?: string }) =>
    values?.name ? `${key} ${values.name}` : key,
}));
vi.mock("@/components/Panel/Panel", () => ({
  PanelPortal: ({ children }: { children: React.ReactNode }) => children,
}));

const renderColumns = (hiddenItems: string[] = []) => {
  const onShow = vi.fn();

  render(
    <ArrangeColumns
      columns={[["ingredients", "nutrition"], ["rating"], []]}
      hiddenItems={hiddenItems}
      pinned={["Summary", "Photo"]}
      onMove={vi.fn()}
      onShow={onShow}
    />
  );

  return onShow;
};

describe("ArrangeColumns", () => {
  it("lists each column's sections in order, with a named handle and switch on every row", () => {
    renderColumns();
    const [left, right] = screen.getAllByTestId("arrange-column");

    expect(
      within(left!)
        .getAllByTestId("arrange-row")
        .map((row) => row.dataset.section)
    ).toEqual(["ingredients", "nutrition"]);
    expect(within(right!).getAllByTestId("arrange-row")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "drag sections.nutrition" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "show sections.nutrition" })).toBeChecked();
  });

  it("keeps a hidden section in its place with its switch off, and reports a toggle", () => {
    const onShow = renderColumns(["nutrition"]);
    const toggle = screen.getByRole("switch", { name: "show sections.nutrition" });

    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);

    expect(onShow).toHaveBeenCalledWith("nutrition", true);
  });
});
