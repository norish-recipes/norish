import type { ReactNode } from "react";
import { Button, Card } from "@heroui/react";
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

/** The ingredients card's controls: the stepper first and the options button at the end. A desktop
 * card wide enough draws the toggles first instead, with the stepper at the end. */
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
        <span className="ms-auto">{options}</span>
      </>
    );
  }

  return (
    <>
      <span className="hidden items-center gap-2 @sm/ingredients:flex">
        {amounts}
        {system}
      </span>
      {servings}
      <span className="ms-auto @sm/ingredients:hidden">{options}</span>
    </>
  );
}

/** The ingredients card's frame, for the page and a share link; the caller brings the controls and the
 * list. In a height-limited box only the list scrolls: the controls and `footer` stay put. */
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
        {/* The card's own width picks which controls show; its title is for screen readers only. */}
        <div className="@container/ingredients flex items-center justify-between gap-2">
          <h2 className="sr-only">{t("ingredients")}</h2>
          {controls}
        </div>
        {/* A scroll container cuts off the swipe area's touch-action, so it says it again. */}
        <div
          className="min-h-0 touch-pan-y touch-pinch-zoom overflow-y-auto"
          data-slot="ingredients-rows"
        >
          {children}
        </div>
        {footer}
      </Card.Content>
    </Card>
  );
}

/** The quiet text button at the end of the ingredients card; its skeleton draws it inert. */
export function AddToGroceriesTextButton({ onPress }: { onPress?: () => void }) {
  const t = useTranslations("recipes.detail");

  return (
    <Button className="text-accent self-center font-semibold" variant="ghost" onPress={onPress}>
      {t("addToGroceries")}
    </Button>
  );
}

/** The steps card's frame, for the page and a share link; the caller brings the list. */
export function StepsCard({ children }: { children: ReactNode }) {
  const t = useTranslations("recipes.detail");

  return (
    <SectionFrame testId="steps-card">
      <h2 className="sr-only">{t("steps")}</h2>
      {children}
    </SectionFrame>
  );
}
