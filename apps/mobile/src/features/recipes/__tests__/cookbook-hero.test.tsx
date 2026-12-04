// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Kids = { children?: ReactNode };

vi.mock("react-native", () => ({
  View: ({ children }: Kids) => <div>{children}</div>,
  Text: ({ children }: Kids) => <span>{children}</span>,
}));

const rights = vi.hoisted(() => ({ sharedFrom: null as { name: string } | null }));

vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/components/household-mark", () => ({
  SharedFromMark: ({ household }: { household: { name: string } }) => `shared by ${household.name}`,
}));
vi.mock("heroui-native", () => ({ Skeleton: () => null }));
vi.mock("@norish/shared-react/reader", () => ({ useRights: () => ({ of: () => rights }) }));
vi.mock("@/features/recipes/components/cookbook-cover", () => ({ CookbookCover: () => null }));

const { CookbookHero } = await import("@/features/recipes/components/cookbook-hero");

const cookbook = { id: "c1", title: "Sunday roasts", image: null, coverImages: [], memberCount: 2 };

describe("CookbookHero", () => {
  beforeEach(() => {
    rights.sharedFrom = null;
  });

  it("names the household a shared cookbook comes from, as a recipe's page does", () => {
    rights.sharedFrom = { name: "The Smiths" };
    render(<CookbookHero cookbook={cookbook as never} />);

    expect(screen.getByText("shared by The Smiths")).toBeTruthy();
  });

  it("names none on the reader's own cookbook", () => {
    render(<CookbookHero cookbook={cookbook as never} />);

    expect(screen.queryByText(/shared by/)).toBeNull();
  });
});
