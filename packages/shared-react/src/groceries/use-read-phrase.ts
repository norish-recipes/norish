import { useTRPCClient } from "../trpc";

/** How long the server may take over a phrase: an administrator's own model can be slow. */
const TIME_LIMIT_MS = 30_000;

/** The foods the server's AI names in one spoken phrase, or null where it fails or takes too long.
 * Never stored for later. */
export function useReadPhrase() {
  const client = useTRPCClient();

  return (phrase: string, locale: string): Promise<string[] | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIME_LIMIT_MS);

    return client.speech.readPhrase
      .mutate({ phrase, locale }, { signal: controller.signal })
      .catch(() => null)
      .finally(() => clearTimeout(timer));
  };
}
