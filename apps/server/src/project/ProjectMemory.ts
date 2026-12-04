import type { MessageId, ProjectId, RunId, ThreadId } from "@poseidon/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { ManagedProjectFolders } from "./ManagedProjectFolders.ts";
import {
  buildProjectMemoryGraph,
  extractMemoryFacts,
  noteTitle,
  noteRecallParts,
  projectDecision,
  topicKey,
  withoutTemporaryScope,
  type IndexedMemoryFact,
  type MemoryNote,
} from "./projectMemoryGraph.ts";

export class ProjectMemoryError extends Schema.TaggedError<ProjectMemoryError>()(
  "ProjectMemoryError",
  {
    status: Schema.Literals([400, 404]),
    message: Schema.String,
  },
) {}

const privateThread = (sql: SqlClient.SqlClient, alias: "t" | "parent" | "child") => {
  const payload = sql.literal(`${alias}.payload_json`);
  return sql`
    ${sql.literal(`${alias}.deleted_at`)} IS NULL
    AND json_extract(${payload},'$.linkOrigin') IS NULL
    AND json_extract(${payload},'$.guestShare') IS NULL
    AND json_extract(${payload},'$.delegatedFrom') IS NULL
    AND json_extract(${payload},'$.workflowRun') IS NULL
    AND json_extract(${payload},'$.lineage.workflowStep') IS NOT 1
  `;
};
const ownedThread = (sql: SqlClient.SqlClient, alias: "t" | "parent") => sql`
  ${privateThread(sql, alias)} AND json_extract(${sql.literal(alias + ".payload_json")},'$.lineage.relationshipToParent') IS NOT 'subagent'
`;
const eligibleThread = (sql: SqlClient.SqlClient) => sql`
  ${ownedThread(sql, "t")}
  AND (json_extract(t.payload_json,'$.lineage.sideChat') IS NOT 1 OR EXISTS (
    SELECT 1 FROM orchestration_v2_projection_threads AS parent
    WHERE parent.thread_id=json_extract(t.payload_json,'$.lineage.parentThreadId')
      AND parent.project_id=t.project_id AND ${ownedThread(sql, "parent")}
  ))
`;
const privateRunInputs = (sql: SqlClient.SqlClient, run: "r" | "run", sender = sql`NULL`) => sql`
  NOT EXISTS (SELECT 1 FROM orchestration_v2_projection_messages AS input
    WHERE input.run_id=${sql.literal(run + ".run_id")} AND input.thread_id=${sql.literal(run + ".thread_id")} AND input.role='user' AND (
      json_extract(input.payload_json,'$.context.guest') IS NOT NULL
      OR json_extract(input.payload_json,'$.linkedSender') IS NOT NULL
      OR json_extract(input.payload_json,'$.scheduledTaskId') IS NOT NULL
      OR json_extract(input.payload_json,'$.workflowScript') IS 1
      OR json_extract(input.payload_json,'$.idleCompaction') IS NOT NULL
      OR json_extract(input.payload_json,'$.delegatedCompletion') IS NOT NULL
      OR json_extract(input.payload_json,'$.notification') IS NOT NULL
      OR (json_extract(input.payload_json,'$.senderThreadId') IS NOT NULL AND
        json_extract(input.payload_json,'$.senderThreadId') IS NOT ${sender})
      OR (json_extract(input.payload_json,'$.senderThreadId') IS NULL AND
        coalesce(json_extract(input.payload_json,'$.createdBy'),'user')<>'user')
    ))
`;
const eligibleRun = (sql: SqlClient.SqlClient) => sql`
  (m.run_id IS NULL OR EXISTS (SELECT 1 FROM orchestration_v2_projection_runs AS r
    WHERE r.run_id = m.run_id AND r.thread_id=m.thread_id AND r.status NOT IN ('queued','cancelled','rolled_back')
    AND ${privateRunInputs(sql, "r")}))
`;
const sideChatParent = (sql: SqlClient.SqlClient) => sql`
  CASE WHEN json_extract(t.payload_json,'$.lineage.sideChat')=1
    THEN json_extract(t.payload_json,'$.lineage.parentThreadId') END AS parentThreadId
`;

const getProject = Effect.fn("ProjectMemory.getProject")(function* (projectId: ProjectId) {
  const sql = yield* SqlClient.SqlClient;
  const [project] = yield* sql<{ id: string; title: string; workspaceRoot: string }>`
    SELECT project_id AS id,title,workspace_root AS workspaceRoot
    FROM projection_projects WHERE project_id=${projectId} AND deleted_at IS NULL
  `;
  const managed = yield* ManagedProjectFolders;
  if (!project || (yield* managed.isScratchProject(projectId, project.workspaceRoot)))
    return yield* new ProjectMemoryError({ status: 404, message: "Project not found." });
  return project;
});

export const readProjectMemory = Effect.fn("ProjectMemory.read")(function* (
  projectId: ProjectId,
  search?: string,
) {
  const sql = yield* SqlClient.SqlClient;
  const query = search?.trim().slice(0, 200).toLowerCase() ?? "";
  return yield* sql.withTransaction(
    Effect.gen(function* () {
      const project = yield* getProject(projectId);
      const threads = yield* sql<{ id: ThreadId; title: string; parentThreadId: ThreadId | null }>`
      SELECT t.thread_id AS id,t.title,${sideChatParent(sql)} FROM orchestration_v2_projection_threads AS t
      WHERE t.project_id=${projectId} AND ${eligibleThread(sql)}
        ${query ? sql`AND instr(lower(t.title),${query})>0` : sql``}
      ORDER BY t.updated_at DESC,t.thread_id LIMIT 96
    `;
      const records = yield* sql<IndexedMemoryFact>`
      SELECT f.message_id AS messageId,f.thread_id AS threadId,t.title AS threadTitle,
        ${sideChatParent(sql)},f.ordinal,f.kind,f.value,f.excerpt,f.updated_at AS updatedAt,m.rowid AS seq,m.role='user' AS authored
      FROM orchestration_v2_projection_threads AS t
      JOIN poseidon_memory_facts AS f ON f.thread_id=t.thread_id
      JOIN orchestration_v2_projection_messages AS m ON m.message_id=f.message_id AND m.thread_id=t.thread_id
      WHERE t.project_id=${projectId} AND ${eligibleThread(sql)} AND ${eligibleRun(sql)}
        ${query ? sql`AND (instr(lower(f.value),${query})>0 OR instr(lower(f.excerpt),${query})>0 OR instr(lower(t.title),${query})>0)` : sql``}
      ORDER BY f.updated_at DESC,f.message_id DESC,f.ordinal LIMIT 320
    `;
      const notes = yield* sql<MemoryNote>`
      SELECT id,text,updated_at AS updatedAt,rowid AS seq FROM poseidon_memory_notes WHERE project_id=${projectId}
      ${query ? sql`AND instr(lower(text),${query})>0` : sql``}
      ORDER BY updated_at DESC,id LIMIT 100
    `;
      const annotated = notes.map((note) => ({
        ...note,
        facts: extractMemoryFacts(note.text, "user"),
      }));
      const topicKeys = [
        ...new Set(
          [...records, ...annotated.flatMap((note) => note.facts)]
            .filter((fact) => fact.kind === "topic")
            .map((fact) => topicKey(fact.value)),
        ),
      ];
      const linked = topicKeys.length
        ? yield* sql<MemoryNote>`
        SELECT id,text,updated_at AS updatedAt,rowid AS seq FROM poseidon_memory_notes WHERE project_id=${projectId}
          AND title_key IN (SELECT value FROM json_each(${encodeTokens(topicKeys)}))
        GROUP BY title_key HAVING COUNT(*)=1
      `
        : [];
      return buildProjectMemoryGraph(project, threads, records, annotated, linked);
    }),
  );
});

export const saveProjectMemoryNote = Effect.fn("ProjectMemory.saveNote")(function* (
  projectId: ProjectId,
  noteId: string | undefined,
  text: string,
) {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql.withTransaction(
    Effect.gen(function* () {
      yield* getProject(projectId);
      const content = text.trim();
      if (!content || content.length > 2000) {
        return yield* new ProjectMemoryError({
          status: 400,
          message: "A memory note must contain 1 to 2,000 characters.",
        });
      }
      if (noteId !== undefined) {
        const rows = yield* sql<{ id: string }>`
        UPDATE poseidon_memory_notes SET text=${content}, title_key=${topicKey(noteTitle(content))}, recall_json=${noteRecallParts(content)}, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE project_id=${projectId} AND id=${noteId} RETURNING id
      `;
        if (!rows[0])
          return yield* new ProjectMemoryError({ status: 404, message: "Memory note not found." });
        return rows[0].id;
      }
      const rows = yield* sql<{ id: string }>`
      INSERT INTO poseidon_memory_notes(project_id,id,text,title_key,recall_json,updated_at)
      VALUES (${projectId},lower(hex(randomblob(16))),${content},${topicKey(noteTitle(content))},${noteRecallParts(content)},strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      RETURNING id
    `;
      return rows[0]!.id;
    }),
  );
});

export const deleteProjectMemoryNote = Effect.fn("ProjectMemory.deleteNote")(function* (
  projectId: ProjectId,
  noteId: string,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql.withTransaction(
    Effect.gen(function* () {
      yield* getProject(projectId);
      const rows = yield* sql<{ id: string }>`
      DELETE FROM poseidon_memory_notes WHERE project_id=${projectId} AND id=${noteId} RETURNING id
    `;
      if (!rows[0])
        return yield* new ProjectMemoryError({ status: 404, message: "Memory note not found." });
    }),
  );
});

const encodeTokens = Schema.encodeSync(Schema.fromJsonString(Schema.Array(Schema.String)));
const encodeRecall = Schema.encodeSync(
  Schema.fromJsonString(
    Schema.Array(
      Schema.Struct({
        source: Schema.String,
        text: Schema.String,
      }),
    ),
  ),
);

const commonPromptWords = new Set([
  "about",
  "need",
  "with",
  "this",
  "that",
  "what",
  "from",
  "have",
  "please",
  "should",
  "would",
  "could",
  "make",
  "project",
  "remember",
  "there",
  "they",
  "your",
  "work",
  "then",
  "also",
]);

const memoryEntries = Effect.fn("ProjectMemory.recall")(function* (
  projectId: ProjectId,
  currentThreadId: ThreadId,
  prompt: string,
  senderThreadId?: ThreadId,
  changedMessageId?: MessageId,
) {
  const sql = yield* SqlClient.SqlClient;
  // A helper may read a small handoff only when every local delegation leads back to an
  // owned chat. A shared parent, a linked machine or a task started by a guest breaks the chain.
  const [current] = yield* sql<{ workspaceRoot: string; owner: string }>`
    WITH RECURSIVE ancestors(id) AS (
      SELECT t.thread_id FROM orchestration_v2_projection_threads t
      WHERE t.thread_id=${currentThreadId} AND t.project_id=${projectId} AND ${privateThread(sql, "t")}
        ${
          senderThreadId
            ? sql`AND json_extract(t.payload_json,'$.lineage.relationshipToParent')='subagent'
          AND json_extract(t.payload_json,'$.lineage.parentThreadId')=${senderThreadId}`
            : sql``
        }
      UNION
      SELECT parent.thread_id FROM ancestors a
      JOIN orchestration_v2_projection_threads child ON child.thread_id=a.id
      JOIN orchestration_v2_projection_subagents task ON task.child_thread_id=child.thread_id AND task.origin='app_owned'
      JOIN orchestration_v2_projection_threads parent ON parent.thread_id=task.thread_id AND parent.project_id=${projectId}
      JOIN orchestration_v2_projection_runs r ON r.run_id=task.run_id AND r.thread_id=parent.thread_id
      WHERE json_extract(child.payload_json,'$.lineage.relationshipToParent')='subagent'
        AND json_extract(child.payload_json,'$.lineage.parentThreadId')=parent.thread_id AND ${privateThread(sql, "parent")}
        AND EXISTS (SELECT 1 FROM orchestration_v2_projection_messages input WHERE input.run_id=r.run_id AND input.role='user')
        AND ${privateRunInputs(
          sql,
          "r",
          sql`CASE WHEN json_extract(parent.payload_json,'$.lineage.relationshipToParent')='subagent'
          THEN json_extract(parent.payload_json,'$.lineage.parentThreadId') END`,
        )}

    )
    SELECT p.workspace_root AS workspaceRoot,t.thread_id AS owner FROM ancestors a
    JOIN orchestration_v2_projection_threads t ON t.thread_id=a.id
    JOIN projection_projects p ON p.project_id=t.project_id AND p.deleted_at IS NULL
    WHERE ${eligibleThread(sql)} LIMIT 1
  `;
  const managedFolders = yield* ManagedProjectFolders;
  if (!current || (yield* managedFolders.isScratchProject(projectId, current.workspaceRoot)))
    return "";
  const helper = current.owner !== currentThreadId;
  const words = [
    ...new Set(
      (
        prompt
          .slice(0, 4096)
          .toLowerCase()
          .match(/[\p{L}\p{N}_-]{3,}/gu) ?? []
      ).filter((word) => !commonPromptWords.has(word)),
    ),
  ].slice(0, 12);
  const resume =
    /\b(?:continue|resume|recap|pick up|left off|where are we|what.{0,4} next|catch me up|remember)\b/i.test(
      prompt,
    );
  const requestChoices = senderThreadId
    ? []
    : extractMemoryFacts(withoutTemporaryScope(prompt), "user")
        .filter((fact) => fact.kind === "decision")
        .map((fact) => projectDecision(fact.value))
        .flatMap((choice) =>
          choice && (choice.revision || choice.slot)
            ? [choice.subject, ...(choice.previous ? [choice.previous] : [])]
            : [],
        );
  const rows = yield* sql<{ text: string; origin: string; source: string }>`
    WITH candidates AS (
      SELECT json_extract(part.value,'$.text') AS text,'note' AS origin,n.id AS source,n.updated_at AS updated,
        'n:'||n.id||':'||part.key AS id,n.rowid AS seq,part.key AS ordinal,1 AS manual,1 AS authored,
        part.value AS choice,0 AS ownPrompt,NULL AS messageId
      FROM poseidon_memory_notes n, json_each(coalesce(n.recall_json,json_array(json_object('text',n.text)))) part
      WHERE n.project_id=${projectId}
      UNION ALL
      SELECT coalesce(json_extract(f.choice_json,'$.text'),f.value),f.kind,t.title,f.updated_at,
        'f:'||f.message_id||':'||f.ordinal,m.rowid,f.ordinal,0,m.role='user',f.choice_json,
        t.thread_id=${currentThreadId} AND trim(json_extract(m.payload_json,'$.text'))=${prompt.trim()},f.message_id
      FROM orchestration_v2_projection_threads t
      JOIN poseidon_memory_facts f ON f.thread_id=t.thread_id
      JOIN orchestration_v2_projection_messages m ON m.message_id=f.message_id AND m.thread_id=t.thread_id
      WHERE t.project_id=${projectId} AND ${eligibleThread(sql)} AND ${eligibleRun(sql)}
    ), choices AS MATERIALIZED (
      SELECT *,json_extract(choice,'$.subject') AS subject,json_extract(choice,'$.previous') AS previous,
        coalesce(json_extract(choice,'$.revision'),0) AND authored AS revised FROM candidates
    ), changed AS (
      SELECT DISTINCT subject FROM choices WHERE authored=1 AND (revised=1 OR json_extract(choice,'$.slot')=1)
    ), updates AS (
      SELECT c.*,lag(c.text) OVER (PARTITION BY c.subject ORDER BY c.updated,c.seq,c.ordinal,c.id) AS priorText
      FROM choices c JOIN changed ON changed.subject=c.subject WHERE c.authored=1 AND (c.manual=1 OR c.origin='decision')
    ), replaced(subject,updated,seq,ordinal,id) AS (
      SELECT subject,updated,seq,ordinal,id FROM updates
      UNION ALL SELECT previous,updated,seq,ordinal,id FROM updates WHERE previous IS NOT NULL
    ), revisions AS (
      SELECT id FROM updates WHERE revised=1 OR priorText<>text
    ), ranked AS (
      SELECT c.*, c.id IN (SELECT id FROM revisions) AS changedChoice, (SELECT count(*) FROM json_each(${encodeTokens(words)}) term
        WHERE instr(lower(c.text),term.value)>0) AS matches
      FROM choices c WHERE NOT c.ownPrompt AND (
        c.subject IS NULL OR (c.subject NOT IN (SELECT value FROM json_each(${encodeTokens(requestChoices)}))
        AND NOT EXISTS (SELECT 1 FROM replaced r WHERE r.subject=c.subject AND r.id<>c.id
          AND (c.authored=0 OR (r.updated,r.seq,r.ordinal,r.id)>(c.updated,c.seq,c.ordinal,c.id)))))
      ${helper ? sql`AND c.authored=1 AND c.subject IS NOT NULL AND (c.origin='decision' OR c.manual=1)` : sql``}
      ${changedMessageId ? sql`AND c.messageId=${changedMessageId} AND c.id IN (SELECT id FROM revisions) AND ${helper ? 1 : 0}=1` : sql``}
    )
    SELECT text,origin,source FROM ranked
    WHERE manual=1 OR matches>0 OR changedChoice=1 OR (${resume ? 1 : 0}=1 AND origin='decision')
    GROUP BY origin,text
    ORDER BY (matches>0) DESC,changedChoice DESC,manual DESC,(origin='decision') DESC,matches DESC,MAX(updated) DESC,source ASC LIMIT 10
  `;
  const entries: Array<{ source: string; text: string }> = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const label =
      row.origin === "file" ? "File reference: " : row.origin === "topic" ? "Linked topic: " : "";
    const text = label + row.text.slice(0, 580);
    if (seen.has(text)) continue;
    seen.add(text);
    const entry = {
      source: row.origin === "note" ? "Project note" : row.source.slice(0, 90),
      text,
    };
    if (encodeRecall([...entries, entry]).length > 3000) break;
    entries.push(entry);
  }
  return entries.length ? encodeRecall(entries) : "";
});

export const recallProjectMemory = (
  projectId: ProjectId,
  threadId: ThreadId,
  prompt: string,
  sender?: ThreadId,
) => memoryEntries(projectId, threadId, prompt, sender);

// Look up the source again after commit. A newer correction, cancellation, or changed privacy
// setting can invalidate an update between the original message and this notification.
export const activeHelperCorrections = Effect.fn("ProjectMemory.activeHelperCorrections")(
  function* (messageId: MessageId) {
    const sql = yield* SqlClient.SqlClient;
    const targets = yield* sql<{
      projectId: ProjectId;
      threadId: ThreadId;
      parent: ThreadId;
      runId: RunId;
    }>`
    SELECT DISTINCT t.project_id AS projectId,child.thread_id AS threadId,task.thread_id AS parent,run.run_id AS runId
    FROM poseidon_memory_facts change
    JOIN orchestration_v2_projection_threads t ON t.thread_id=change.thread_id
    JOIN orchestration_v2_projection_messages m ON m.message_id=change.message_id AND m.thread_id=t.thread_id
    JOIN orchestration_v2_projection_threads child ON child.project_id=t.project_id AND child.archived_at IS NULL
    JOIN orchestration_v2_projection_subagents task ON task.child_thread_id=child.thread_id AND task.origin='app_owned'
    JOIN orchestration_v2_projection_runs run ON run.thread_id=child.thread_id AND run.status='running'
    JOIN orchestration_v2_projection_messages input ON input.message_id=json_extract(run.payload_json,'$.userMessageId')
      AND input.thread_id=child.thread_id AND input.role='user'
    WHERE change.message_id=${messageId} AND (json_extract(change.choice_json,'$.revision')=1 OR json_extract(change.choice_json,'$.slot')=1) AND m.role='user'
      AND json_extract(m.payload_json,'$.createdBy')='user'
      AND json_extract(m.payload_json,'$.creationSource') IN ('web','mobile')
      AND ${eligibleThread(sql)} AND ${eligibleRun(sql)} AND ${privateThread(sql, "child")}
      AND task.status NOT IN ('completed','failed','cancelled','interrupted')
      AND (json_extract(input.payload_json,'$.senderThreadId')=task.thread_id
        OR (json_extract(input.payload_json,'$.senderThreadId') IS NULL AND json_extract(input.payload_json,'$.createdBy')='user'
          AND json_extract(input.payload_json,'$.creationSource') IN ('web','mobile')))
      AND ${privateRunInputs(sql, "run", sql`task.thread_id`)}
  `;
    const changes: Array<{ threadId: ThreadId; runId: RunId; entries: string }> = [];
    for (const target of targets) {
      const entries = yield* memoryEntries(
        target.projectId,
        target.threadId,
        "",
        target.parent,
        messageId,
      );
      if (entries) changes.push({ threadId: target.threadId, runId: target.runId, entries });
    }
    return changes;
  },
);
