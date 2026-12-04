import type { ScheduledTaskLoopState } from "@poseidon/contracts";

export const runUntilOutputSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    met: { type: "boolean", description: "True only when you verified the requested condition." },
    evidence: {
      type: "string",
      minLength: 1,
      maxLength: 2000,
      description: "The observed result and where to find it, or what still needs checking.",
    },
  },
  required: ["met", "evidence"],
};

export function evaluateLoopAttempt(
  previous: ScheduledTaskLoopState,
  maxAttempts: number,
  output: unknown,
  failure?: string,
  observed?: { readonly passed: boolean; readonly detail: string },
): ScheduledTaskLoopState {
  const report =
    typeof output === "object" &&
    output !== null &&
    "evidence" in output &&
    typeof output.evidence === "string"
      ? output.evidence.trim().slice(0, 2000)
      : "";
  const claimed =
    report !== "" &&
    typeof output === "object" &&
    output !== null &&
    "met" in output &&
    output.met === true;
  const met = !failure && claimed && observed?.passed === true;
  return {
    ...previous,
    status: met ? "met" : previous.attempt >= maxAttempts ? "limit" : "retry",
    evidence:
      failure ??
      (observed && (met || !observed.passed)
        ? observed.detail
        : claimed
          ? "The run ended without a matching test result or browser check."
          : report || "The agent returned no result for this check."),
  };
}
