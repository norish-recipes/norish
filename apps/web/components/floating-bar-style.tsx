"use client";

import type { ComponentPropsWithoutRef } from "react";

import { useDevicePreference } from "@norish/shared-react/reader";

/**
 * A <div> that carries the reader's Floating Bar Style Device Preference to the floating bars
 * inside it, as `data-floating-bar`, which styles/globals.css keys the `match` tokens on. It is
 * rendered with the page, from the Device Preferences the server seeded, so the first frame
 * already has the right bar, and it follows a change of the preference like any other render.
 */
export function FloatingBarStyleScope(props: ComponentPropsWithoutRef<"div">) {
  const [style] = useDevicePreference("floatingBarStyle");

  return <div {...props} data-floating-bar={style === "match" ? style : undefined} />;
}
