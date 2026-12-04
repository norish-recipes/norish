// @vitest-environment jsdom
import type { ReactElement, ReactNode } from "react";
import React, { cloneElement } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Kids = { children: ReactElement };

// As expo-router's asChild Link does: its trigger's child gets the press that opens `href`.
vi.mock("expo-router", () => {
  const Trigger = ({ children, ...props }: Kids) => cloneElement(children, props);
  const Link = ({ children }: { children: ReactNode }) =>
    React.Children.map(children, (child) =>
      React.isValidElement(child) && child.type === Trigger
        ? cloneElement(child as ReactElement<{ onPress: () => void }>, { onPress: () => {} })
        : child
    );

  return {
    Link: Object.assign(Link, { Trigger, Menu: () => null, MenuAction: () => null }),
  };
});

const { CardMenu } = await import("@/features/recipes/components/card-menu");

describe("CardMenu", () => {
  it("hands its card no press of the link's, so the card opens where its own tap says", () => {
    const received: object[] = [];
    const Card = (props: object) => {
      received.push(props);

      return null;
    };

    render(
      <CardMenu href="/" items={[]}>
        <Card />
      </CardMenu>
    );

    expect(received.length).toBeGreaterThan(0);
    expect(received.every((props) => !("onPress" in props))).toBe(true);
  });
});
