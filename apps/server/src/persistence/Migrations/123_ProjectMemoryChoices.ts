import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { noteRecallParts } from "../../project/projectMemoryGraph.ts";
import { backfillProjectMemoryFacts } from "./121_ProjectMemory.ts";

export const rebuildProjectMemoryChoices = Effect.fn("rebuildProjectMemoryChoices")(function* (
  refreshMatching?: (text: string) => boolean,
) {
  const sql = yield* SqlClient.SqlClient;
  if (!refreshMatching) yield* sql`DELETE FROM poseidon_memory_facts`;
  yield* backfillProjectMemoryFacts(true, refreshMatching);
  let cursor = 0;
  for (;;) {
    const notes = yield* sql<{ rowId: number; text: string; recall: string | null }>`
      SELECT rowid AS rowId,text,recall_json AS recall FROM poseidon_memory_notes
      WHERE rowid>${cursor} ORDER BY rowid LIMIT 100
    `;
    for (const note of notes) {
      if (refreshMatching && !refreshMatching(note.text)) continue;
      const parts = noteRecallParts(note.text);
      if (parts !== note.recall)
        yield* sql`UPDATE poseidon_memory_notes SET recall_json=${parts} WHERE rowid=${note.rowId}`;
    }
    if (notes.length < 100) break;
    cursor = notes[notes.length - 1]!.rowId;
  }
});

export const refreshProjectMemoryChoices = rebuildProjectMemoryChoices();

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE poseidon_memory_facts ADD COLUMN choice_json TEXT`;
  yield* sql`ALTER TABLE poseidon_memory_notes ADD COLUMN recall_json TEXT`;
  // Older indexes omitted ordinary user corrections such as "Actually, use the new logo."
  yield* refreshProjectMemoryChoices;
});
