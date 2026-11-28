"use client";

import { useSyncExternalStore } from "react";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { DevicePhoneMobileIcon } from "@heroicons/react/16/solid";
import { buttonVariants } from "@heroui/react";
import { useTranslations } from "next-intl";

import { appLinkOf, phoneOf } from "@norish/shared/lib/app-links";

const noChange = () => () => {};

/** The link into the app of `path` (this page's by default) on a phone's browser; none on a
 * tablet, a desktop, the installed web app, or the server's render. */
function readAppLink(path: string | undefined): string | null {
  const phone = phoneOf(navigator.userAgent);
  const installed = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  const page = new URL(path ?? window.location.href, window.location.origin);

  return phone && !installed ? appLinkOf(phone, page) : null;
}

/** "Open in app" at phone width, for this page or the server page `path` (with its base path),
 * under `hint` where given. Chrome opens an intent only from a tap, so Android gets this too; iOS
 * has no universal link for a self-hosted domain. */
export function OpenInApp({ path, hint }: { path?: string; hint?: string }) {
  const t = useTranslations("common.links");
  const narrow = useIsMobile();
  const href = useSyncExternalStore(
    noChange,
    () => readAppLink(path),
    () => null
  );

  // A Smart App Banner (`apple-itunes-app` meta) would go here once the app has an App Store id.
  if (!narrow || !href) return null;

  return (
    <div className="flex flex-col items-center gap-2 text-center">
      {hint ? <p className="text-muted text-sm">{hint}</p> : null}
      <a
        className={buttonVariants({ size: "sm", variant: "tertiary" })}
        data-testid="open-in-app"
        href={href}
      >
        <DevicePhoneMobileIcon className="size-4" />
        {t("openInApp")}
      </a>
    </div>
  );
}
