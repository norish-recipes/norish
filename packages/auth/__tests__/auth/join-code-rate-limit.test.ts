// @vitest-environment node
/** The join-code limit against a real Valkey: five tries per account in a fixed 15-minute window. */
import Valkey from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  consumeJoinCodeTry,
  JOIN_CODE_WINDOW_SECONDS,
  returnJoinCodeTry,
} from "@norish/auth/join-code-rate-limit";
import { getValkeyConnectionOptions } from "@norish/shared-server/valkey/client";

import { startServer, VALKEY_IMAGE } from "../../../shared-server/__tests__/helpers/valkey";

const client = vi.hoisted(() => ({ valkey: null as Valkey | null }));

vi.mock("@norish/shared-server/valkey/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-server/valkey/client")>()),
  getPublisherClient: async () => client.valkey,
}));

describe("consumeJoinCodeTry", () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let valkey: Valkey;

  beforeAll(async () => {
    server = await startServer(VALKEY_IMAGE);
    valkey = new Valkey(getValkeyConnectionOptions(server.url));
    client.valkey = valkey;
  }, 60_000);

  afterAll(async () => {
    await valkey?.quit();
    await server?.stop();
  });

  beforeEach(async () => {
    await valkey.flushall();
  });

  const tries = async (userId: string, count: number) => {
    const results: boolean[] = [];

    for (let i = 0; i < count; i++) results.push(await consumeJoinCodeTry(userId));

    return results;
  };

  it("lets five tries through and refuses the sixth, per account", async () => {
    expect(await tries("a", 6)).toEqual([true, true, true, true, true, false]);
    await expect(consumeJoinCodeTry("b")).resolves.toBe(true);
  });

  it("counts in a fixed window of 15 minutes from the first try", async () => {
    await tries("a", 3);

    const ttl = await valkey.ttl("join-code-tries:a");

    expect(ttl).toBeGreaterThan(JOIN_CODE_WINDOW_SECONDS - 5);
    expect(ttl).toBeLessThanOrEqual(JOIN_CODE_WINDOW_SECONDS);
  });

  it("lets the account try again once the window ends", async () => {
    await tries("a", 6);
    await valkey.pexpire("join-code-tries:a", 1);
    await expect.poll(() => valkey.exists("join-code-tries:a")).toBe(0);

    await expect(consumeJoinCodeTry("a")).resolves.toBe(true);
  });

  it("gives a try back within its window, keeping the window's expiry", async () => {
    await tries("a", 5);
    await returnJoinCodeTry("a");

    expect(await valkey.get("join-code-tries:a")).toBe("4");
    expect(await valkey.ttl("join-code-tries:a")).toBeGreaterThan(JOIN_CODE_WINDOW_SECONDS - 5);
    expect(await tries("a", 2)).toEqual([true, false]);
  });

  it("gives nothing back once the window ended, nor below zero", async () => {
    await returnJoinCodeTry("a");
    expect(await valkey.exists("join-code-tries:a")).toBe(0);

    await tries("a", 1);
    await returnJoinCodeTry("a");
    await returnJoinCodeTry("a");
    expect(await valkey.get("join-code-tries:a")).toBe("0");
  });
});
