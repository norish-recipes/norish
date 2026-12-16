"use client";

import type { Ref } from "react";
import { FIELD_STYLE } from "@/features/groceries/lib/grocery-field";
import { MagnifyingGlassIcon } from "@heroicons/react/16/solid";
import { InputGroup, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";

/** The Pantry's field, where a food is typed: the Add panel's, and "Which food is this?". */
export function PantryField({
  value,
  onChange,
  fieldRef,
  onEnter,
  className,
  "data-testid": testId,
}: {
  value: string;
  onChange: (value: string) => void;
  fieldRef: Ref<HTMLInputElement>;
  onEnter?: () => void;
  className?: string;
  "data-testid": string;
}) {
  const t = useTranslations("groceries.pantry");

  return (
    <TextField aria-label={t("fieldLabel")} className={className} value={value} onChange={onChange}>
      <InputGroup className="h-12" variant="secondary">
        <InputGroup.Prefix className="pl-4">
          <MagnifyingGlassIcon aria-hidden className="text-muted size-5" />
        </InputGroup.Prefix>
        <InputGroup.Input
          ref={fieldRef}
          data-testid={testId}
          maxLength={PANTRY_INGREDIENT_NAME_MAX_LENGTH}
          placeholder={t("fieldPlaceholder")}
          style={FIELD_STYLE}
          onKeyDown={(event) => {
            if (event.key === "Enter" && onEnter) {
              event.preventDefault();
              onEnter();
            }
          }}
        />
      </InputGroup>
    </TextField>
  );
}
