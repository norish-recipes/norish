import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { lightImpact } from "@/lib/haptics";
import { useText } from "@/lib/i18n/use-text";
import * as Clipboard from "expo-clipboard";

import { usePlatform } from "@norish/shared-react/platform";

const COPIED_MS = 1800;

/** The app's one copy: a light haptic, a spoken confirmation and `copied` (the `key` copied) for
 * a moment, shown inline by the caller. A failed copy, or a `value` promise that rejects, toasts
 * `failed` (Operation failed unless given). Resolves whether it copied. */
export function useCopyToClipboard() {
  const { toast } = usePlatform();
  const text = useText();
  const [copied, setCopied] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const copy = async (
    value: string | Promise<string>,
    {
      message,
      failed = "common.errors.operationFailed",
      key = "",
    }: { message: string; failed?: string; key?: string }
  ) => {
    try {
      await Clipboard.setStringAsync(await value);
    } catch {
      toast.show({ severity: "danger", title: text(failed) });

      return false;
    }
    lightImpact();
    AccessibilityInfo.announceForAccessibility(text(message));
    setCopied(key);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(null), COPIED_MS);

    return true;
  };

  return { copy, copied };
}
