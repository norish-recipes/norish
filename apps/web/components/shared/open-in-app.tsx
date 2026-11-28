"use client";

import { useSyncExternalStore } from "react";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { DevicePhoneMobileIcon } from "@heroicons/react/16/solid";
import { buttonVariants } from "@heroui/react";
import { useTranslations } from "next-intl";

import { appLinkOf, phoneOf } from "@norish/shared/lib/app-links";

const noChange = () => () => {};

/** This page's link into the app on a phone's browser; none on a tablet, a desktop, the installed
 * web app, or the server's render. */
function readAppLink(): string | null {
  const phone = phoneOf(navigator.userAgent);
  const installed = window.matchMedia?.("(display-mode: standalone)").matches ?? false;

  return phone && !installed ? appLinkOf(phone, new URL(window.location.href)) : null;
}

/** "Open in app" on a share or invite page at phone width. Chrome opens an intent only from a tap,
 * so Android gets this too; iOS has no universal link for a self-hosted domain. */
export function OpenInApp() {
  const t = useTranslations("common.links");
  const narrow = useIsMobile();
  const href = useSyncExternalStore(noChange, readAppLink, () => null);

  // A Smart App Banner (`apple-itunes-app` meta) would go here once the app has an App Store id.
  if (!narrow || !href) return null;

  return (
    <a
      className={buttonVariants({ size: "sm", variant: "tertiary" })}
      data-testid="open-in-app"
      href={href}
    >
      <DevicePhoneMobileIcon className="size-4" />
      {t("openInApp")}
    </a>
  );
}
