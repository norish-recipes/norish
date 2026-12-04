"use client";

import { EntryField } from "@/components/shared/entry-combo-box";
import { SortableTagChips } from "@/components/shared/sortable-tag-chips";
import { useTranslations } from "next-intl";

import { hasName } from "@norish/shared-react/lists";

interface TagPickerProps {
  value: string[];
  onChange: (tags: string[]) => void;
  /** The recipe being edited, once it exists: its household's Tags are the ones offered. */
  recipeId?: string;
}

/**
 * The recipe's Tags as chips, over a field that searches the household's list once something is
 * typed. A Tag the list lacks is made only by its "Create 'x'" row; typing and saving never make one.
 */
export default function TagPicker({ value, onChange, recipeId }: TagPickerProps) {
  const t = useTranslations("recipes.editor");

  return (
    <EntryField
      chips={
        value.length > 0 ? (
          <SortableTagChips
            removal={{
              label: (tag) => t("removeNamed", { name: tag }),
              onRemove: (tag) => onChange(value.filter((other) => other !== tag)),
            }}
            value={value}
            onChange={onChange}
          />
        ) : null
      }
      kind="tag"
      label={t("addTag")}
      placeholder={t("addTag")}
      recipeId={recipeId}
      isSelected={(entry) => hasName(value, entry.name)}
      onSelect={(entry) => {
        if (!hasName(value, entry.name)) onChange([...value, entry.name]);
      }}
    />
  );
}
