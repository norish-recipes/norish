"use client";

import { useState } from "react";
import { usePending } from "@/hooks/use-pending";
import { ArrowRightEndOnRectangleIcon } from "@heroicons/react/16/solid";
import { EnvelopeIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { Button, FieldError, InputGroup, Label, Link, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

import { DEMO_ACCOUNT } from "@norish/shared/contracts/demo";
import { signIn } from "@norish/shared/lib/auth/client";
import { APP_ROOT } from "@norish/shared/lib/base-path";

import { AuthAlert } from "./auth-alert";

interface EmailPasswordFormProps {
  callbackUrl?: string;
  registrationEnabled?: boolean;
  /** A Demo Instance: the form starts with the shared account filled in. */
  demo?: boolean;
}
export function EmailPasswordForm({
  callbackUrl = APP_ROOT,
  registrationEnabled = false,
  demo = false,
}: EmailPasswordFormProps) {
  const t = useTranslations("auth.emailPassword");
  const [email, setEmail] = useState(demo ? DEMO_ACCOUNT.email : "");
  const [password, setPassword] = useState(demo ? DEMO_ACCOUNT.password : "");
  const [isLoading, whileLoading] = usePending();
  // Set once signed in, so the button stays busy while the redirect loads the app.
  const [isLeaving, setIsLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    setError(null);
    await whileLoading(() =>
      signIn
        .email({
          email,
          password,
          callbackURL: callbackUrl,
        })
        .then((result) => {
          // On success Better Auth's redirect plugin sets `location.href` to `callbackURL`.
          if (result.error) setError(result.error.message || t("errors.invalidCredentials"));
          else setIsLeaving(true);
        })
        .catch(() => setError(t("errors.generic")))
    );
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <TextField
        fullWidth
        isRequired
        name="email"
        type="email"
        value={email}
        variant="secondary"
        onChange={(value) => {
          setEmail(value);
          setError(null);
        }}
      >
        <Label>{t("email")}</Label>
        <InputGroup fullWidth variant="secondary">
          <InputGroup.Prefix>
            <EnvelopeIcon className="text-muted h-4 w-4" />
          </InputGroup.Prefix>
          <InputGroup.Input autoComplete="email" placeholder={t("emailPlaceholder")} />
        </InputGroup>
        <FieldError />
      </TextField>

      <TextField
        fullWidth
        isRequired
        name="password"
        type="password"
        value={password}
        variant="secondary"
        onChange={(value) => {
          setPassword(value);
          setError(null);
        }}
      >
        <Label>{t("password")}</Label>
        <InputGroup fullWidth variant="secondary">
          <InputGroup.Prefix>
            <LockClosedIcon className="text-muted h-4 w-4" />
          </InputGroup.Prefix>
          <InputGroup.Input
            autoComplete="current-password"
            placeholder={t("passwordPlaceholder")}
          />
        </InputGroup>
        <FieldError />
      </TextField>

      {error && <AuthAlert description={error} title={t("errors.title")} />}

      <Button
        fullWidth
        className="mt-2 h-11"
        isDisabled={!email || !password}
        isPending={isLoading || isLeaving}
        type="submit"
        variant="primary"
      >
        <ArrowRightEndOnRectangleIcon className="size-4" />
        {t("signIn")}
      </Button>

      {demo && <p className="text-muted text-center text-sm">{t("demoNotice")}</p>}

      {registrationEnabled && (
        <p className="text-muted text-center text-sm">
          {t("noAccount")}{" "}
          <Link
            className="text-sm"
            href={`/signup${callbackUrl !== APP_ROOT ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`}
          >
            {t("signUp")}
          </Link>
        </p>
      )}
    </form>
  );
}
