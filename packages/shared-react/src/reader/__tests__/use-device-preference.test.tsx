import type { ReactNode } from "react";
import { dehydrate, hydrate, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DeviceKind,
  DevicePreferences,
} from "@norish/shared/contracts/zod/device-preferences";
import { PlatformProvider } from "@norish/shared-react/platform";
import { fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import { DevicePreferencesForVisit, useDevicePreference } from "@norish/shared-react/reader";
import { DEVICE_PREFERENCE_DEFAULTS } from "@norish/shared/contracts/zod/device-preferences";

import { keyOf, resetTRPCFake, serveTRPC } from "../../trpc/testing";

type Blocks = Record<DeviceKind, DevicePreferences>;
type Stored = Partial<Record<DeviceKind, Partial<DevicePreferences>>>;
type Write = { kind: DeviceKind; preferences: Partial<DevicePreferences> };

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const KEY = keyOf("user.getDevicePreferences");

const AN_HOUR_AGO = Date.now() - 60 * 60_000;
const TWO_HOURS_AGO = Date.now() - 2 * 60 * 60_000;

function blocks(stored: Stored = {}): Blocks {
  return {
    phone: { ...DEVICE_PREFERENCE_DEFAULTS, ...stored.phone },
    desktop: { ...DEVICE_PREFERENCE_DEFAULTS, ...stored.desktop },
  };
}

/** The server: its stored blocks, the reads it answered and the writes it was sent. */
let server: { blocks: Blocks; read: ReturnType<typeof vi.fn>; write: ReturnType<typeof vi.fn> };
let queryClient: QueryClient;

function answer(path: string, input: unknown): Promise<unknown> {
  if (path === "user.getDevicePreferences") return Promise.resolve(server.read());
  if (path === "user.setDevicePreferences") return Promise.resolve(server.write(input));

  return Promise.reject(new Error(`unexpected ${path}`));
}

/** The query's data as a server pass or the Offline Cache hands it over, saved at `at`. */
function copyOf(stored: Stored, at = Date.now()) {
  const source = new QueryClient();

  source.setQueryData(KEY, blocks(stored), {
    updatedAt: at,
  });

  return dehydrate(source);
}

function cached(): Blocks | undefined {
  return queryClient.getQueryData(KEY);
}

let setView!: ReturnType<typeof useDevicePreference<"groceryViewMode">>[1];
let setGrouped!: ReturnType<typeof useDevicePreference<"groceryGroupSimilar">>[1];
const renders = { amount: 0 };

function Probe() {
  const [view, viewSetter] = useDevicePreference("groceryViewMode");
  const [grouped, groupedSetter] = useDevicePreference("groceryGroupSimilar");

  setView = viewSetter;
  setGrouped = groupedSetter;

  return <span data-testid="state">{`${view}:${grouped}`}</span>;
}

function AmountProbe() {
  const [amount] = useDevicePreference("amountDisplay");

  renders.amount += 1;

  return <span data-testid="amount">{amount}</span>;
}

function Shows({ name, testId = name }: { name: keyof DevicePreferences; testId?: string }) {
  const [value] = useDevicePreference(name);

  return <span data-testid={testId}>{String(value)}</span>;
}

function renderProbe({
  kind = "phone",
  children,
}: { kind?: DeviceKind; children?: ReactNode } = {}) {
  return render(
    <QueryClientProvider client={queryClient}>
      <PlatformProvider adapter={fakePlatformAdapter(kind)}>
        {children ?? <Probe />}
      </PlatformProvider>
    </QueryClientProvider>
  );
}

const shown = () => screen.getByTestId("state").textContent;

/** Lets TanStack deliver what it scheduled; its notifications wait for the next task. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

/** The next write reaches the server when the test lets it land. */
function holdWrite() {
  const store = server.write.getMockImplementation()!;
  let land!: () => void;

  server.write.mockImplementationOnce(
    (write: Write) => new Promise((resolve) => (land = () => resolve(store(write))))
  );

  return () => act(async () => land());
}

/** The next write is refused when the test says so. */
function holdRefusal() {
  let refuse!: () => void;

  server.write.mockReturnValueOnce(
    new Promise((_resolve, reject) => {
      refuse = () =>
        reject(
          TRPCClientError.from({
            error: {
              code: -32600,
              message: "refused",
              data: { code: "BAD_REQUEST", httpStatus: 400 },
            },
          })
        );
    })
  );

  return () => act(async () => refuse());
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { networkMode: "always", retry: 0 } },
  });
  resetTRPCFake();
  serveTRPC(answer);
  server = {
    blocks: blocks(),
    read: vi.fn(() => server.blocks),
    write: vi.fn(({ kind, preferences }: Write) => {
      server.blocks = { ...server.blocks, [kind]: { ...server.blocks[kind], ...preferences } };

      return { success: true };
    }),
  };
  renders.amount = 0;
});

describe("useDevicePreference", () => {
  it("draws the seeded choices from the first frame", () => {
    hydrate(queryClient, copyOf({ phone: { groceryViewMode: "recipe" } }));
    renderProbe();

    expect(shown()).toBe("recipe:true");
    expect(server.read).not.toHaveBeenCalled();
  });

  it("applies a change at once, writes it for this kind and lands it on the query", async () => {
    const land = holdWrite();

    hydrate(queryClient, copyOf({ phone: { groceryViewMode: "recipe" } }));
    renderProbe({ kind: "desktop" });

    act(() => setView("recipe"));
    await settle();

    // Shown before the write returns, cached once it is stored.
    expect(shown()).toBe("recipe:true");
    expect(cached()?.desktop.groceryViewMode).toBe("store");
    expect(server.write).toHaveBeenCalledWith({
      kind: "desktop",
      preferences: { groceryViewMode: "recipe" },
    });
    await land();
    expect(cached()?.desktop.groceryViewMode).toBe("recipe");
  });

  it("takes an updater over the current choice", async () => {
    hydrate(queryClient, copyOf({}));
    renderProbe();

    act(() => setGrouped((grouped) => !grouped));

    await waitFor(() => expect(shown()).toBe("store:false"));
    expect(server.write).toHaveBeenCalledWith({
      kind: "phone",
      preferences: { groceryGroupSimilar: false },
    });
  });

  it("reads an older server's missing choice as its default, and puts a refused change back", async () => {
    const { pantryExpiryNotifications: _unknown, ...older } = DEVICE_PREFERENCE_DEFAULTS;
    let notify!: (next: boolean) => void;

    function Notifications() {
      const [notified, setNotified, isRead] = useDevicePreference("pantryExpiryNotifications");

      notify = setNotified;

      return <span data-testid="notified">{`${notified}:${isRead}`}</span>;
    }

    server.read.mockReturnValue({ phone: older, desktop: older });
    renderProbe({ children: <Notifications /> });
    expect(screen.getByTestId("notified").textContent).toBe("true:false");
    await waitFor(() => expect(screen.getByTestId("notified").textContent).toBe("true:true"));

    const refuse = holdRefusal();

    act(() => notify(false));
    await waitFor(() => expect(screen.getByTestId("notified").textContent).toBe("false:true"));
    await refuse();
    await waitFor(() => expect(screen.getByTestId("notified").textContent).toBe("true:true"));
  });

  it("keeps the server's choice over an older copy restored after it", async () => {
    hydrate(queryClient, copyOf({ phone: { groceryViewMode: "recipe" } }));
    renderProbe();

    // Another browser of the same kind changed it since this one last saved its copy.
    act(() => hydrate(queryClient, copyOf({ phone: { groceryViewMode: "store" } }, AN_HOUR_AGO)));
    await settle();

    expect(shown()).toBe("recipe:true");
    expect(server.read).not.toHaveBeenCalled();
  });

  it("reads again a copy restored over the seed only because this device's clock runs fast", async () => {
    // The server's clock is an hour behind this device's.
    hydrate(queryClient, copyOf({}, Date.now() - 60 * 60_000));
    renderProbe();

    // Saved here a minute before the page loaded, before another browser of this kind changed it.
    act(() =>
      hydrate(
        queryClient,
        copyOf({ phone: { groceryViewMode: "recipe" } }, performance.timeOrigin - 60_000)
      )
    );
    await settle();

    await waitFor(() => expect(server.read).toHaveBeenCalled());
    await waitFor(() => expect(shown()).toBe("store:true"));
  });

  it("Offline, settles on the saved copy over a page the service worker saved earlier", async () => {
    server.read.mockRejectedValue(TRPCClientError.from(new TypeError("Failed to fetch")));
    hydrate(queryClient, copyOf({}, TWO_HOURS_AGO));
    renderProbe();

    act(() => hydrate(queryClient, copyOf({ phone: { groceryViewMode: "recipe" } }, AN_HOUR_AGO)));
    await settle();

    await waitFor(() => expect(server.read).toHaveBeenCalled());
    await settle();
    expect(shown()).toBe("recipe:true");
  });

  it("settles on a read after the change, even for a choice changed here", async () => {
    hydrate(queryClient, copyOf({}));
    renderProbe();
    act(() => setGrouped(false));
    await waitFor(() => expect(server.read).toHaveBeenCalled());

    // A later read brings a change made since on another screen of this kind.
    server.blocks = blocks({ phone: { groceryViewMode: "recipe", groceryGroupSimilar: true } });
    await act(() => queryClient.refetchQueries());

    await waitFor(() => expect(shown()).toBe("recipe:true"));
  });

  it("keeps a change whose write is still on its way over a read that lands first", async () => {
    const land = holdWrite();

    hydrate(queryClient, copyOf({}));
    renderProbe();
    act(() => setView("recipe"));
    await settle();

    // A background read (the Cache Warmer's) answers with the server's copy from
    // before the change, plus a change made since on another screen of this kind.
    server.blocks = blocks({ phone: { groceryGroupSimilar: false } });
    await act(() => queryClient.refetchQueries());
    await settle();

    expect(shown()).toBe("recipe:false");

    // No flash of that read between the write landing and the read after it.
    let answer!: () => void;

    server.read.mockImplementationOnce(
      () => new Promise((resolve) => (answer = () => resolve(server.blocks)))
    );
    await land();
    await waitFor(() => expect(server.read).toHaveBeenCalledTimes(2));
    expect(shown()).toBe("recipe:false");
    await act(async () => answer());
    await settle();
    expect(shown()).toBe("recipe:false");
  });

  it("writes one at a time, in the order they were made", async () => {
    const land = holdWrite();

    hydrate(queryClient, copyOf({}));
    renderProbe();
    act(() => setView("recipe"));
    act(() => setGrouped(false));
    await settle();

    expect(shown()).toBe("recipe:false");
    expect(server.write).toHaveBeenCalledTimes(1);
    await land();
    await waitFor(() => expect(server.write).toHaveBeenCalledTimes(2));
    expect(server.write.mock.calls.map(([write]) => write)).toEqual([
      { kind: "phone", preferences: { groceryViewMode: "recipe" } },
      { kind: "phone", preferences: { groceryGroupSimilar: false } },
    ]);
    // Read once, after the last write.
    await waitFor(() => expect(server.read).toHaveBeenCalledTimes(1));
    expect(shown()).toBe("recipe:false");
  });

  it("puts the stored choice back when the server refuses a change", async () => {
    const refuse = holdRefusal();

    hydrate(queryClient, copyOf({}));
    renderProbe();

    act(() => setView("recipe"));
    await settle();

    expect(shown()).toBe("recipe:true");
    await refuse();
    await waitFor(() => expect(shown()).toBe("store:true"));
  });

  it("takes a refused change out of the cache, with no read to put it back", async () => {
    const refuse = holdRefusal();

    hydrate(queryClient, copyOf({}));
    renderProbe();
    server.read.mockRejectedValue(new Error("unreachable"));

    act(() => setView("recipe"));
    await settle();
    await refuse();
    await settle();

    expect(cached()?.phone.groceryViewMode).toBe("store");
    expect(shown()).toBe("store:true");
  });

  it("takes out only the refused one of two writes in flight", async () => {
    const refuse = holdRefusal();

    hydrate(queryClient, copyOf({}));
    renderProbe();
    server.read.mockRejectedValue(new Error("unreachable"));

    act(() => setView("recipe"));
    act(() => setGrouped(false));
    await settle();
    await refuse();
    await waitFor(() => expect(server.write).toHaveBeenCalledTimes(2));
    await settle();

    expect(cached()?.phone).toMatchObject({ groceryViewMode: "store", groceryGroupSimilar: false });
    expect(shown()).toBe("store:false");
  });

  it("keeps a change the Outbox queued while Offline", async () => {
    server.write.mockRejectedValueOnce(TRPCClientError.from(new TypeError("Failed to fetch")));
    hydrate(queryClient, copyOf({}));
    renderProbe();

    act(() => setView("recipe"));
    await waitFor(() => expect(server.write).toHaveBeenCalled());
    await settle();

    expect(shown()).toBe("recipe:true");
    expect(cached()?.phone.groceryViewMode).toBe("recipe");
    expect(server.read).not.toHaveBeenCalled();
  });

  it("keeps a copy restored from the Offline Cache while a read was on its way", async () => {
    // A read that started before the offline copy was restored...
    void queryClient.fetchQuery({
      queryKey: KEY,
      queryFn: () => new Promise<Blocks>(() => {}),
    });
    // ...and the copy put back the way a restore does it, not by hand.
    hydrate(queryClient, copyOf({ phone: { groceryGroupSimilar: false } }, AN_HOUR_AGO));
    server.read.mockRejectedValue(new Error("unreachable"));
    renderProbe();

    act(() => setView("recipe"));

    expect(cached()?.phone.groceryGroupSimilar).toBe(false);
    await waitFor(() =>
      expect(cached()?.phone).toMatchObject({
        groceryViewMode: "recipe",
        groceryGroupSimilar: false,
      })
    );
  });

  it("starts with no server pass from this kind's block in the restored copy", () => {
    hydrate(
      queryClient,
      copyOf(
        {
          phone: { groceryViewMode: "recipe", groceryGroupSimilar: false },
          desktop: { groceryViewMode: "store" },
        },
        AN_HOUR_AGO
      )
    );
    renderProbe();

    expect(shown()).toBe("recipe:false");
  });

  it("never shows one kind's choices on the other", async () => {
    server.blocks = blocks({
      phone: { groceryViewMode: "recipe" },
      desktop: { groceryGroupSimilar: false },
    });
    renderProbe({ kind: "desktop" });

    await waitFor(() => expect(shown()).toBe("store:false"));
  });

  it("re-renders only the readers of the preference that changed", async () => {
    hydrate(queryClient, copyOf({}));
    renderProbe({
      children: (
        <>
          <Probe />
          <AmountProbe />
        </>
      ),
    });
    const before = renders.amount;

    act(() => setView("recipe"));
    await waitFor(() => expect(server.read).toHaveBeenCalled());
    await settle();

    expect(shown()).toBe("recipe:true");
    expect(renders.amount).toBe(before);
  });

  it("on a shared recipe, keeps a change for the visit without reading or writing", async () => {
    hydrate(queryClient, copyOf({}));
    renderProbe({
      children: (
        <DevicePreferencesForVisit>
          <Probe />
        </DevicePreferencesForVisit>
      ),
    });

    act(() => setView("recipe"));
    await settle();

    expect(shown()).toBe("recipe:true");
    expect(server.write).not.toHaveBeenCalled();
    expect(server.read).not.toHaveBeenCalled();
  });

  it("on a shared recipe, draws the reader's own choices", () => {
    hydrate(
      queryClient,
      copyOf({ phone: { amountDisplay: "decimal", hiddenItems: ["nutrition"] } })
    );
    renderProbe({
      children: (
        <DevicePreferencesForVisit>
          <Shows name="amountDisplay" testId="visit-amount" />
          <Shows name="hiddenItems" testId="visit-hidden" />
        </DevicePreferencesForVisit>
      ),
    });

    expect(screen.getByTestId("visit-amount").textContent).toBe("decimal");
    expect(screen.getByTestId("visit-hidden").textContent).toBe("nutrition");
  });

  it("on a shared recipe, follows the reader's choices that arrive after it opens", async () => {
    renderProbe({
      children: (
        <DevicePreferencesForVisit>
          <Shows name="hiddenItems" testId="visit-hidden" />
        </DevicePreferencesForVisit>
      ),
    });

    act(() => hydrate(queryClient, copyOf({ phone: { hiddenItems: ["nutrition"] } })));
    await settle();

    expect(screen.getByTestId("visit-hidden").textContent).toBe("nutrition");
  });

  it("on a shared recipe, keeps a change out of the reader's own choices", async () => {
    hydrate(queryClient, copyOf({ phone: { amountDisplay: "decimal" } }));
    renderProbe({
      children: (
        <>
          <Shows name="groceryViewMode" />
          <DevicePreferencesForVisit>
            <Probe />
          </DevicePreferencesForVisit>
        </>
      ),
    });

    act(() => setView("recipe"));
    await settle();

    expect(shown()).toBe("recipe:true");
    expect(screen.getByTestId("groceryViewMode").textContent).toBe("store");
    expect(cached()).toEqual(blocks({ phone: { amountDisplay: "decimal" } }));
    expect(server.write).not.toHaveBeenCalled();
  });

  it("signed out on a shared recipe, starts from the defaults without reading", () => {
    renderProbe({
      children: (
        <DevicePreferencesForVisit>
          <Probe />
        </DevicePreferencesForVisit>
      ),
    });

    expect(shown()).toBe("store:true");
    expect(server.read).not.toHaveBeenCalled();
  });
});
