"use client";

import { useState } from "react";
import DataTable from "@/components/settings/data-table";
import { SettingsCard } from "@/components/settings/settings-card";
import { ActionButton, IconActionButton } from "@/components/shared/action-button";
import ConfirmModal from "@/components/shared/confirm-modal";
import { ShieldCheckIcon, UserMinusIcon } from "@heroicons/react/16/solid";
import { UserGroupIcon } from "@heroicons/react/24/outline";
import { Chip } from "@heroui/react";
import { useTranslations } from "next-intl";

import {
  allowedMemberActions,
  useHousehold,
  useHouseholdMutations,
} from "@norish/shared-react/reader";

type ChosenMember = { id: string; name: string };
type Member = NonNullable<ReturnType<typeof useHousehold>["household"]>["users"][number];

export default function MembersCard() {
  const t = useTranslations("settings.household.members");
  const ti = useTranslations("settings.household.info");
  const { household, currentUserId, isAdmin } = useHousehold();
  const { kickUser, transferAdmin } = useHouseholdMutations();
  const [showKickModal, setShowKickModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [userToKick, setUserToKick] = useState<ChosenMember | null>(null);
  const [userToTransfer, setUserToTransfer] = useState<ChosenMember | null>(null);

  if (!household) return null;

  const handleKickUser = () => {
    if (!userToKick) return;
    kickUser(household.id, userToKick.id);
    setShowKickModal(false);
    setUserToKick(null);
  };
  const handleTransferAdmin = () => {
    if (!userToTransfer) return;
    transferAdmin(household.id, userToTransfer.id);
    setShowTransferModal(false);
    setUserToTransfer(null);
  };
  const role = (user: Member) => (
    <Chip color={user.isAdmin === true ? "accent" : "default"} size="sm" variant="soft">
      {user.isAdmin === true ? ti("admin") : ti("member")}
    </Chip>
  );
  const memberActions = (user: Member) => {
    const actions = allowedMemberActions({
      viewerIsAdmin: isAdmin,
      isSelf: user.id === currentUserId,
      memberIsAdmin: user.isAdmin === true,
    });
    const chosen = { id: user.id, name: user.name || t("unknown") };

    return (
      <div className="flex justify-end gap-2">
        {actions.includes("kick") && (
          <IconActionButton
            action="remove"
            icon={UserMinusIcon}
            label={t("kickButton")}
            size="sm"
            onPress={() => {
              setUserToKick(chosen);
              setShowKickModal(true);
            }}
          />
        )}
        {actions.includes("kick") && actions.includes("transferAdmin") && (
          <IconActionButton
            action="edit"
            icon={ShieldCheckIcon}
            label={t("makeAdminButton")}
            size="sm"
            onPress={() => {
              setUserToTransfer(chosen);
              setShowTransferModal(true);
            }}
          />
        )}
      </div>
    );
  };
  // A phone keeps the name and the actions, the role moving under the name.
  const columns = [
    {
      key: "name",
      label: t("tableHeaders.name"),
      isRowHeader: true,
      render: (user: Member) => (
        <div className="flex flex-col items-start gap-1">
          <div className="flex items-center gap-2">
            {user.name}
            {user.id === currentUserId && (
              <Chip color="default" size="sm" variant="soft">
                {t("you")}
              </Chip>
            )}
          </div>
          <span className="sm:hidden">{role(user)}</span>
        </div>
      ),
    },
    { key: "role", label: t("tableHeaders.role"), hideOnNarrow: true, render: role },
    {
      key: "actions",
      label: t("tableHeaders.actions"),
      align: "end" as const,
      render: memberActions,
    },
  ];

  return (
    <>
      <SettingsCard icon={UserGroupIcon} title={t("title")}>
        <DataTable
          aria-label={t("title")}
          columns={columns}
          rowKey={(user) => user.id}
          rows={household.users}
        />
      </SettingsCard>

      <ConfirmModal
        confirm={
          <ActionButton
            action="remove"
            icon={UserMinusIcon}
            variant="danger"
            onPress={handleKickUser}
          >
            {t("kickModal.confirmButton")}
          </ActionButton>
        }
        isOpen={showKickModal}
        title={t("kickModal.title")}
        onOpenChange={setShowKickModal}
      >
        <p>{t("kickModal.confirmMessage", { name: userToKick?.name ?? "" })}</p>
        <p className="text-muted mt-2 text-base">{t("kickModal.warning")}</p>
      </ConfirmModal>
      <ConfirmModal
        confirm={
          <ActionButton action="apply" icon={ShieldCheckIcon} onPress={handleTransferAdmin}>
            {t("transferModal.confirmButton")}
          </ActionButton>
        }
        isOpen={showTransferModal}
        title={t("transferModal.title")}
        onOpenChange={setShowTransferModal}
      >
        <p>{t("transferModal.confirmMessage", { name: userToTransfer?.name ?? "" })}</p>
        <p className="text-muted mt-2 text-base">{t("transferModal.warning")}</p>
      </ConfirmModal>
    </>
  );
}
