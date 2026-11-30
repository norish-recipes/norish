"use client";

import { useState } from "react";
import { ActionButton } from "@/components/shared/action-button";
import {
  CancelButton,
  ModalFooter,
  ModalFrame,
  ModalTitle,
} from "@/components/shared/confirm-modal";
import UiSwitch from "@/components/shared/ui-switch";
import { KeyIcon } from "@heroicons/react/16/solid";
import { Description, FieldError, Input, Label, Modal, TextField } from "@heroui/react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { toastFailure, usePlatform } from "@norish/shared-react/platform";
import { authClient } from "@norish/shared/lib/auth/client";
import { passwordChecks } from "@norish/shared/lib/auth/password";

interface ChangePasswordModalProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

export function ChangePasswordModal({ isOpen, onOpenChange }: ChangePasswordModalProps) {
  return (
    <ModalFrame isOpen={isOpen} onOpenChange={onOpenChange}>
      {/* The form mounts per opening, so a closed dialog keeps no password. */}
      {({ close }) => <ChangePasswordForm close={close} />}
    </ModalFrame>
  );
}

function ChangePasswordForm({ close }: { close: () => void }) {
  const t = useTranslations("settings.user.signInMethods");
  const tSignup = useTranslations("auth.signup");
  const { toast } = usePlatform();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [wrongPassword, setWrongPassword] = useState(false);
  const {
    tooShort,
    tooLong,
    mismatch,
    valid: isValid,
  } = passwordChecks({ current: currentPassword, next: newPassword, confirmation });

  const change = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      });

      if (error) throw error;
    },
    onSuccess: () => {
      toast.show({ severity: "success", title: t("passwordChanged") });
      close();
    },
    onError: (error: { code?: string }) => {
      if (error.code === "INVALID_PASSWORD") setWrongPassword(true);
      else
        toastFailure(toast, error, () =>
          toast.show({ severity: "danger", title: t("errors.changeFailed") })
        );
    },
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (isValid) change.mutate();
      }}
    >
      <ModalTitle>{t("changePassword")}</ModalTitle>
      <Modal.Body className="flex flex-col gap-4">
        <TextField
          fullWidth
          isRequired
          isInvalid={wrongPassword}
          type="password"
          value={currentPassword}
          onChange={(value) => {
            setCurrentPassword(value);
            setWrongPassword(false);
          }}
        >
          <Label>{t("currentPassword")}</Label>
          <Input autoComplete="current-password" variant="secondary" />
          <FieldError>{t("errors.wrongPassword")}</FieldError>
        </TextField>
        <TextField
          fullWidth
          isRequired
          isInvalid={tooShort || tooLong}
          type="password"
          value={newPassword}
          onChange={setNewPassword}
        >
          <Label>{t("newPassword")}</Label>
          <Input autoComplete="new-password" variant="secondary" />
          <Description>{tSignup("passwordDescription")}</Description>
          <FieldError>
            {tooLong ? tSignup("errors.passwordTooLong") : tSignup("errors.passwordTooShort")}
          </FieldError>
        </TextField>
        <TextField
          fullWidth
          isRequired
          isInvalid={mismatch}
          type="password"
          value={confirmation}
          onChange={setConfirmation}
        >
          <Label>{t("confirmPassword")}</Label>
          <Input autoComplete="new-password" variant="secondary" />
          <FieldError>{tSignup("errors.passwordMismatch")}</FieldError>
        </TextField>
        {/* Label and switch sit together at the row's end; the whole row still toggles. */}
        <UiSwitch
          className="w-full [&_[data-slot=switch-content]]:w-full [&_[data-slot=switch-content]]:flex-row-reverse"
          isSelected={revokeOtherSessions}
          onValueChange={setRevokeOtherSessions}
        >
          <Label>{t("signOutOthers")}</Label>
        </UiSwitch>
      </Modal.Body>
      <ModalFooter start={<CancelButton onPress={close} />}>
        <ActionButton
          action="save"
          icon={KeyIcon}
          isDisabled={!isValid}
          isPending={change.isPending}
          type="submit"
        >
          {t("changePassword")}
        </ActionButton>
      </ModalFooter>
    </form>
  );
}
