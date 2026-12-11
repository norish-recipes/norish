import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import "@testing-library/jest-dom";

import { SignInWall, WALL_COLUMNS } from "@/features/auth/components/sign-in-wall";

describe("sign-in wall", () => {
  it("puts the twelve photos in four columns, three each in the list's order", () => {
    expect(WALL_COLUMNS.map((column) => column.photos)).toEqual([
      ["pancakes-syrup", "salad-lettuce", "food-burger"],
      ["mexican-tacos", "waffles-breakfast", "salmon-zucchini"],
      ["pasta-salad", "pho-soup", "bowl-soup"],
      ["tomatoes-bocconcini", "pizza-cheese", "pancake-raspberry"],
    ]);
  });

  it("drifts each column the other way from its neighbour", () => {
    render(<SignInWall />);
    const columns = [...screen.getByTestId("sign-in-wall").children] as HTMLElement[];

    expect(columns.map((column) => column.style.animationDirection)).toEqual([
      "normal",
      "reverse",
      "normal",
      "reverse",
    ]);
  });

  it("is decorative and only shown from 1024 px", () => {
    render(<SignInWall />);
    const wall = screen.getByTestId("sign-in-wall");

    expect(wall).toHaveAttribute("aria-hidden", "true");
    expect(wall).toHaveClass("hidden", "lg:grid");
    expect(wall.querySelector("img")).toHaveAttribute("alt", "");
  });
});
