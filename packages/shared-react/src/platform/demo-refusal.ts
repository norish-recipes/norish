import type { CompatibleMessageTranslator } from "@norish/i18n";
import { DEMO_RATE_LIMITED, DEMO_REFUSAL } from "@norish/shared/contracts/demo";
import { refusalOf } from "@norish/shared/lib/trpc-errors";

type ToastSeverity = "default" | "success" | "warning" | "danger";

export type ToastAdapter = {
  show: (toast: {
    severity: ToastSeverity;
    title: string;
    description?: string;
    /** What the toast is about, such as the imported recipe's name; an app may show it when there is no description. */
    subject?: string;
    actionLabel?: string;
    onActionPress?: () => void;
    /** The action is nowhere else (Undo, Retry): it keeps its time while a newer toast covers it. */
    onlyHere?: boolean;
  }) => void;
  translate: CompatibleMessageTranslator;
};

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

/** Lets the tRPC link toast through `toast` until the returned unmount runs. */
export function mountToast(toast: ToastAdapter): () => void {
  mountedToasts.push(toast);

  return () => {
    const index = mountedToasts.indexOf(toast);

    if (index !== -1) mountedToasts.splice(index, 1);
  };
}

/** The tRPC link's half: says why a Demo Instance refused a write, once, wherever it was sent. */
export function announceDemoRefusal(error: unknown): void {
  const toast = mountedToasts.at(-1);

  if (toast && typeof error === "object" && error !== null && toastDemoRefusal(toast, error)) {
    announced.add(error);
  }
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
