import type { ReactNode } from "react";
import { Card } from "@heroui/react";

import type { RecipeField } from "@norish/shared-react/recipes";

/** A card of related rows under hairlines, without a heading. */
export function FieldsCard({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <Card className="@container rounded-2xl" data-testid={testId}>
      <Card.Content className="divide-border flex flex-col divide-y px-5 py-2 text-start md:px-6">
        {children}
      </Card.Content>
    </Card>
  );
}

export type Field = { label: string; value: ReactNode };

/** A field while the shared model shows it, else false. */
export function shownField(
  fields: readonly RecipeField[],
  name: RecipeField,
  label: string,
  value: ReactNode
): Field | false {
  return fields.includes(name) && { label, value };
}

/** Short values side by side, stacked in a narrow card or at large text; a lone one takes the row. */
export function Fields({ fields }: { fields: (Field | false)[] }) {
  const shown = fields.filter((field): field is Field => field !== false);

  if (shown.length === 0) return null;

  return (
    <dl className="divide-border flex flex-col divide-y @xs:flex-row @xs:divide-x @xs:divide-y-0">
      {shown.map(({ label, value }) => (
        <div key={label} className="min-w-0 flex-1 py-3 @xs:px-4 @xs:first:ps-0 @xs:last:pe-0">
          <dt className="text-muted text-sm">{label}</dt>
          <dd className="text-base font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
