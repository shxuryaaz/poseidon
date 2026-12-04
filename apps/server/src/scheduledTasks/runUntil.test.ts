import { expect, it } from "vite-plus/test";
import { evaluateLoopAttempt } from "./runUntil.ts";

it("uses the observed result in place of a model's claim and stops at its attempt limit", () => {
  const state = { attempt: 2, messageId: "message", status: "checking" as const, evidence: "" };
  const claim = { met: true, evidence: "Looks good" };
  expect(evaluateLoopAttempt(state, 3, claim).status).toBe("retry");
  expect(evaluateLoopAttempt(state, 2, claim).status).toBe("limit");
  expect(
    evaluateLoopAttempt(state, 3, claim, undefined, {
      passed: true,
      detail: "Save retained the note",
    }),
  ).toMatchObject({
    status: "met",
    evidence: "Save retained the note",
  });
  expect(
    evaluateLoopAttempt(state, 3, { met: false, evidence: "Still broken" }, undefined, {
      passed: true,
      detail: "1 test passed",
    }),
  ).toMatchObject({ status: "retry", evidence: "Still broken" });
  expect(evaluateLoopAttempt(state, 2, undefined).status).toBe("limit");
  expect(
    evaluateLoopAttempt(state, 2, claim, "Turn failed", { passed: true, detail: "Passed" }).status,
  ).toBe("limit");
});
