import type { ComponentRef } from "react";
import React, { useState } from "react";
import { Sheet, SheetBody } from "@/components/sheet";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { useText } from "@/lib/i18n/use-text";
import { Input } from "heroui-native";

import { NameField } from "./form-parts";

/** A spoken row's text to correct; `onDone` answers false where it names nothing to add. */
export function CorrectGrocerySheet({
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
