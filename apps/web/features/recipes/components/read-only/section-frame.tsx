import type { ReactNode } from "react";
import { Card } from "@heroui/react";

/** A Recipe Section's plain card: its heading, an optional control beside it, then its content. */
export function SectionFrame({
  title,
  action,
  children,
  testId,
  part,
}: {
  title: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  testId?: string;
  /** Names a skeleton's stand-in, so a test can find it. */
  part?: string;
}) {
  return (
    <Card className="rounded-2xl" data-skeleton-part={part} data-testid={testId}>
      <Card.Content className="flex flex-col gap-3 p-5 text-left md:p-6">
        <div className="flex min-h-9 items-center justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold">{title}</h2>
          {action}
        </div>
        {children}
      </Card.Content>
    </Card>
  );
}
