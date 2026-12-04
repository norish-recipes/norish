import type { AnyTRPCRouter } from "@trpc/server";

import { createCallerFactory } from "../../src/trpc";
import { createMockHousehold, createMockUser } from "../recipes/test-utils";

export type Call = (input?: unknown) => Promise<unknown>;

/** The procedure at dotted `path` of `router`, called as a member or a server admin. */
export function procedureAt(
  router: AnyTRPCRouter,
  path: string,
  { clientIp, isServerAdmin = false }: { clientIp?: string | null; isServerAdmin?: boolean } = {}
): Call {
  const caller = createCallerFactory(router)({
    user: createMockUser({ isServerAdmin }),
    household: createMockHousehold(),
    connectionId: null,
    operationId: null,
    writeHousehold: null,
    clientIp,
  });

  return path
    .split(".")
    .reduce<unknown>((node, key) => Reflect.get(node as object, key), caller) as Call;
}
