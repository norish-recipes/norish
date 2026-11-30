"use client";

import type { ReactNode } from "react";
import { createContext, use, useEffect } from "react";

import type { CompatibleMessageTranslator } from "@norish/i18n";
import type { User } from "@norish/shared/contracts";
import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import { DEMO_RATE_LIMITED, DEMO_REFUSAL } from "@norish/shared/contracts/demo";
import { refusalOf } from "@norish/shared/lib/trpc-errors";

import type { OfflineEngine } from "../offline/engine";

type ToastSeverity = "default" | "success" | "warning" | "danger";

type ToastAdapter = {
  show: (toast: {
    severity: ToastSeverity;
    title: string;
    description?: string;
    /** What the toast is about, such as the imported recipe's name; an app may show it when there is no description. */
    subject?: string;
    actionLabel?: string;
    onActionPress?: () => void;
  }) => void;
  translate: CompatibleMessageTranslator;
};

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

const DEMO_REFUSALS = {
  [DEMO_REFUSAL]: "common.errors.notInDemo",
  [DEMO_RATE_LIMITED]: "common.errors.demoRateLimited",
} as const;

/** A Demo Instance's refusal: a tRPC call's `data.refusal`, or a Better Auth error's `code`. */
function demoRefusalOf(error: unknown): keyof typeof DEMO_REFUSALS | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === DEMO_REFUSAL
  ) {
    return DEMO_REFUSAL;
  }

  return refusalOf(error, DEMO_REFUSALS);
}

// The mounted platforms' toasts, and the tRPC errors the link already told the reader of.
const mountedToasts: ToastAdapter[] = [];
const announced = new WeakSet<object>();

/** The tRPC link's half: says why a Demo Instance refused a write, once, wherever it was sent. */
export function announceDemoRefusal(error: unknown): void {
  const toast = mountedToasts.at(-1);
  const refusal = demoRefusalOf(error);

  if (!toast || !refusal || typeof error !== "object" || error === null) return;
  announced.add(error);
  toast.show({ severity: "danger", title: toast.translate(DEMO_REFUSALS[refusal]) });
}

/** Whether a Demo Instance refused it; says why unless the tRPC link already did. */
export function toastDemoRefusal(toast: ToastAdapter, error: unknown): boolean {
  const refusal = demoRefusalOf(error);

  if (!refusal) return false;
  if (typeof error === "object" && error !== null && announced.has(error)) return true;
  toast.show({ severity: "danger", title: toast.translate(DEMO_REFUSALS[refusal]) });

  return true;
}

/** Runs `own`, the caller's way of telling the reader `error`, unless every app words it alike. */
export function toastFailure(toast: ToastAdapter, error: unknown, own: () => void): void {
  if (!toastDemoRefusal(toast, error)) own();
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

  useEffect(() => {
    mountedToasts.push(adapter.toast);

    return () => void mountedToasts.splice(mountedToasts.indexOf(adapter.toast), 1);
  }, [adapter.toast]);

  return <PlatformContext value={{ ...adapter, showError }}>{children}</PlatformContext>;
}

export function usePlatform(): PlatformAdapter {
  const adapter = use(PlatformContext);

  if (!adapter) {
    throw new Error("usePlatform must be used within PlatformProvider");
  }

  return adapter;
}
