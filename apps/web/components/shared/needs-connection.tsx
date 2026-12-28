import type { ReactNode } from "react";
import { SignalSlashIcon } from "@heroicons/react/16/solid";

/** Why something is off while offline: under the button it greys, and in its view's place. */
export function NeedsConnection({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <p className={`text-muted flex items-center gap-1.5 text-sm ${className}`}>
      <SignalSlashIcon aria-hidden className="size-4 shrink-0" />
      {children}
    </p>
  );
}
