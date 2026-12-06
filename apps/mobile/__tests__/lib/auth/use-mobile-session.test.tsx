// @vitest-environment jsdom
import { useMobileSession } from "@/lib/auth/use-mobile-session";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type State = { data: { user: { id: string } } | null; isPending: boolean; error: null };

// The client's session atom, set by the test as better-auth would.
const atom = vi.hoisted(() => {
  let value: State = { data: null, isPending: true, error: null };
  const listeners = new Set<() => void>();

  return {
    get: () => value,
    listen: (listener: () => void) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    set: (next: State) => {
      value = next;
      for (const listener of listeners) listener();
    },
  };
});
// Callable, as better-auth's client is: React would run it as a state updater.
const client = vi.hoisted(() =>
  Object.assign(() => ({}), { $store: { atoms: { session: atom } } })
);

vi.mock("@/lib/auth/use-auth-client", () => ({ useAuthClient: () => client }));
// The stored session is read slower than the server answers.
vi.mock("@/lib/auth/auth-storage", () => ({ readPersistedSession: () => new Promise(() => {}) }));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: false }),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useSessionReader: <T,>(user: T | undefined) => user ?? null,
}));

describe("useMobileSession", () => {
  it("stays signed out, not pending, while a signed-out session is read again", () => {
    const { result } = renderHook(() => useMobileSession());

    expect(result.current.isPending).toBe(true);
    act(() => atom.set({ data: null, isPending: false, error: null }));
    expect(result.current).toMatchObject({ user: null, isPending: false });

    // The app back in front, or a sign-in that answered, reads the session again.
    act(() => atom.set({ data: null, isPending: true, error: null }));

    expect(result.current).toMatchObject({ user: null, isPending: false });
    act(() => atom.set({ data: { user: { id: "u1" } }, isPending: false, error: null }));
    expect(result.current.user).toEqual({ id: "u1" });
  });
});
