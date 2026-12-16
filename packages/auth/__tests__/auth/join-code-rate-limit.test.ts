// @vitest-environment node
/** The join-code limit against a real Valkey: five tries per account in each 15-minute slot. */
import Valkey from "ioredis";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  consumeJoinCodeTry,
  JOIN_CODE_WINDOW_SECONDS,
  returnJoinCodeTry,
} from "@norish/auth/join-code-rate-limit";
import {
  CONTAINER_START_TIMEOUT_MS,
  startServer,
  VALKEY_IMAGE,
} from "@norish/shared-server/__tests__/helpers/valkey";
import { getValkeyConnectionOptions } from "@norish/shared-server/valkey/client";

const client = vi.hoisted(() => ({ valkey: null as Valkey | null }));

vi.mock("@norish/shared-server/valkey/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-server/valkey/client")>()),
  getPublisherClient: async () => client.valkey,
}));

const WINDOW_MS = JOIN_CODE_WINDOW_SECONDS * 1000;
const SLOT_START = WINDOW_MS * 2_000_000;

describe("consumeJoinCodeTry", () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let valkey: Valkey;

  beforeAll(async () => {
    server = await startServer(VALKEY_IMAGE);
    valkey = new Valkey(getValkeyConnectionOptions(server.url));
    client.valkey = valkey;
  }, CONTAINER_START_TIMEOUT_MS);

  afterAll(async () => {
    await valkey?.quit();
    await server?.stop();
  });

  beforeEach(async () => {
    await valkey.flushall();
    vi.spyOn(Date, "now").mockReturnValue(SLOT_START);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const at = (ms: number) => vi.spyOn(Date, "now").mockReturnValue(SLOT_START + ms);

  const tries = async (userId: string, count: number) => {
    const results: boolean[] = [];

    for (let i = 0; i < count; i++) results.push((await consumeJoinCodeTry(userId)) !== null);

    return results;
  };

  it("lets five tries through and refuses the sixth, per account", async () => {
    expect(await tries("a", 6)).toEqual([true, true, true, true, true, false]);
    expect(await tries("b", 1)).toEqual([true]);
  });

  it("starts a fresh count in the next 15-minute slot, and the old one expires", async () => {
    const key = await consumeJoinCodeTry("a");

    await tries("a", 5);
    expect(await valkey.ttl(key!)).toBeGreaterThan(JOIN_CODE_WINDOW_SECONDS - 5);

    at(WINDOW_MS);
    expect(await tries("a", 5)).toEqual([true, true, true, true, true]);
  });

  it("gives a try back within its slot", async () => {
    await tries("a", 4);
    const key = await consumeJoinCodeTry("a");

    await returnJoinCodeTry(key!);
    expect(await tries("a", 2)).toEqual([true, false]);
  });

  it("gives nothing back to the next slot, nor below zero", async () => {
    const key = await consumeJoinCodeTry("a");

    at(WINDOW_MS);
    await tries("a", 4);
    await valkey.del(key!);
    await returnJoinCodeTry(key!);
    expect(await valkey.exists(key!)).toBe(0);
    expect(await tries("a", 2)).toEqual([true, false]);
  });

  it("does not move the slot when a counter given back to zero counts again", async () => {
    await returnJoinCodeTry((await consumeJoinCodeTry("a"))!);
    await returnJoinCodeTry((await consumeJoinCodeTry("a"))!);

    at(WINDOW_MS - 1000);
    await tries("a", 4);

    at(WINDOW_MS);
    expect(await tries("a", 5)).toEqual([true, true, true, true, true]);
  });

  it("gives a refused try back at once, so a valid join beside it leaves one wrong code", async () => {
    await tries("a", 4);

    const [valid, refused] = await Promise.all([consumeJoinCodeTry("a"), consumeJoinCodeTry("a")]);

    expect(refused).toBeNull();
    await returnJoinCodeTry(valid!);
    expect(await tries("a", 2)).toEqual([true, false]);
  });

  it("refuses no try while a refused one is still being given back", async () => {
    await tries("a", 4);
    const valid = await consumeJoinCodeTry("a");

    // One connection runs these in order: the refused try's give-back must not trail the valid one's.
    const [refused, , allowed] = await Promise.all([
      consumeJoinCodeTry("a"),
      returnJoinCodeTry(valid!),
      consumeJoinCodeTry("a"),
    ]);

    expect(refused).toBeNull();
    expect(allowed).not.toBeNull();
    expect(await valkey.get(allowed!)).toBe("5");
  });

  it("lets at most five of ten parallel tries through", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => consumeJoinCodeTry("a")));

    expect(results.filter((key) => key !== null)).toHaveLength(5);
    expect(await tries("a", 1)).toEqual([false]);
  });
});
