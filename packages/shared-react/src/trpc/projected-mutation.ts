import type { MutationFunction, MutationFunctionContext, MutationKey } from "@tanstack/react-query";

import { householdAtStart, noteWriteStart } from "../offline/household";

/** A procedure's mutation key and send, taking the hook's own variables and projecting them to its input. */
export function projectedMutation<TInput, TOutput, TVariables>(
  procedure: { mutationKey?: MutationKey; mutationFn?: MutationFunction<TOutput, TInput> },
  project: (variables: TVariables) => TInput
) {
  const { mutationKey, mutationFn } = procedure;

  return {
    mutationKey,
    mutationFn: (variables: TVariables, context: MutationFunctionContext) => {
      if (!mutationFn) throw new Error("tRPC mutation options came without a mutationFn");

      const input = project(variables);

      // The household was noted against the variables; the links read it off the input they send.
      noteWriteStart(
        input,
        householdAtStart(variables, () => null)
      );

      return mutationFn(input, context);
    },
  };
}
