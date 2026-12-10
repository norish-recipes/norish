import type { ComponentProps } from "react";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";

/** Where the stars sit under the title: at the start on a desktop, centred on a phone. */
export function RatingRow({ kind, ...props }: ComponentProps<"div"> & { kind: DeviceKind }) {
  return (
    <div
      className={`flex items-center gap-2.5 ${kind === "desktop" ? "justify-start" : "justify-center"}`}
      {...props}
    />
  );
}
