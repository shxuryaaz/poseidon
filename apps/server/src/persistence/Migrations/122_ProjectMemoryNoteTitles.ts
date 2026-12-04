import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { noteTitle, topicKey } from "../../project/projectMemoryGraph.ts";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE poseidon_memory_notes ADD COLUMN title_key TEXT NOT NULL DEFAULT ''`;
  let cursor = 0;
  for (;;) {
    const rows = yield* sql<{ rowId: number; text: string }>`
      SELECT rowid AS rowId,text FROM poseidon_memory_notes WHERE rowid>${cursor} ORDER BY rowid LIMIT 100
    `;
    for (const row of rows)
      yield* sql`UPDATE poseidon_memory_notes SET title_key=${topicKey(noteTitle(row.text))} WHERE rowid=${row.rowId}`;
    if (rows.length < 100) break;
    cursor = rows[rows.length - 1]!.rowId;
  }
  yield* sql`CREATE INDEX poseidon_memory_notes_title_idx ON poseidon_memory_notes(project_id,title_key)`;
  yield* sql`CREATE INDEX poseidon_memory_notes_recent_idx ON poseidon_memory_notes(project_id,updated_at DESC,id)`;
});
