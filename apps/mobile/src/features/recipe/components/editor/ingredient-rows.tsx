import React from "react";
import { View } from "react-native";
import { DragGrip } from "@/components/drag-list/drag-grip";
import { DragList } from "@/components/drag-list/drag-list";
import { IngredientIcon, IngredientIconSlots } from "@/components/ingredient-icon";
import { useIntl } from "react-intl";

import type { IngredientRow, LineMoves, ParsedIngredient } from "@norish/shared-react/recipes";
import type { MeasurementSystem } from "@norish/shared/contracts";
import { useFoodsByName, useIngredientIcons } from "@norish/shared-react/ingredients";
import {
  hasIngredientContent,
  inDraggedOrder,
  normalizeIngredientRows,
  removeIngredientRow,
  typeIngredientRow,
  useIngredientRows,
} from "@norish/shared-react/recipes";
import { isHeadingText } from "@norish/shared/lib/ingredient-text";

import { useTrailingRow } from "../../hooks/use-trailing-row";
import { AddRow, EditorInput, EditorRow, RowIconButton } from "./editor-parts";

/** A row per ingredient line with a grip; `#` starts a section. The trailing empty row to type
 * into shows on a new recipe or once Add ingredient asks for it. */
export function IngredientRows({
  ingredients,
  systemUsed,
  onChange,
  onLinesMoved,
}: {
  ingredients: ParsedIngredient[];
  systemUsed: MeasurementSystem;
  onChange: (ingredients: ParsedIngredient[]) => void;
  /** Lines were reordered or removed, so the steps' references can follow them. */
  onLinesMoved: (moves: LineMoves) => void;
}) {
  const intl = useIntl();
  const { rows, commit, foodNames } = useIngredientRows({
    ingredients,
    systemUsed,
    locale: intl.locale,
    onChange,
    onLinesMoved,
  });
  const trailingRow = useTrailingRow(rows, hasIngredientContent);
  const foods = useFoodsByName(foodNames);
  const lineFoods = foodNames.map((name) => ({ foodId: foods.get(name) ?? null }));

  useIngredientIcons([...foods.values()]);

  const renderRow = (row: IngredientRow) => {
    const index = rows.indexOf(row);
    const heading = isHeadingText(row.text);
    const focused = trailingRow.focusedId === row.id;
    const filled = hasIngredientContent(row);

    return (
      <EditorRow
        className="min-h-12 flex-row items-center gap-2.5 py-2"
        first={index === 0}
        testID={`editor-ingredient-${index}`}
      >
        <IngredientIcon ingredientId={lineFoods[index]?.foodId} />
        <View className="flex-1">
          <EditorInput
            {...trailingRow.inputProps(row, index)}
            multiline
            accessibilityLabel={intl.formatMessage({
              id: heading ? "recipes.editor.sectionHeading" : "recipes.editor.ingredient",
            })}
            className={`text-foreground py-0 text-[17px] leading-6 ${heading ? "font-semibold" : ""}`}
            placeholder={
              rows.length === 1
                ? intl.formatMessage({ id: "recipes.ingredientInput.placeholder" })
                : ""
            }
            returnKeyType="next"
            submitBehavior="submit"
            testID={`editor-ingredient-input-${index}`}
            value={row.text}
            onBlur={() => {
              const next = trailingRow.leave(index);

              if (next) commit(next);
            }}
            onChangeText={(text) => commit(typeIngredientRow(rows, index, text))}
          />
        </View>
        {focused && filled ? (
          <RowIconButton
            icon="close-circle"
            label={intl.formatMessage({ id: "recipes.editor.removeIngredient" })}
            testID={`editor-ingredient-remove-${index}`}
            onPress={() => commit(removeIngredientRow(rows, index))}
          />
        ) : filled ? (
          <DragGrip label={intl.formatMessage({ id: "recipes.gallery.dragToReorder" })} />
        ) : null}
      </EditorRow>
    );
  };

  return (
    <IngredientIconSlots rows={lineFoods}>
      <View>
        <DragList
          nested
          renderHeading={() => null}
          renderItem={renderRow}
          rows={trailingRow.visibleRows.map((row) => ({
            kind: "item" as const,
            key: row.id,
            value: row,
          }))}
          onDrop={(drop) =>
            commit(
              normalizeIngredientRows(
                inDraggedOrder(
                  drop.rows.map((entry) => entry.value),
                  rows
                )
              )
            )
          }
        />
        {trailingRow.canAdd ? (
          <AddRow
            label={intl.formatMessage({ id: "recipes.editor.addIngredient" })}
            testID="editor-add-ingredient"
            onPress={trailingRow.add}
          />
        ) : null}
      </View>
    </IngredientIconSlots>
  );
}
