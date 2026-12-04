import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { memoryFactRows, insertMemoryFacts } from "../../project/projectMemoryIndex.ts";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE poseidon_memory_notes (
      project_id TEXT NOT NULL, id TEXT NOT NULL, text TEXT NOT NULL,
      updated_at TEXT NOT NULL, PRIMARY KEY (project_id, id)
    )
  `;
  yield* sql`
    CREATE TABLE poseidon_memory_facts (
      message_id TEXT NOT NULL, thread_id TEXT NOT NULL, ordinal INTEGER NOT NULL,
      kind TEXT NOT NULL, value TEXT NOT NULL, excerpt TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (message_id, ordinal)
    )
  `;
  yield* sql`CREATE INDEX poseidon_memory_facts_thread_idx ON poseidon_memory_facts(thread_id, updated_at DESC)`;
  yield* sql`
    CREATE TRIGGER poseidon_memory_message_delete AFTER DELETE ON orchestration_v2_projection_messages
    BEGIN DELETE FROM poseidon_memory_facts WHERE message_id = OLD.message_id; END
  `;
  yield* sql`
    CREATE TRIGGER poseidon_memory_message_update AFTER UPDATE OF payload_json, streaming ON orchestration_v2_projection_messages
    WHEN OLD.streaming = 0
    BEGIN DELETE FROM poseidon_memory_facts WHERE message_id = OLD.message_id; END
  `;
  yield* sql`
    CREATE TRIGGER poseidon_memory_project_delete AFTER DELETE ON projection_projects
    BEGIN DELETE FROM poseidon_memory_notes WHERE project_id = OLD.project_id; END
  `;
  yield* backfillProjectMemoryFacts(false);
});

export const backfillProjectMemoryFacts = Effect.fn("backfillProjectMemoryFacts")(function* (
  currentSchema: boolean,
  refreshMatching?: (text: string) => boolean,
) {
  const sql = yield* SqlClient.SqlClient;
  let lastId = "";
  for (;;) {
    const rows = yield* sql<{
      message_id: string;
      thread_id: string;
      role: string;
      text: string;
      updated_at: string;
    }>`
      SELECT message_id, thread_id, role, substr(json_extract(payload_json,'$.text'),1,16384) AS text, updated_at
      FROM orchestration_v2_projection_messages
      WHERE message_id > ${lastId} AND streaming = 0 AND role IN ('user','assistant')
        AND json_valid(payload_json) AND json_type(payload_json,'$.text') = 'text'
        AND (role <> 'user' OR COALESCE(json_extract(payload_json,'$.createdBy'),'user')='user')
        AND json_extract(payload_json,'$.senderThreadId') IS NULL
        AND json_extract(payload_json,'$.linkedSender') IS NULL
        AND json_extract(payload_json,'$.context.guest') IS NULL
        AND json_extract(payload_json,'$.notification') IS NULL
        AND json_extract(payload_json,'$.idleCompaction') IS NULL
        AND json_extract(payload_json,'$.scheduledTaskId') IS NULL
        AND json_extract(payload_json,'$.workflowScript') IS NOT 1
        AND json_extract(payload_json,'$.delegatedCompletion') IS NULL
      ORDER BY message_id LIMIT 100
    `;
    const selected = refreshMatching ? rows.filter((row) => refreshMatching(row.text)) : rows;
    if (refreshMatching && selected.length) {
      const ids = selected.map((row) => row.message_id);
      yield* sql`DELETE FROM poseidon_memory_facts WHERE ${sql.in("message_id", ids)}`;
    }
    const facts = selected.flatMap((row) =>
      memoryFactRows(row.message_id, row.thread_id, row.role, row.text, row.updated_at),
    );
    for (let i = 0; i < facts.length; i += 100)
      yield* insertMemoryFacts(sql, facts.slice(i, i + 100), currentSchema);
    if (rows.length < 100) break;
    lastId = rows[rows.length - 1]!.message_id;
  }
});
