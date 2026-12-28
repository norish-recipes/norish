/** Every write that shares a mutation scope is timed out: one left unanswered would hold every later
 * write of its scope on the device. */
import { renderHook } from "@testing-library/react";
import { observable } from "@trpc/server/observable";
import { expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { useCalendarMutations } from "../calendar/use-calendar-mutations";
import { useGroceriesMutations } from "../groceries/use-groceries-mutations";
import { usePantryMutations } from "../groceries/use-pantry-mutations";
import { useStoresMutations } from "../groceries/use-stores-mutations";
import { usePreferencesMutation, useProfileMutations } from "../reader/use-account-mutations";
import { useDevicePreference } from "../reader/use-device-preference";
import { createOfflineEngine } from "./engine";
import { householdQueryKey } from "./household";
import { MUTATION_SEND_TIMEOUT_MS } from "./outbox-link";
import { createMemoryStorage } from "./testing/memory-storage";

type Options = { scope?: object; mutationKey: [string[]]; trpc?: { context?: object } };

const made = vi.hoisted(() => [] as unknown[]);

vi.mock("../trpc", async () => (await import("../trpc/testing")).mockTRPC());
vi.mock("@tanstack/react-query", async (original) => {
  const query = await original<typeof import("@tanstack/react-query")>();

  return {
    ...query,
    useMutation: (options: Parameters<typeof query.useMutation>[0]) => {
      made.push(options);

      return query.useMutation(options);
    },
  };
});

it("times out every write the hooks put in a scope", async () => {
  renderHook(
    () => {
      useGroceriesMutations();
      usePantryMutations();
      useStoresMutations();
      useCalendarMutations();
      useProfileMutations();
      usePreferencesMutation();
      useDevicePreference("plannedMealsDays");
    },
    { wrapper: createTestWrapper(createTestQueryClient()) }
  );
  const scoped = (made as Options[])
    .filter(({ scope }) => scope)
    .map(({ mutationKey: [path], trpc }) => ({ path: path.join("."), context: trpc?.context }));
  const engine = createOfflineEngine({
    storage: createMemoryStorage(),
    replayHeaderValue: "test-outbox",
    probeUrl: () => "/",
    buster: "test",
    calendarRanges: () => [],
  });

  engine.queryClient.setQueryData<unknown>(householdQueryKey(), { household: { id: "h1" } });
  await engine.cache.reconcileIdentity({ sessionUserId: "u1", isOffline: false });
  const unanswered = new Set(scoped.map(({ path }) => path));

  vi.useFakeTimers();
  try {
    for (const { path, context = {} } of scoped) {
      engine
        .outboxLink({} as never)({
          op: { type: "mutation", path, input: {}, context },
          next: () => observable(() => {}),
        } as never)
        .subscribe({ error: () => unanswered.delete(path) });
    }
    await vi.advanceTimersByTimeAsync(MUTATION_SEND_TIMEOUT_MS);
  } finally {
    vi.useRealTimers();
  }

  expect(scoped.length).toBeGreaterThan(20);
  expect([...unanswered]).toEqual([]);
});
