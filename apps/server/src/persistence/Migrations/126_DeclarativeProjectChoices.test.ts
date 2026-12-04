import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@poseidon/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";

it.effect.each([124, 125] as const)(
  "restores a user's enduring project choice from an existing %i database",
  (previous) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: previous });
      const text = "Viridian is our logo color from now on.";
      const scoped = "Keep the blue logo for this project.";
      const savedAt = "2026-12-03";
      for (const [id, payload] of [
        ["mine", { text }],
        ["scoped", { text: scoped }],
        ["guest", { text, context: { guest: true } }],
        ["helper", { text, senderThreadId: "child" }],
        ["elsewhere", { text: "The meeting is over." }],
      ] as const) {
        yield* sql`INSERT INTO orchestration_v2_projection_messages
          (message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
          VALUES (${id},'thread','user',0,${savedAt},${savedAt},${JSON.stringify(payload)})`;
      }
      yield* sql`INSERT INTO poseidon_memory_facts
        (message_id,thread_id,ordinal,kind,value,excerpt,updated_at)
        VALUES ('elsewhere','thread',0,'topic','retained','retained',${savedAt})`;
      yield* sql`INSERT INTO poseidon_memory_facts
        (message_id,thread_id,ordinal,kind,value,excerpt,updated_at,choice_json)
        VALUES ('scoped','thread',0,'decision',${scoped},${scoped},${savedAt},'{"subject":"setting:logo for this project"}')`;
      const note = "The viridian logo is our **default for this project**.";
      yield* sql`INSERT INTO poseidon_memory_notes (project_id,id,text,updated_at)
        VALUES ('project','note',${note},${savedAt})`;

      yield* runMigrations({ toMigrationInclusive: 126 });
      assert.deepStrictEqual(
        yield* sql`SELECT message_id,value,json_extract(choice_json,'$.subject') AS subject
          FROM poseidon_memory_facts ORDER BY message_id,ordinal`,
        [
          { message_id: "elsewhere", value: "retained", subject: null },
          { message_id: "mine", value: text, subject: "setting:logo color" },
          { message_id: "scoped", value: scoped, subject: "setting:logo" },
        ],
      );
      assert.deepStrictEqual(
        yield* sql`SELECT text,updated_at,json_type(recall_json,'$[0].subject') AS subject_type
          FROM poseidon_memory_notes`,
        [{ text: note, updated_at: savedAt, subject_type: "text" }],
      );
    }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
