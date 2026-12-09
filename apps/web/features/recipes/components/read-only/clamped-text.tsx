"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

/**
 * Text clamped to a few lines with a way to ask for the rest; text that already fits is drawn
 * plain. `clampClass` is written out by the caller, since Tailwind never sees a built class name.
 */
export function ClampedText({
  children,
  clampClass,
  className = "",
  toggleClassName = "",
}: {
  children: ReactNode;
  clampClass: string;
  className?: string;
  toggleClassName?: string;
}) {
  const t = useTranslations("recipes.detail");
  const bodyId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isClamped, setIsClamped] = useState(false);

  useEffect(() => {
    const body = bodyRef.current;

    if (!body) return;

    // Measured while clamped, so expanding cannot make the answer flip back.
    const measure = () =>
      setIsClamped((wasClamped) =>
        isExpanded ? wasClamped : body.scrollHeight > body.clientHeight
      );

    measure();

    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(measure);

    observer.observe(body);

    return () => observer.disconnect();
  }, [isExpanded, children]);

  return (
    <div className="space-y-1">
      <div
        ref={bodyRef}
        className={`${className} ${isExpanded ? "" : clampClass}`}
        id={bodyId}
      >
        {children}
      </div>

      {(isClamped || isExpanded) && (
        <Button
          aria-controls={bodyId}
          aria-expanded={isExpanded}
          className={`h-auto min-h-0 px-2 py-1 text-xs font-medium ${toggleClassName}`}
          size="sm"
          variant="tertiary"
          onPress={() => setIsExpanded((expanded) => !expanded)}
        >
          {isExpanded ? t("showLess") : t("showMore")}
        </Button>
      )}
    </div>
  );
}
