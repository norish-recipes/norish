import { useEffect, useEffectEvent } from "react";
import { onDeviceModel } from "@/hooks/use-on-device-model";

import type { usePantryToAdd } from "@norish/shared-react/groceries";
import { usePhraseQueue as useSharedPhraseQueue } from "@norish/shared-react/groceries";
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

/** The shared queue of phrases, each read by who reads its language here. */
export function usePhraseQueue(
  list: Pick<ReturnType<typeof usePantryToAdd>, "replaceGroup">,
  locale: string,
  speaking: boolean,
  sameHousehold: () => boolean
) {
  const queue = useSharedPhraseQueue(list, locale, speaking, sameHousehold, readOnDevice);
  const { wanted, waiting } = queue;
  const { reader, modelLine } = usePhraseReader(wanted, speaking || waiting);
  const readerKnown = useEffectEvent(() => queue.readBy(wanted, reader));

  useEffect(() => readerKnown(), [wanted, reader]);

  return { ...queue, modelLine };
}
