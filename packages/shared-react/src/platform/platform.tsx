"use client";

import type { ReactNode } from "react";
import { createContext, use, useEffect } from "react";

import type { User } from "@norish/shared/contracts";
import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";

import type { OfflineEngine } from "../offline/engine";
import type { ToastAdapter } from "./demo-refusal";
import { mountToast, toastFailure } from "./demo-refusal";

export { toastDemoRefusal, toastFailure } from "./demo-refusal";

/** Key-value storage, the shape zustand's `persist` writes through. */
export type PlatformStorage = {
  getItem: (key: string) => string | null | Promise<string | null>;
  setItem: (key: string, value: string) => void | Promise<void>;
  removeItem: (key: string) => void | Promise<void>;
};

/** Why the reader leaves the signed-in app: their own Sign-out, or Session Expiry. */
export type LeaveReason = "sign-out" | "expiry";

/** Which copy of the session `endSession` ends: the server's and this device's, or this device's alone. */
export type SessionScope = "everywhere" | "device";

/** Who the app's auth client says is signed in; `isPending` until it answers. */
export type PlatformSession = { user: User | null; isPending: boolean };

/** What shared code needs from the app it runs in. Each app mounts one. */
export type PlatformAdapter = {
  toast: ToastAdapter;
  navigation: {
    toHome: () => void;
    toRecipe: (id: string) => void;
  };
  /** Tells the reader an operation failed, under `title` if given; `context` names where, for the log. */
  showError: (error: unknown, context: string, title?: string) => void;
  storage: PlatformStorage;
  deviceKind: DeviceKind;
  session: PlatformSession;
  /** Ends the session in `scope`; rejects when it could not. */
  endSession: (scope: SessionScope) => Promise<void>;
  /** Takes the signed-out reader to sign-in. */
  leave: (reason: LeaveReason) => void;
  offlineEngine: Pick<OfflineEngine, "clearForSignOut">;
};

/** Tells the reader the server refused a write, with its reason when it named one. */
export function showRefusal(
  showError: PlatformAdapter["showError"],
  answer: { error?: string },
  context: string
): void {
  showError(answer.error ?? "Unknown error", context);
}

/** Tells the reader a write the Outbox queued goes through once the connection is back. */
export function showQueued(toast: ToastAdapter): void {
  toast.show({
    severity: "warning",
    title: toast.translate("common.queuedOffline.title"),
    description: toast.translate("common.queuedOffline.description"),
  });
}

const PlatformContext = createContext<PlatformAdapter | null>(null);

export function PlatformProvider({
  adapter,
  children,
}: {
  adapter: PlatformAdapter;
  children: ReactNode;
}) {
  // Every error the app shows passes here, so a demo refusal says so wherever it happens.
  const showError = (...args: Parameters<PlatformAdapter["showError"]>) =>
    toastFailure(adapter.toast, args[0], () => adapter.showError(...args));

  useEffect(() => mountToast(adapter.toast), [adapter.toast]);

  return <PlatformContext value={{ ...adapter, showError }}>{children}</PlatformContext>;
}

export function usePlatform(): PlatformAdapter {
  const adapter = use(PlatformContext);

  if (!adapter) {
    throw new Error("usePlatform must be used within PlatformProvider");
  }

  return adapter;
}
