import type { Page, WebSocket as PageSocket } from "@playwright/test";
import { expect, request } from "@playwright/test";
import { WebSocket as RawSocket } from "ws";

import { countArchivedGroceriesNamed } from "@norish/db/repositories/archived-groceries";
import { findNewestGroceryNamed } from "@norish/db/repositories/groceries";
import { getHouseholdForUser } from "@norish/db/repositories/households";

import type { Identity, RealtimeStack } from "./fixture";
import { closePanel, rowFor } from "../harness/groceries";
import { callTrpc, cookieHeader } from "../harness/trpc";

const TRPC_JSON = { "content-type": "application/json" };

/** Call one tRPC mutation over HTTP as the context's user, the way the app does. */
export async function callMutation<T = unknown>(
  page: Page,
  baseURL: string,
  procedure: string,
  input: unknown
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const response = await page.request.post(`${baseURL}/api/trpc/${procedure}`, {
    headers: { ...TRPC_JSON, origin: baseURL },
    data: { json: input },
  });
  const body = (await response.json().catch(() => null)) as {
    result?: { data?: { json?: T } };
  } | null;

  return { ok: response.ok(), status: response.status(), data: body?.result?.data?.json ?? null };
}

/** Read one tRPC query that takes no input over HTTP as the context's user. */
export async function callQuery<T>(page: Page, baseURL: string, procedure: string): Promise<T> {
  const response = await page.request.get(`${baseURL}/api/trpc/${procedure}`, {
    headers: { origin: baseURL },
  });

  if (!response.ok()) throw new Error(`${procedure} failed with HTTP ${response.status()}`);

  return ((await response.json()) as { result: { data: { json: T } } }).result.data.json;
}

export interface HouseholdRow {
  id: string;
  version: number;
  /** Only the household's admin is shown the code. */
  joinCode: string | null;
}

/** The household as `identity` reads it: null until the asynchronous create or join has made them a member. */
export async function readHousehold(
  stack: RealtimeStack,
  identity: Identity
): Promise<HouseholdRow | null> {
  const { household } = await callTrpc<{
    household: { id: string; version: number; joinCode?: string | null } | null;
  }>(stack.baseURL, stack.cookies[identity], "households.get");

  return household
    ? { id: household.id, version: household.version, joinCode: household.joinCode ?? null }
    : null;
}

/** The newest grocery by this name on A's list: a new grocery takes the top of its store's list. */
export async function readGrocery(
  stack: RealtimeStack,
  name: string
): Promise<{ id: string; version: number; isDone: boolean } | null> {
  const household = await getHouseholdForUser(stack.userIds.a);
  const grocery = household ? await findNewestGroceryNamed(household.id, name) : null;

  return grocery ? { id: grocery.id, version: grocery.version, isDone: grocery.isDone } : null;
}

/** How many Archived Groceries by this name A's household holds; a rerun's stay, so compare. */
export async function countArchived(stack: RealtimeStack, name: string): Promise<number> {
  const household = await getHouseholdForUser(stack.userIds.a);

  return household ? await countArchivedGroceriesNamed(household.id, name) : 0;
}

/**
 * Revoke every session of a user, the way Better Auth does it (sessions live
 * in Valkey, so a row delete would not do). The browser keeps its cookie; the
 * next thing to present it learns that it is worthless.
 */
export async function revokeSessions(stack: RealtimeStack, identity: Identity): Promise<void> {
  const api = await request.newContext({
    baseURL: stack.baseURL,
    extraHTTPHeaders: { origin: stack.baseURL, ...sessionHeaders(stack, identity) },
  });

  try {
    // Better Auth wants a JSON body, even an empty one, or answers 415.
    const response = await api.post("/api/auth/revoke-sessions", { data: {} });

    if (!response.ok()) {
      throw new Error(`revoke-sessions failed: ${response.status()}`);
    }
  } finally {
    await api.dispose();
  }
}

/** Every WebSocket frame a page exchanged, newest last, with the socket it rode. */
export interface FrameLog {
  frames: Array<{ socket: number; direction: "sent" | "received"; payload: string; at: number }>;
  sockets: number;
  /** Stop recording; sockets opened after this are not followed. */
  stop: () => void;
}

/**
 * Record every frame on every socket the page opens, from now on. Playwright
 * reports frames per socket; a reconnect is a new socket, so the ledger keeps
 * a sequence number to tell them apart.
 */
export function recordFrames(page: Page): FrameLog {
  const onSocket = (socket: PageSocket) => {
    log.sockets += 1;
    const index = log.sockets;
    const push = (direction: "sent" | "received") => (frame: { payload: string | Buffer }) => {
      log.frames.push({ socket: index, direction, payload: String(frame.payload), at: Date.now() });
    };

    socket.on("framesent", push("sent"));
    socket.on("framereceived", push("received"));
  };
  const log: FrameLog = { frames: [], sockets: 0, stop: () => page.off("websocket", onSocket) };

  page.on("websocket", onSocket);

  return log;
}

/** Which of the named subscriptions the server has yet to send their first item, the Cursor Mark. */
export function pathsNotLive(log: FrameLog, paths: string[]): string[] {
  const pathOf = new Map<string, string>();
  const liveIds = new Set<string>();

  for (const frame of log.frames) {
    let messages: unknown;

    try {
      messages = JSON.parse(frame.payload);
    } catch {
      continue;
    }

    for (const message of [messages].flat() as Array<{
      id?: number | string;
      method?: string;
      params?: { path?: string };
      result?: { type?: string };
    }>) {
      const key = `${frame.socket}:${message.id}`;

      if (frame.direction === "sent" && message.method === "subscription") {
        pathOf.set(key, message.params?.path ?? "");
      } else if (frame.direction === "sent" && message.method === "subscription.stop") {
        liveIds.delete(key);
      } else if (frame.direction === "received" && message.result?.type === "data") {
        liveIds.add(key);
      }
    }
  }
  const live = new Set([...liveIds].map((key) => pathOf.get(key) ?? ""));

  return paths.filter((path) => !live.has(path));
}

/**
 * Until the server has sent each named subscription its first item, the Cursor Mark: it
 * listens before it sends one, so an event published after it reaches the page.
 */
export async function waitForLive(log: FrameLog, paths: string[]): Promise<void> {
  await expect.poll(() => pathsNotLive(log, paths), { timeout: 30_000 }).toEqual([]);
}

/** Add a grocery through the panel, the way a cook does, and wait for its row. */
export async function addGrocery(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Add Item" }).click();
  await page.getByPlaceholder("e.g., 2 lbs chicken breast").fill(name);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await rowFor(page, name).waitFor();
  await closePanel(page);
}

/**
 * A raw socket to the server's `/trpc` path, outside any browser: the way a
 * script, a proxy health check or a foreign page would knock.
 */
export function rawSocket(
  stack: RealtimeStack,
  headers: Record<string, string>
): Promise<{ socket: RawSocket; closed: Promise<{ code: number; reason: string }> }> {
  const url = `${stack.baseURL.replace(/^http/, "ws")}/trpc`;
  const socket = new RawSocket(url, { headers });
  const closed = new Promise<{ code: number; reason: string }>((resolve) => {
    socket.once("close", (code, reason) => resolve({ code, reason: reason.toString() }));
  });

  return new Promise((resolve, reject) => {
    socket.once("open", () => resolve({ socket, closed }));
    socket.once("unexpected-response", (_request, response) => {
      reject(new Error(`Unexpected server response: ${response.statusCode}`));
    });
    socket.once("error", reject);
  });
}

export function sessionHeaders(stack: RealtimeStack, identity: Identity): Record<string, string> {
  return { cookie: cookieHeader(stack.cookies[identity]) };
}

export async function valkeyClientCount(stack: RealtimeStack): Promise<number> {
  const list = await stack.server.valkeyCli("client", "list");

  // The CLI that ran the command is one of the listed clients; it is there
  // every time, so it cancels out of any comparison.
  return list.split("\n").filter((line) => line.trim().length > 0).length;
}
