import type { ComponentRef } from "react";
import React, { useState } from "react";
import { Sheet, SheetBody } from "@/components/sheet";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { useText } from "@/lib/i18n/use-text";
import { Input } from "heroui-native";

import type { GroceryToAdd, useGroceriesToAdd } from "@norish/shared-react/groceries";
import type { StoreDto } from "@norish/shared/contracts";

import { NameField } from "./form-parts";
import { StoreChoices } from "./grocery-sheet";

/** A spoken row's step, in the place of what it was opened from: its text, or its Store. */
export type RowStep = { line: GroceryToAdd; text: string | null };

/** A spoken row's text to correct; `onDone` answers false where it names nothing to add. */
function CorrectGrocerySheet({
  text: first,
  onDone,
  onClose,
}: {
  text: string;
  onDone: (text: string) => boolean;
  onClose: () => void;
}) {
  const text = useText();
  const [value, setValue] = useState(first);
  const [refused, setRefused] = useState(false);
  const fieldRef = useFocusOnMount<ComponentRef<typeof Input>>();
  const done = () => setRefused(!onDone(value));

  return (
    <Sheet
      back
      confirm={{
        label: text("common.actions.done"),
        disabled: !value.trim() || refused,
        onPress: done,
      }}
      name="correct-grocery"
      title={text("groceries.mobile.editTitle")}
      onClose={onClose}
    >
      <SheetBody>
        <NameField
          fieldRef={fieldRef}
          placeholderId="groceries.panel.editPlaceholder"
          testID="correct-grocery-field"
          value={value}
          onChange={(next) => {
            setValue(next);
            setRefused(false);
          }}
          onSubmit={done}
        />
      </SheetBody>
    </Sheet>
  );
}

/** The step of a spoken row: its text to correct, or its Store to pick. */
export function GroceryRowStep({
  step: { line, text: lineText },
  list,
  stores,
  onLeave,
}: {
  step: RowStep;
  list: ReturnType<typeof useGroceriesToAdd>;
  stores: StoreDto[];
  onLeave: () => void;
}) {
  const text = useText();

  if (lineText !== null) {
    return (
      <CorrectGrocerySheet
        text={lineText}
        onClose={onLeave}
        onDone={(corrected) => {
          const done = list.correct(line, corrected);

          if (done) onLeave();

          return done;
        }}
      />
    );
  }

  return (
    <Sheet
      back
      name="grocery-to-add-store"
      title={text("groceries.mobile.store")}
      onClose={onLeave}
    >
      <StoreChoices
        noStoreLabelId="groceries.mobile.automatic"
        stores={stores}
        value={line.storeId}
        onPick={(id) => {
          list.setStore(line.key, id);
          onLeave();
        }}
      />
    </Sheet>
  );
}
