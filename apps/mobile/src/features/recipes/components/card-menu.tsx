import type { ComponentProps, ReactNode } from "react";
import React from "react";
import { Link } from "expo-router";

import type { MenuIcon } from "../utils/card-actions";

type Href = ComponentProps<typeof Link>["href"];

export type MenuItem = {
  key: string;
  label: string;
  icon: MenuIcon;
  destructive?: boolean;
  onPress: () => void;
};

/** Takes the press the link hands its trigger, which would open `href` after the card's own tap:
 * a card opens where the navigation says, as a shared cookbook's under its link. */
function DropLinkPress({ children }: { children: ReactNode }) {
  return children;
}

/**
 * The card's long-press menu: iOS's own context menu lifting the card, over a plain scrim.
 * The link only hosts the menu, so the card's own gestures open it.
 */
export function CardMenu({
  href,
  items,
  children,
}: {
  href: Href;
  items: MenuItem[];
  children: ReactNode;
}) {
  return (
    <Link asChild href={href}>
      <Link.Trigger>
        <DropLinkPress>{children}</DropLinkPress>
      </Link.Trigger>
      <Link.Menu>
        {items.map(({ key, label, icon, destructive, onPress }) => (
          <Link.MenuAction key={key} destructive={destructive} icon={icon} onPress={onPress}>
            {label}
          </Link.MenuAction>
        ))}
      </Link.Menu>
    </Link>
  );
}
