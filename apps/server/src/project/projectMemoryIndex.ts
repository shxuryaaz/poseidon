import type * as SqlClient from "effect/sql/SqlClient";
import * as Effect from "effect/Effect";
import * as Arr from "effect/Array";

import { extractMemoryFacts, projectDecision } from "./projectMemoryGraph.ts";

export function memoryFactRows(
  messageId: string,
  threadId: string,
  role: string,
  text: string,
  updatedAt: string,
) {
  if (role !== "user" && role !== "assistant") return [];
  const facts = extractMemoryFacts(text, role);
  const decisions = facts
    .filter((fact) => fact.kind === "decision")
    .map((fact) => ({ text: fact.value, choice: projectDecision(fact.value) }));
  return facts.map((fact, ordinal) => {
    // An old asset mentioned only as part of a replaced choice must not return as a separate hint.
    const citedBy = decisions.filter(
      (decision) => decision.choice && decision.text.includes(fact.excerpt),
    );
    const choice =
      fact.kind === "decision"
        ? projectDecision(fact.value)
        : citedBy.length === 1
          ? { subject: citedBy[0]!.choice!.subject }
          : undefined;
    return {
      message_id: messageId,
      thread_id: threadId,
      ordinal,
      kind: fact.kind,
      value: fact.value,
      excerpt: fact.excerpt,
      updated_at: updatedAt,
      choice_json: choice ? JSON.stringify(choice) : null,
    };
  });
}

export const insertMemoryFacts = (
  sql: SqlClient.SqlClient,
  facts: ReturnType<typeof memoryFactRows>,
  currentSchema = true,
) => {
  const rows = currentSchema ? facts : facts.map(({ choice_json: _choice, ...fact }) => fact);
  return Arr.isArrayNonEmpty(rows)
    ? sql`INSERT INTO poseidon_memory_facts ${sql.insert(rows)}`.pipe(Effect.asVoid)
    : Effect.void;
};
