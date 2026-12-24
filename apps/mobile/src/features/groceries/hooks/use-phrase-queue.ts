import { onDeviceModel } from "@/hooks/use-on-device-model";

import { useTalk, useTalkReader } from "@norish/shared-react/groceries";
import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";

import { usePhraseReader } from "./use-phrase-reader";

const log = createClientLogger("speech");

const readOnDevice = (text: string) =>
  onDeviceModel().then(
    (model) => model.readPhrase(text),
    (error) => {
      log.warn({ kind: errorKind(error) }, "Could not load the on-device model");

      return null;
    }
  );

/** The shared talk, its phrases each read by who reads its language here. */
export function usePhraseQueue(
  list: Parameters<typeof useTalk>[0],
  locale: string,
  speaking: boolean,
  app: Parameters<typeof useTalk>[3]
) {
  const queue = useTalk(list, locale, speaking, app, readOnDevice);
  const { wanted, waiting } = queue;
  const { reader, modelLine } = usePhraseReader(wanted, speaking || waiting);

  useTalkReader(queue, reader);

  return { ...queue, modelLine };
}
