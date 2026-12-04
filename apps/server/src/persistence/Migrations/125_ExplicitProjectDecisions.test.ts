import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@poseidon/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";

it.effect("recovers missed project decisions and removes indexed examples on a 124 database", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* runMigrations({ toMigrationInclusive: 124 });
    const label = "- **Project Decision:** Set the logo to silver.";
    const spoken = "For this project, set the font to Arial.";
    const nested = "Sample:\nDecision: Set the logo to pink.";
    const question = "Decision: Should we replace the logo?";
    const savedAt = "2026-12-03";
    for (const [id, payload] of [
      ["labeled", { text: label }],
      ["spoken", { text: spoken }],
      ["nested", { text: nested }],
      ["question", { text: question }],
      ["untouched", { text: "Use the new badge." }],
      ["guest", { text: label, context: { guest: true } }],
    ] as const) {
      yield* sql`INSERT INTO orchestration_v2_projection_messages
        (message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
        VALUES (${id},'thread','user',0,${savedAt},${savedAt},${JSON.stringify(payload)})`;
    }
    for (const id of ["nested", "question", "untouched"]) {
      yield* sql`INSERT INTO poseidon_memory_facts
        (message_id,thread_id,ordinal,kind,value,excerpt,updated_at)
        VALUES (${id},'thread',0,'decision','previously indexed','previously indexed',${savedAt})`;
    }
    const note = spoken + "\nUse a pink logo for this mockup only.";
    yield* sql`INSERT INTO poseidon_memory_notes (project_id,id,text,updated_at)
      VALUES ('project','note',${note},${savedAt})`;

    yield* runMigrations({ toMigrationInclusive: 125 });
    assert.deepStrictEqual(
      yield* sql`SELECT message_id, json_extract(choice_json,'$.subject') AS subject, value
        FROM poseidon_memory_facts ORDER BY message_id, ordinal`,
      [
        {
          message_id: "labeled",
          subject: "setting:logo",
          value: "Project Decision: Set the logo to silver.",
        },
        { message_id: "spoken", subject: "setting:font", value: spoken },
        { message_id: "untouched", subject: null, value: "previously indexed" },
      ],
    );
    assert.deepStrictEqual(
      yield* sql`SELECT text, updated_at, json_extract(recall_json,'$[0].subject') AS subject,
        json_array_length(recall_json) AS parts FROM poseidon_memory_notes`,
      [{ text: note, updated_at: savedAt, subject: "setting:font", parts: 1 }],
    );
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
