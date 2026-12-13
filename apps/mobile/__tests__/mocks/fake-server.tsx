import type { TRPCLink } from "@trpc/client";
import type { ReactNode } from "react";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";

import type { AppRouter } from "@norish/trpc/client";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";
import { createTRPCProviderBundle } from "@norish/shared-react/trpc";

const log = () => {};
const { TRPCProviderWrapper } = createTRPCProviderBundle({
  logger: { info: log, warn: log, debug: log },
  enableLoggerLink: false,
});

/** The key tRPC gives a read without input. */
export const keyOf = (path: string) => [path.split("."), { type: "query" }];

/** The app's real providers over a server that answers each procedure by its path; one that
 * throws, or is missing, fails. */
export function fakeServer(answers: Record<string, (input: unknown) => unknown>) {
  const queryClient = createTestQueryClient();
  const link: TRPCLink<AppRouter> =
    () =>
    ({ op }) =>
      observable((observer) => {
        const answer = answers[op.path] ?? (() => Promise.reject(new Error(`no ${op.path}`)));

        Promise.resolve()
          .then(() => answer(op.input))
          .then(
            (data) => {
              observer.next({ result: { type: "data", data } });
              observer.complete();
            },
            (error: unknown) => observer.error(TRPCClientError.from(error as Error))
          );
      });
  const Platform = createTestWrapper(queryClient);

  function Providers({ children }: { children: ReactNode }) {
    return (
      <Platform>
        <TRPCProviderWrapper getQueryClient={() => queryClient} mutationLink={link}>
          {children}
        </TRPCProviderWrapper>
      </Platform>
    );
  }

  return { queryClient, Providers };
}
