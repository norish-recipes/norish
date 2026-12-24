import { TRPCClientError } from "@trpc/client";
import { observable, observableToPromise } from "@trpc/server/observable";
import { describe, expect, it, vi } from "vitest";

import { createOperationIdLink, OPERATION_ID_HEADER } from "./operation-id-link";
import { createRequestHeadersResolver } from "./request-headers";

const logged = vi.hoisted(() => [] as string[]);

vi.mock("@norish/shared/lib/logger", () => ({
  createClientLogger: () => ({
    trace: () => {},
    debug: () => {},
    warn: (line: string) => logged.push(line),
  }),
}));

describe("createOperationIdLink", () => {
  it.each([
    ["speech.readPhrase", "error: INTERNAL_SERVER_ERROR"],
    ["speech.hear", "error: INTERNAL_SERVER_ERROR"],
    ["pantry.readPhoto", "error: INTERNAL_SERVER_ERROR"],
    ["recipes.create", "error: Could not read: two milk"],
  ])("logs a failed %s with its %s", async (path, end) => {
    const error = TRPCClientError.from({
      error: {
        message: "Could not read: two milk",
        code: -32603,
        data: { code: "INTERNAL_SERVER_ERROR" },
      },
    });

    logged.length = 0;
    await expect(
      observableToPromise(
        createOperationIdLink()({})({
          op: { id: 1, type: "mutation", path, input: {}, context: {}, signal: null },
          next: () => observable((observer) => observer.error(error)),
        })
      )
    ).rejects.toBe(error);
    expect(logged).toHaveLength(1);
    expect(logged[0]!.endsWith(end)).toBe(true);
  });

  it("attaches a generated operationId to mutation context and request headers", async () => {
    let forwardedOp: {
      context?: Record<string, unknown>;
    } | null = null;

    const next = vi.fn((op) => {
      forwardedOp = op;

      return observable((observer) => {
        observer.next({
          result: {
            type: "data",
            data: { ok: true },
          },
        } as never);
        observer.complete();
      });
    });

    const link = createOperationIdLink()({});

    await observableToPromise(
      link({
        op: {
          id: 1,
          type: "mutation",
          path: "recipes.create",
          input: { name: "Soup" },
          context: {},
          signal: null,
        },
        next,
      })
    );

    expect(next).toHaveBeenCalledOnce();
    expect(typeof forwardedOp?.context?.operationId).toBe("string");

    const headers = createRequestHeadersResolver(() => ({ authorization: "Bearer token" }))({
      op: forwardedOp ?? {},
    });

    expect(headers.authorization).toBe("Bearer token");
    expect(headers[OPERATION_ID_HEADER]).toBe(forwardedOp?.context?.operationId);
  });

  it("preserves a caller-supplied operationId", async () => {
    const operationId = "precomputed-op-id";
    let forwardedOp: {
      context?: Record<string, unknown>;
    } | null = null;

    const next = vi.fn((op) => {
      forwardedOp = op;

      return observable((observer) => {
        observer.next({
          result: {
            type: "data",
            data: { ok: true },
          },
        } as never);
        observer.complete();
      });
    });

    const link = createOperationIdLink()({});

    await observableToPromise(
      link({
        op: {
          id: 2,
          type: "mutation",
          path: "recipes.create",
          input: { name: "Soup" },
          context: { operationId },
          signal: null,
        },
        next,
      })
    );

    const headers = createRequestHeadersResolver(() => ({}))({
      op: forwardedOp ?? {},
    });

    expect(forwardedOp?.context?.operationId).toBe(operationId);
    expect(headers[OPERATION_ID_HEADER]).toBe(operationId);
  });

  it("passes non-mutation operations through unchanged", async () => {
    const next = vi.fn((op) =>
      observable((observer) => {
        observer.next({
          result: {
            type: "data",
            data: op,
          },
        } as never);
        observer.complete();
      })
    );

    const link = createOperationIdLink()({});

    await observableToPromise(
      link({
        op: {
          id: 3,
          type: "query",
          path: "recipes.list",
          input: undefined,
          context: {},
          signal: null,
        },
        next,
      })
    );

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "query",
        context: {},
      })
    );
  });
});
