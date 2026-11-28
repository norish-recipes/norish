import { TRPCError } from "@trpc/server";

/** Why an action was refused, as a code the apps read from the error's `data.refusal`. */
export class RefusalError extends Error {
  constructor(
    public readonly refusal: string,
    message: string
  ) {
    super(message);
    this.name = "RefusalError";
  }
}

/** A refused action: `message` for whoever reads the API, `refusal` for the apps' own copy. */
export function refusedError(
  code: TRPCError["code"],
  refusal: string,
  message: string
): TRPCError {
  return new TRPCError({ code, message, cause: new RefusalError(refusal, message) });
}
