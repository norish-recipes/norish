/** The server's sentence for each refused join, for API readers; the apps read its code. */
export const JOIN_REFUSALS = {
  "already-member": "You are already in this household.",
  shared: "You are already in a household. Leave it first to join another one.",
  gone: "Invalid join code",
  expired: "This join code has expired",
  busy: "The household changed while joining it",
  limited: "Too many join codes tried. Try again later.",
} as const;

export type JoinRefusal = keyof typeof JOIN_REFUSALS;
