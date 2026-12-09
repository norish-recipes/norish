import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { ClampedText } from "@/features/recipes/components/read-only/clamped-text";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

/** The text's full height; clamped, the body is at most 60 px tall. */
let fullHeight = 100;

beforeEach(() => {
  fullHeight = 100;
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(() => fullHeight);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (
    this: HTMLElement
  ) {
    return this.classList.contains("line-clamp-3") ? Math.min(fullHeight, 60) : fullHeight;
  });
});
afterEach(() => vi.restoreAllMocks());

const clamped = (text: string) => (
  <ClampedText clampClass="line-clamp-3">
    <p>{text}</p>
  </ClampedText>
);

describe("ClampedText", () => {
  it("offers Show more for a text past the clamp, and Show less once open", () => {
    render(clamped("A long dish"));
    fireEvent.click(screen.getByRole("button", { name: "showMore" }));

    expect(screen.getByRole("button", { name: "showLess" })).toBeInTheDocument();
  });

  it("drops Show less when the open text fits again", () => {
    const { rerender } = render(clamped("A long dish"));

    fireEvent.click(screen.getByRole("button", { name: "showMore" }));
    fullHeight = 40;
    act(() => rerender(clamped("A dish")));

    expect(screen.queryByRole("button")).toBeNull();
  });
});
