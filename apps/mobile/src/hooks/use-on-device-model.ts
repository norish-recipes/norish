import type { ModelState } from "@/lib/on-device-model";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useForeground } from "@/hooks/use-foreground";

/** The On-device Model's module, loaded when something first asks for it rather than at start. */
export const onDeviceModel = () => import("@/lib/on-device-model");

/** Where the On-device Model stands for `locale`, null until known or while not `wanted`. Asked
 * again on coming back: Apple Intelligence may have been turned on or finished downloading. */
export function useOnDeviceModel(locale: string, wanted = true): ModelState | null {
  const [state, setState] = useState<{ locale: string; state: ModelState } | null>(null);
  const [checks, setChecks] = useState(0);

  useForeground(() => setChecks((count) => count + 1));
  useEffect(() => {
    let current = true;

    if (!wanted) return;
    const found = (next: ModelState) => current && setState({ locale, state: next });

    if (Platform.OS !== "ios") found("elsewhere");
    else
      onDeviceModel()
        .then((model) => model.modelState(locale))
        .then(found, () => found("elsewhere"));

    return () => {
      current = false;
    };
  }, [locale, checks, wanted]);

  return wanted && state?.locale === locale ? state.state : null;
}
