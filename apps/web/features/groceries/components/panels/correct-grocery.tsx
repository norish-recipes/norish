"use client";

import { useEffect, useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { FIELD_CLASS, FIELD_STYLE } from "@/features/groceries/lib/grocery-field";
import { Input } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { GroceryToAdd, useGroceriesToAdd } from "@norish/shared-react/groceries";

/** A row of the list as text to correct; one that names nothing to add is refused. */
export function CorrectGrocery({
  list,
  line,
  text: first,
  onDone,
}: {
  list: ReturnType<typeof useGroceriesToAdd>;
  line: GroceryToAdd;
  text: string;
  onDone: () => void;
}) {
  const t = useTranslations("groceries");
  const tActions = useTranslations("common.actions");
  const [text, setText] = useState(first);
  const [refused, setRefused] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);
  const done = () => {
    if (list.correct(line, text)) onDone();
    else setRefused(true);
  };

  useEffect(() => fieldRef.current?.focus(), []);

  return (
    <>
      <Panel.Body sections data-testid="correct-grocery">
        <Input
          ref={fieldRef}
          aria-invalid={refused}
          aria-label={t("mobile.itemLabel")}
          className={`${FIELD_CLASS} font-medium`}
          style={FIELD_STYLE}
          value={text}
          variant="secondary"
          onChange={(event) => {
            setText(event.target.value);
            setRefused(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            done();
          }}
        />
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup>
          <ActionButton action="done" isDisabled={!text.trim() || refused} onPress={done}>
            {tActions("done")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}
