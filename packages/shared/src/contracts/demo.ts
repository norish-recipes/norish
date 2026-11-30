/** The refusal a Demo Instance answers for an action its shared account may not take. */
export const DEMO_REFUSAL = "NOT_IN_DEMO";

/** The refusal a Demo Instance answers once a client IP has used up an hour's changes. */
export const DEMO_RATE_LIMITED = "DEMO_RATE_LIMITED";

/** The shared account a Demo Instance's login comes prefilled with. */
export const DEMO_ACCOUNT = { email: "demo@norish.dev", password: "demodemo" } as const;
