"use client";

import { useState } from "react";
import { SettingsCard } from "@/components/settings/settings-card";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import ConfirmModal from "@/components/shared/confirm-modal";
import { usePending } from "@/hooks/use-pending";
import { ArrowLeftStartOnRectangleIcon } from "@heroicons/react/16/solid";
import { HomeIcon } from "@heroicons/react/24/outline";
import { Chip, Input, Label, Separator, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

import {
  leaveWarns,
  useHousehold,
  useHouseholdMutations,
  useHouseholdRenameDraft,
} from "@norish/shared-react/reader";
import { HOUSEHOLD_NAME_MAX } from "@norish/shared/lib/household-names";

/** The admin's rename: the field takes the name a housemate's rename brings, unless typed over. */
function HouseholdNameForm({ id, name }: { id: string; name: string }) {
  const t = useTranslations("settings.household.info");
  const tActions = useTranslations("common.actions");
  const { renameHousehold } = useHouseholdMutations();
  const [draft, setDraft] = useState(name);
  const [syncedName, setSyncedName] = useState(name);
  const [saving, whileSaving] = usePending();

  if (name !== syncedName) {
    setSyncedName(name);
    setDraft(name);
  }
  const { trimmed, canSave } = useHouseholdRenameDraft(draft);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) void whileSaving(() => renameHousehold(id, trimmed));
      }}
    >
      <TextField maxLength={HOUSEHOLD_NAME_MAX} value={draft} onChange={setDraft}>
        <Label>{t("nameLabel")}</Label>
        <Input data-testid="household-name-input" variant="secondary" />
      </TextField>
      <ActionButtonGroup>
        <ActionButton action="save" isDisabled={!canSave} isPending={saving} type="submit">
          {tActions("save")}
        </ActionButton>
      </ActionButtonGroup>
    </form>
  );
}

export default function HouseholdInfoCard() {
  const t = useTranslations("settings.household.info");
  const { household, currentUserId, isAdmin, canRename } = useHousehold();
  const { leaveHousehold } = useHouseholdMutations();
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  if (!household) return null;

  const otherMembers = household.users.filter((u) => u.id !== currentUserId);
  const nameForm = canRename ? <HouseholdNameForm id={household.id} name={household.name} /> : null;

  if (otherMembers.length === 0) {
    return (
      <SettingsCard description={t("justYou")} icon={HomeIcon} title={household.name}>
        {nameForm}
      </SettingsCard>
    );
  }

  const handleLeaveHousehold = () => {
    leaveHousehold(household.id);
    setShowLeaveModal(false);
  };
  return (
    <>
      <SettingsCard icon={HomeIcon} title={household.name}>
        {nameForm}
        <div className="flex items-center justify-between">
          <span className="text-muted text-base">{t("yourRole")}</span>
          <Chip color={isAdmin ? "accent" : "default"} size="sm" variant="soft">
            {isAdmin ? t("admin") : t("member")}
          </Chip>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-muted text-base">{t("members")}</span>
          <span className="text-base font-medium">{household.users.length}</span>
        </div>
        <Separator />
        <ActionButtonGroup>
          <ActionButton
            action="remove"
            icon={ArrowLeftStartOnRectangleIcon}
            onPress={() => setShowLeaveModal(true)}
          >
            {t("leaveButton")}
          </ActionButton>
        </ActionButtonGroup>
      </SettingsCard>

      <ConfirmModal
        confirm={
          <ActionButton
            action="remove"
            icon={ArrowLeftStartOnRectangleIcon}
            variant="danger"
            onPress={handleLeaveHousehold}
          >
            {t("leaveModal.confirmButton")}
          </ActionButton>
        }
        isOpen={showLeaveModal}
        title={t("leaveModal.title")}
        onOpenChange={setShowLeaveModal}
      >
        <p>{t("leaveModal.confirmMessage", { name: household.name })}</p>
        <p className="text-muted mt-2 text-base">{t("leaveModal.goesAndStays")}</p>
        {leaveWarns({ isAdmin, otherMemberCount: otherMembers.length }) && (
          <p className="text-warning mt-2">{t("leaveModal.adminWarning")}</p>
        )}
      </ConfirmModal>
    </>
  );
}
