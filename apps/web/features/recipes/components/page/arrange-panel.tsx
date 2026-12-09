"use client";

import Panel from "@/components/Panel/Panel";
import {
  ActionButton,
  ActionButtonGroup,
  IconActionButton,
} from "@/components/shared/action-button";
import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { useArrangeDraft } from "@norish/shared-react/reader";
import { RECIPE_PAGE_COLORS } from "@norish/shared/contracts/zod/device-preferences";

import { ArrangeColumns } from "./arrange-columns";

type ArrangePanelProps = {
  open: boolean;
  arrange: ReturnType<typeof useArrangeDraft>;
  onSave: () => void;
  onCancel: () => void;
};

/** Arrange page: the sections' order and visibility and the page colour, as a draft the page
 * behind follows; Save writes it, closing or Cancel drops it. */
export function ArrangePanel({ open, arrange, onSave, onCancel }: ArrangePanelProps) {
  const t = useTranslations("recipes.arrange");
  const tRecipeActions = useTranslations("recipes.actions");
  const tActions = useTranslations("common.actions");

  return (
    <Panel
      backdropVariant="transparent"
      open={open}
      title={tRecipeActions("arrangePage")}
      titleAddon={
        <IconActionButton
          action="reset"
          className="ms-auto"
          label={t("reset")}
          size="sm"
          onPress={arrange.reset}
        />
      }
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
    >
      <Panel.Body sections>
        <ArrangeColumns
          columns={arrange.columns}
          hiddenItems={arrange.hiddenItems}
          pinned={[t("pinned.summary"), t("pinned.photo")]}
          onMove={arrange.moveTo}
          onShow={arrange.setShown}
        />
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t("pageColor.label")}</span>
          <ToggleButtonGroup
            disallowEmptySelection
            fullWidth
            aria-label={t("pageColor.label")}
            selectedKeys={[arrange.recipePageColor]}
            selectionMode="single"
            onSelectionChange={(keys) => {
              const [color] = Array.from(keys);
              const choice = RECIPE_PAGE_COLORS.find((option) => option === color);

              if (choice) arrange.setColor(choice);
            }}
          >
            {RECIPE_PAGE_COLORS.map((color, index) => (
              <ToggleButton key={color} className="flex-1" id={color}>
                {index > 0 && <ToggleButtonGroup.Separator />}
                {t(`pageColor.${color}`)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup
          start={
            <ActionButton action="cancel" onPress={onCancel}>
              {tActions("cancel")}
            </ActionButton>
          }
        >
          <ActionButton action="save" onPress={onSave}>
            {tActions("save")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </Panel>
  );
}
