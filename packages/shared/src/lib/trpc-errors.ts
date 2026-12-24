import { TRPCClientError } from "@trpc/client";

export function isBackendUnreachableError(error: unknown): boolean {
  if (error instanceof TRPCClientError) {
    return isNetworkError(error.cause) || httpStatusOf(error) === null;
  }

  return isNetworkError(error);
}

const OUTBOX_ADMISSION_FAILED = Symbol.for("norish.outboxAdmissionFailed");

/**
 * Stamp a backend-unreachable error whose Outbox admission did not durably
 * persist (ADR-0009). Consumers that would otherwise present the error as the
 * Queued outcome must treat a marked error as a real failure: the change was
 * neither delivered nor saved for Replay.
 */
export function markOutboxAdmissionFailed(error: unknown): void {
  if (error && (typeof error === "object" || typeof error === "function")) {
    (error as Record<PropertyKey, unknown>)[OUTBOX_ADMISSION_FAILED] = true;
  }
}

export function hasOutboxAdmissionFailed(error: unknown): boolean {
  if (!error || (typeof error !== "object" && typeof error !== "function")) {
    return false;
  }

  return (error as Record<PropertyKey, unknown>)[OUTBOX_ADMISSION_FAILED] === true;
}

/**
 * The Queued signal (design record: "Queued is a third outcome"): the backend
 * was unreachable and the mutation was durably admitted to the Outbox. A
 * marked admission failure is excluded — that change is lost unless retried.
 */
export function isQueuedOutboxSignal(error: unknown): boolean {
  return isBackendUnreachableError(error) && !hasOutboxAdmissionFailed(error);
}

function isNetworkError(error: unknown): boolean {
  if (!(error instanceof TypeError)) {
    return false;
  }

  const message = error.message.toLowerCase();

  return (
    message.includes("fetch failed") ||
    message.includes("network request failed") ||
    message.includes("failed to fetch") ||
    message.includes("load failed")
  );
}

/** A proxy's 504: the request reached a server that may have run it, unlike a 502/503's dead backend. */
export class GatewayTimeoutError extends Error {
  constructor() {
    super("Gateway timeout");
    this.name = "GatewayTimeoutError";
  }
}

/** The HTTP status a tRPC error carries in `error.data.httpStatus` or as a proxy's 504 cause. */
export function httpStatusOf(error: unknown): number | null {
  const { data, cause } =
    (error as { data?: { httpStatus?: unknown }; cause?: unknown } | null | undefined) ?? {};

  if (cause instanceof GatewayTimeoutError) return 504;

  return typeof data?.httpStatus === "number" ? data.httpStatus : null;
}

/** The code of a failed call ("PAYLOAD_TOO_LARGE"), for a log its message may not reach. */
export const errorCodeOf = (error: unknown): string | undefined =>
  error instanceof TRPCClientError ? error.data?.code : undefined;

/** The header a household-scoped write names the household it was made for in. */
export const HOUSEHOLD_HEADER = "x-household-id";

/** The refusal code a failed call carries in `data.refusal`, if it is one of `refusals`'. */
export function refusalOf<R extends string>(
  error: unknown,
  refusals: Readonly<Record<R, unknown>>
): R | undefined {
  const { data, shape } =
    (error as
      | { data?: { refusal?: unknown }; shape?: { data?: { refusal?: unknown } } }
      | null
      | undefined) ?? {};
  const refusal = data?.refusal ?? shape?.data?.refusal;

  return isKeyOf(refusal, refusals) ? refusal : undefined;
}

const isKeyOf = <R extends string>(key: unknown, record: Readonly<Record<R, unknown>>): key is R =>
  typeof key === "string" && Object.hasOwn(record, key);

/** The server refused a write made for another household than the caller is in now. */
export function isOtherHouseholdError(error: unknown): boolean {
  const { data, shape } =
    (error as
      | { data?: { otherHousehold?: unknown }; shape?: { data?: { otherHousehold?: unknown } } }
      | null
      | undefined) ?? {};

  return data?.otherHousehold === true || shape?.data?.otherHousehold === true;
}
