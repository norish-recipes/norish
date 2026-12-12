import type { ReactNode } from "react";
import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";

/** A Recipe Section's plain card: its heading, an optional control beside it, then its content. */
export function SectionFrame({
  title,
  action,
  children,
  testId,
  part,
}: {
  /** Absent for a card that needs none. */
  title?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  testId?: string;
  /** Names a skeleton's stand-in, so a test can find it. */
  part?: string;
}) {
  return (
    <Card className="rounded-2xl" data-skeleton-part={part} data-testid={testId}>
      <Card.Content className="flex flex-col gap-3 p-5 text-start md:p-6">
        {title ? (
          <div className="flex min-h-9 items-center justify-between gap-3">
            <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold">{title}</h2>
            {action}
          </div>
        ) : null}
        {children}
      </Card.Content>
    </Card>
  );
}

/** The ingredients card's controls. A phone has the stepper and the options button; a desktop card
 * wide enough draws the toggles too, and the options button stands in where it is narrow. */
export function IngredientControls({
  kind,
  amounts,
  servings,
  system,
  options,
}: {
  kind: DeviceKind;
  amounts: ReactNode;
  servings: ReactNode;
  system: ReactNode;
  options: ReactNode;
}) {
  if (kind !== "desktop") {
    return (
      <>
        {servings}
        {options}
      </>
    );
  }
  const whenWide = "hidden @sm/ingredients:contents";

  return (
    <>
      <span className={whenWide}>{amounts}</span>
      {servings}
      {system ? <span className={whenWide}>{system}</span> : null}
      <span className="contents @sm/ingredients:hidden">{options}</span>
    </>
  );
}

/** The ingredients card's frame, for the page and a share link; the caller brings the controls and the
 * list. In a height-limited box only the list scrolls: the title and `footer` stay put. */
export function IngredientsCard({
  kind,
  controls,
  children,
  footer,
}: {
  kind: DeviceKind;
  controls: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const t = useTranslations("recipes.detail");
  const desktop = kind === "desktop";

  return (
    <Card className="min-h-0 rounded-2xl" data-testid="ingredients-card">
      <Card.Content
        className={`flex min-h-0 flex-col gap-4 ${desktop ? "p-3 lg:p-4 xl:p-6" : "p-5"}`}
      >
        {/* One line: the card's own width picks which controls show beside the title. */}
        <div className="@container/ingredients flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate text-base font-semibold @sm/ingredients:text-lg">
            {t("ingredients")}
          </h2>
          {/* A narrow card closes the stepper up, so the longest "Ingredients" still fits. */}
          <div
            className={`flex shrink-0 items-center gap-1 @max-sm/ingredients:*:gap-1 ${desktop ? "xl:gap-2" : ""}`}
          >
            {controls}
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto" data-slot="ingredients-rows">
          {children}
        </div>
        {footer}
      </Card.Content>
    </Card>
  );
}

/** The steps card's frame, for the page and a share link; the caller brings the list. */
export function StepsCard({ children }: { children: ReactNode }) {
  const t = useTranslations("recipes.detail");

  return <SectionFrame title={t("steps")}>{children}</SectionFrame>;
}
