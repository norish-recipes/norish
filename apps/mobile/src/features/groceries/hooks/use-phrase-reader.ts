import { useOnDeviceModel } from "@/hooks/use-on-device-model";

import { useConnectivity } from "@norish/shared-react/offline/react";
import { useDevicePreference, usePermissions } from "@norish/shared-react/reader";

/** Who reads what is said: the On-device Model as it grows, the server's AI once a phrase ends, or
 * `plain`, the code's own word for word reading, where no AI can. */
export type PhraseReader = "device" | "server" | "plain";

/** The reader for `locale` while `speaking`, null while not known yet, and where it is `plain` for
 * want of Apple Intelligence, the message that says what to do about that. */
export function usePhraseReader(locale: string, speaking: boolean) {
  const [modelOn, , modelRead] = useDevicePreference("pantryOnDeviceModel");
  const model = useOnDeviceModel(locale, speaking && modelOn && modelRead);
  const canReadPhrases = usePermissions((permissions) => permissions.canReadPhrases);
  const { isOffline } = useConnectivity();
  const unknown = modelOn && (!modelRead || model === null);
  const reader: PhraseReader | null = unknown
    ? null
    : modelOn && model === "ready"
      ? "device"
      : canReadPhrases && !isOffline
        ? "server"
        : "plain";
  const modelLine =
    reader !== "plain" || !modelOn
      ? null
      : model === "off"
        ? "groceries.pantry.modelOff"
        : model === "not-ready"
          ? "groceries.pantry.modelNotReady"
          : null;

  return { reader, modelLine };
}
