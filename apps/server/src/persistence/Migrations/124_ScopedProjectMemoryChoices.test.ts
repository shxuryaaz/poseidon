import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@poseidon/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";

const database = NodeSqliteClient.layer({ filename: ":memory:" });
const content = "Decision: Set the logo to gold for this mockup only.";
const savedAt = "2026-12-03";

it.effect(
  "refreshes existing choices and note recall while preserving authored text and message privacy",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: 123 });
      for (const [id, payload] of [
        ["user", { text: content }],
        [
          "guest",
          { text: "Decision: Use assets/guest.svg as the logo.", context: { guest: true } },
        ],
      ] as const) {
        yield* sql`INSERT INTO orchestration_v2_projection_messages
        (message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
        VALUES (${id},'thread','user',0,${savedAt},${savedAt},${JSON.stringify(payload)})`;
        yield* sql`INSERT INTO poseidon_memory_facts
        (message_id,thread_id,ordinal,kind,value,excerpt,updated_at,choice_json)
        VALUES (${id},'thread',0,'decision',${payload.text},${payload.text},${savedAt},'{"subject":"setting:logo"}')`;
      }
      for (const text of [content, "Plain note"]) {
        yield* sql`INSERT INTO poseidon_memory_notes
        (project_id,id,text,updated_at,recall_json)
        VALUES ('project',${text},${text},${savedAt},'[{"subject":"setting:logo"}]')`;
      }
      yield* runMigrations({ toMigrationInclusive: 124 });
      assert.deepStrictEqual(
        yield* sql`SELECT * FROM poseidon_memory_facts ORDER BY message_id,ordinal`,
        [],
      );
      assert.deepStrictEqual(
        yield* sql`SELECT text,updated_at,recall_json FROM poseidon_memory_notes ORDER BY text`,
        [
          { text: content, updated_at: savedAt, recall_json: "[]" },
          { text: "Plain note", updated_at: savedAt, recall_json: null },
        ],
      );
    }).pipe(Effect.provide(database)),
);

it.effect("builds the choices just once when upgrading from before schema 123", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* runMigrations({ toMigrationInclusive: 122 });
    yield* sql`INSERT INTO orchestration_v2_projection_messages
      (message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
      VALUES ('source','thread','user',0,${savedAt},${savedAt},'{"text":"Decision: Our logo color is viridian from now on."}')`;
    yield* sql`CREATE TEMP TABLE fact_builds (message_id TEXT)`;
    yield* sql`CREATE TEMP TRIGGER record_fact_build AFTER INSERT ON poseidon_memory_facts
      BEGIN INSERT INTO fact_builds VALUES (NEW.message_id); END`;
    yield* runMigrations({ toMigrationInclusive: 126 });
    assert.deepStrictEqual(yield* sql`SELECT message_id FROM fact_builds`, [
      { message_id: "source" },
    ]);
  }).pipe(Effect.provide(database)),
);
