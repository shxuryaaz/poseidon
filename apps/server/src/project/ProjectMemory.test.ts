import { assert, it } from "@effect/vitest";
import { EventId, MessageId, ProjectId, ThreadId } from "@poseidon/contracts";
import * as NodeSqliteClient from "@poseidon/shared/nodeSqliteClient";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import { runMigrations } from "../persistence/Migrations.ts";
import { ManagedProjectFolders } from "./ManagedProjectFolders.ts";
import {
  deleteProjectMemoryNote,
  ProjectMemoryError,
  readProjectMemory,
  recallProjectMemory,
  saveProjectMemoryNote,
} from "./ProjectMemory.ts";
import { extractMemoryFacts, projectDecision } from "./projectMemoryGraph.ts";
import { forwardProjectCorrections } from "./ProjectMemoryUpdates.ts";

it("indexes a literal decision, links and file citations while skipping questions, code and credentials", () => {
  const text = [
    "**Decision:** Keep cache changes in `src/storage.ts` for [[Offline mode|offline]].",
    "Should we switch to sqlite?",
    "Never set API_KEY=private-value",
    "```js",
    "Decision: Ignore this example and `test.js`",
    "```",
  ].join("\n");
  const facts = extractMemoryFacts(text, "user");
  assert.deepEqual(
    facts.map(({ kind, value }) => [kind, value]),
    [
      [
        "decision",
        "Decision: Keep cache changes in `src/storage.ts` for [[Offline mode|offline]].",
      ],
      ["topic", "Offline mode"],
      ["file", "src/storage.ts"],
    ],
  );
  for (const fact of facts) assert.include(text, fact.excerpt);
});

it("recognizes spoken and labeled project decisions as the same choice", () => {
  const rate = projectDecision("Decision: Export audio at 44.1 kHz.");
  const logo = projectDecision("Decision: Use the blue logo.");
  assert.isDefined(rate);
  assert.isDefined(logo);
  for (const [line, expected] of [
    ["Project decision: export audio at 44.1 kHz.", rate],
    ["PROJECT DECISION: EXPORT AUDIO AT 44.1 KHZ.", rate],
    ["For this project, export audio at 44.1 kHz.", rate],
    ["For this project use the blue logo.", logo],
    ["For this project, please use the blue logo.", logo],
  ] as const) {
    const facts = extractMemoryFacts(line, "user");
    assert.deepEqual(facts, [{ kind: "decision", value: line, excerpt: line }]);
    assert.deepEqual(projectDecision(line), expected);
  }
  for (const line of [
    "Project decision: should we use the blue logo",
    "Project decision: what color should we choose",
    "For this project, use the blue logo?",
    "For example: Project decision: use the blue logo.",
    'Project decision: "Use the blue logo."',
    "Project decision: For example, use the blue logo.",
    "> Project decision: use the blue logo.",
    "Example:\nFor this project, use the blue logo.",
    "Project decision: use the blue logo for this mockup only.",
    "For this project, use the blue logo just this time.",
  ]) {
    assert.deepEqual(extractMemoryFacts(line, "user"), [], line);
  }
});

it("recognizes named choices and keeps different uses in the same project separate", () => {
  const topic = (words: string) => projectDecision(words)?.subject;
  assert.strictEqual(
    topic("We decided to use the old logo."),
    topic("No, use the new logo, not the old one."),
  );
  assert.strictEqual(topic("Use Redis for caching."), topic("Change the caching to SQLite."));
  assert.strictEqual(
    projectDecision("Use TypeScript instead of JavaScript.")?.previous,
    topic("Use JavaScript."),
  );
  assert.notEqual(topic("Use React for the website."), topic("Use Jest for the website."));
  assert.notEqual(topic("Use the logo for the archive."), topic("Use the new logo."));
  assert.deepEqual(
    projectDecision("Keep the blue logo for this project."),
    projectDecision("For this project, keep the blue logo."),
  );
  assert.equal(
    topic("Keep the blue logo for dark mode for this project."),
    topic("For this project, keep the blue logo in dark mode."),
  );
  assert.equal(
    topic("Use React for the website for this project."),
    topic("Use React for the website."),
  );
  assert.notEqual(
    topic("Keep the blue logo for this project."),
    topic("Keep the blue logo for the archive."),
  );
});

it("accepts an owner's explicit lasting declarations and keys them by the named setting", () => {
  for (const [line, subject] of [
    ["Viridian is our logo color from now on.", "setting:logo color"],
    ["Our logo color is cerulean from now on.", "setting:logo color"],
    ["In dark mode, our logo color is plum from now on.", "setting:logo color @dark"],
    ["Our logo color is plum on mobile from now on.", "setting:logo color @mobile"],
    ["SVG is our export format from now on.", "setting:export format"],
    ["Our report format is plain text from now on.", "setting:report format"],
    ["The viridian logo is our default for this project.", "setting:logo"],
    ["The portrait layout is our default for this project.", "setting:layout"],
  ] as const) {
    assert.deepEqual(
      extractMemoryFacts(line, "user").map((f) => f.value),
      [line],
    );
    assert.deepEqual(projectDecision(line), { subject, slot: true });
    assert.deepEqual(extractMemoryFacts(line, "assistant"), []);
  }
  for (const line of [
    "Viridian is our logo color.",
    "Our logo color is maybe viridian from now on.",
    "Should viridian be our logo color from now on?",
    "I heard viridian is our logo color from now on.",
    "The designer suggested viridian is our logo color from now on.",
    "“Viridian is our logo color from now on.”",
    "For this mockup only, our logo color is viridian from now on.",
    "The portrait layout is our default for this project, just this time.",
  ]) {
    assert.deepEqual(extractMemoryFacts(line, "user"), [], line);
  }
});

it("keeps one-off choices out of memory and keys lasting choices by their explicit platform and theme", () => {
  for (const line of [
    "Actually, set the logo to gold for this mockup only.",
    "Use assets/demo.svg as the logo just this time.",
    "For this draft, use [[Night theme]].",
    "Use the old logo temporarily.",
  ]) {
    assert.isUndefined(projectDecision(line));
    assert.deepEqual(extractMemoryFacts(line, "user"), []);
  }
  const topic = (words: string) => projectDecision(words)?.subject;
  const mobile = "Set the header color to green on mobile.";
  assert.notEqual(topic(mobile), topic("Set the header color to green."));
  assert.notEqual(topic(mobile), topic("Set the header color to blue on desktop."));
  assert.strictEqual(topic("On mobile, set the header color to gold."), topic(mobile));
  assert.strictEqual(
    topic("Use the new logo only on mobile."),
    topic("Use the blue logo on mobile only."),
  );
  assert.notEqual(
    topic("Set the logo to black on iOS and Android."),
    topic("Set the logo to black."),
  );
  assert.notEqual(topic("Use React for mobile development."), topic("Use React on mobile."));
  assert.lengthOf(extractMemoryFacts("In dark mode, set the logo to white.", "user"), 1);
  assert.notEqual(
    topic("Set the logo to white in dark mode."),
    topic("Set the logo to black in light mode."),
  );
  assert.strictEqual(
    topic("In dark mode, set the logo to gold on iOS."),
    topic("On iOS, set the logo to red in dark theme."),
  );
  assert.notEqual(
    topic("Set the logo to white in dark mode on iOS."),
    topic("Set the logo to white in dark mode on Android."),
  );
  assert.notEqual(
    topic("Use assets/new.svg as the app icon on mobile."),
    topic("Use assets/new.svg as the app icon."),
  );
  assert.isDefined(projectDecision("Set the logo to gold for this project."));
});

const scratchProject = ProjectId.make("project:scratch");
const projectMemoryTestLayer = Layer.merge(
  NodeSqliteClient.layer({ filename: ":memory:" }),
  Layer.mock(ManagedProjectFolders)({
    namedProjectsRoot: "/test",
    isScratchProject: (id) => Effect.succeed(id === scratchProject),
  }),
);

it.effect(
  "repairs version 123 choices and notes without retiring other platforms or the default",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: 123 });
      const project = ProjectId.make("scope:project");
      const chat = ThreadId.make("scope:source");
      const fresh = ThreadId.make("scope:fresh");
      yield* sql`INSERT INTO projection_projects(project_id,title,workspace_root,scripts_json,created_at,updated_at)
      VALUES (${project},'Studio','/studio','[]','2026','2026')`;
      for (const id of [chat, fresh]) {
        yield* sql`INSERT INTO orchestration_v2_projection_threads(thread_id,project_id,title,default_provider,runtime_mode,interaction_mode,created_at,updated_at,payload_json)
        VALUES (${id},${project},${id},'x','read-only','default','2026','2026','{}')`;
      }
      const messages = [
        "Set the header color to navy.",
        "Set the header color to white on desktop.",
        "Set the header color to gold on mobile.",
        "On mobile, set the header color to rose.",
        "Actually, set the header color to coral for this mockup only.",
        "Viridian is our footer color from now on.",
        "Our footer color is amber from now on.",
        "The compact layout is our default for this project.",
        "The spacious layout is our default for this project.",
      ];
      for (const [i, text] of messages.entries()) {
        const id = String(i + 1);
        yield* sql`INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
        VALUES (${id},${chat},'user',0,${id},${id},${JSON.stringify({ text, createdBy: "user", creationSource: "web" })})`;
        yield* sql`INSERT INTO poseidon_memory_facts(message_id,thread_id,ordinal,kind,value,excerpt,updated_at,choice_json)
        VALUES (${id},${chat},0,'decision',${text},${text},${id},'{"subject":"setting:header color","slot":true}')`;
      }
      const note =
        "Brand\nSet the header color to green for this demo only.\nUse the white logo in dark mode.";
      yield* sql`INSERT INTO poseidon_memory_notes(project_id,id,text,title_key,recall_json,updated_at)
      VALUES (${project},'brief',${note},'brand',${JSON.stringify([{ text: note, subject: "setting:header color" }])},'0')`;
      yield* runMigrations();
      const remembered = yield* recallProjectMemory(
        project,
        fresh,
        "Remember the logo, header and footer colors, and layout for desktop and mobile.",
      );
      for (const word of [
        "navy",
        "white on desktop",
        "rose",
        "white logo in dark mode",
        "amber",
        "spacious layout",
      ])
        assert.include(remembered, word);
      for (const word of ["gold", "coral", "green", "Viridian", "compact layout"])
        assert.notInclude(remembered, word);
      const graph = yield* readProjectMemory(project);
      assert.isTrue(
        graph.edges.some(
          (edge) =>
            edge.source === "decision:3:0" &&
            edge.target === "decision:4:0" &&
            edge.relation === "replaced_by",
        ),
      );
      assert.isFalse(
        graph.edges.some(
          (edge) =>
            (edge.source === "decision:1:0" || edge.source === "decision:2:0") &&
            edge.relation === "replaced_by",
        ),
      );
      assert.isTrue(graph.nodes.some((node) => node.id === "note:brief" && node.detail === note));
    }).pipe(Effect.provide(Layer.fresh(projectMemoryTestLayer))),
);

it.layer(projectMemoryTestLayer)("project memory", (it) => {
  it.effect(
    "backfills across chats, isolates projects and restricted threads, and forgets edited or removed evidence",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* runMigrations({ toMigrationInclusive: 120 });
        const project = ProjectId.make("project:A"),
          other = ProjectId.make("project:B");
        const one = ThreadId.make("chat:one"),
          two = ThreadId.make("chat:two");
        const side = ThreadId.make("chat:side");
        const foreign = ThreadId.make("chat:foreign");
        const scratchChat = ThreadId.make("chat:scratch");
        const guest = ThreadId.make("chat:guest");
        const restricted = [
          [guest, '{"guestShare":{"id":"guest"}}'],
          [ThreadId.make("chat:linked"), '{"linkOrigin":{"sessionId":"x"}}'],
          [ThreadId.make("chat:delegated"), '{"delegatedFrom":{"sessionId":"x"}}'],
          [ThreadId.make("chat:subagent"), '{"lineage":{"relationshipToParent":"subagent"}}'],
          [ThreadId.make("chat:workflow-owner"), '{"workflowRun":{"step":"run"}}'],
          [ThreadId.make("chat:workflow-step"), '{"lineage":{"workflowStep":true}}'],
          [
            ThreadId.make("chat:shared-parent-side"),
            JSON.stringify({ lineage: { sideChat: true, parentThreadId: guest } }),
          ],
          [
            ThreadId.make("chat:foreign-parent-side"),
            JSON.stringify({ lineage: { sideChat: true, parentThreadId: foreign } }),
          ],
          [ThreadId.make("chat:removed"), "{}"],
        ] as const;
        const now = "2026-01-01T00:00:00.000Z";
        for (const id of [project, other, scratchProject]) {
          yield* sql`INSERT INTO projection_projects (project_id,title,workspace_root,scripts_json,created_at,updated_at)
        VALUES (${id},${id},${"/" + id},'[]',${now},${now})`;
        }
        for (const [threadId, projectId, payload] of [
          [one, project, "{}"],
          [two, project, "{}"],
          [side, project, JSON.stringify({ lineage: { sideChat: true, parentThreadId: one } })],
          [foreign, other, "{}"],
          [scratchChat, scratchProject, "{}"],
          ...restricted.map(([id, payload]) => [id, project, payload] as const),
        ] as const) {
          yield* sql`INSERT INTO orchestration_v2_projection_threads (thread_id,project_id,title,default_provider,runtime_mode,interaction_mode,created_at,updated_at,payload_json)
        VALUES (${threadId},${projectId},${threadId},'x','read-only','default',${now},${now},${payload})`;
          yield* sql`INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
        VALUES (${"message:" + threadId},${threadId},'user',0,${now},${now},${JSON.stringify({ text: `Decision: Preserve [[Cache]] in src/cache.ts for ${threadId}.` })})`;
        }
        yield* sql`UPDATE orchestration_v2_projection_threads SET deleted_at=${now} WHERE thread_id='chat:removed'`;
        for (const [ordinal, status] of [
          "cancelled",
          "rolled_back",
          "queued",
          "completed",
        ].entries()) {
          const runId = "run:" + status;
          yield* sql`INSERT INTO orchestration_v2_projection_runs(run_id,thread_id,ordinal,provider,status,requested_at,payload_json)
          VALUES (${runId},${one},${ordinal},'x',${status},${now},'{}')`;
          yield* sql`INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,run_id,role,streaming,created_at,updated_at,payload_json)
          VALUES (${"msg:" + status},${one},${runId},'user',0,${now},${now},${JSON.stringify({ text: `Decision: Never mention hidden-${status} in the cache.`, ...(status === "completed" ? { context: { guest: { name: "Guest" } } } : {}) })})`;
        }
        yield* sql`INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,run_id,role,streaming,created_at,updated_at,payload_json)
          VALUES ('guest-reply',${one},'run:completed','assistant',0,${now},${now},'{"text":"Decision: Keep the hidden-guest answer in the cache."}'),
                 ('missing-run',${one},'absent','assistant',0,${now},${now},'{"text":"Decision: Keep the hidden-orphan in the cache."}'),
                 ('guest-without-run',${one},NULL,'user',0,${now},${now},'{"text":"Decision: Keep the hidden-guest prompt in the cache.","context":{"guest":{"name":"Guest"}}}')`;
        yield* runMigrations({ toMigrationInclusive: 121 });
        yield* sql`INSERT INTO poseidon_memory_notes(project_id,id,text,updated_at)
        VALUES (${scratchProject},'old-note','Old private note',${now})`;
        yield* sql`INSERT INTO poseidon_memory_notes(project_id,id,text,updated_at)
        VALUES (${other},'prior-release',${"# Decisions\nMigrated note"},${now})`;
        yield* runMigrations();
        assert.deepEqual(
          yield* sql`SELECT title_key FROM poseidon_memory_notes WHERE id='prior-release'`,
          [{ title_key: "decisions" }],
        );
        for (const op of [
          readProjectMemory(scratchProject).pipe(Effect.asVoid),
          readProjectMemory(scratchProject, "cache").pipe(Effect.asVoid),
          saveProjectMemoryNote(scratchProject, undefined, "new").pipe(Effect.asVoid),
          saveProjectMemoryNote(scratchProject, "old-note", "").pipe(Effect.asVoid),
          deleteProjectMemoryNote(scratchProject, "old-note"),
        ]) {
          const error = yield* Effect.flip(op);
          assert.instanceOf(error, ProjectMemoryError);
          assert.strictEqual(error.message, "Project not found.");
        }
        assert.deepEqual(
          yield* sql`SELECT text FROM poseidon_memory_notes WHERE project_id=${scratchProject}`,
          [{ text: "Old private note" }],
        );
        assert.strictEqual(yield* recallProjectMemory(scratchProject, scratchChat, "cache"), "");
        const cacheId = yield* saveProjectMemoryNote(
          project,
          undefined,
          "Cache\nStore entries on this device.",
        );
        const taskId = yield* saveProjectMemoryNote(
          project,
          undefined,
          "Cache design\nSee [[Cache]]",
        );
        yield* saveProjectMemoryNote(other, undefined, "Private neighbor");
        const graph = yield* readProjectMemory(project);
        const file = graph.nodes.find((n) => n.kind === "file");
        assert.deepEqual(new Set(file?.sources.map((s) => s.threadId)), new Set([one, two, side]));
        assert.strictEqual(file?.sources.find((s) => s.threadId === side)?.parentThreadId, one);
        assert.isUndefined(file?.sources.find((s) => s.threadId === two)?.parentThreadId);
        assert.isTrue(
          graph.edges.some((e) => e.source === "note:" + taskId && e.target === "note:" + cacheId),
        );
        assert.isFalse(JSON.stringify(graph).includes("foreign"));
        assert.isFalse(JSON.stringify(graph).includes("neighbor"));
        const recall = (id: ProjectId, thread: ThreadId) =>
          recallProjectMemory(id, thread, "Where should the cache be?");
        const recalled = yield* recall(project, two);
        assert.include(recalled, one);
        assert.include(recalled, side);
        assert.isFalse(recalled.includes("hidden-"));
        assert.isFalse(JSON.stringify(graph).includes("hidden-"));
        for (const [id] of restricted) {
          assert.isFalse(JSON.stringify(graph).includes(id));
          assert.isFalse(recalled.includes(id));
          assert.strictEqual(yield* recall(project, id), "");
        }
        const resume = yield* recallProjectMemory(project, two, "Continue.");
        assert.include(resume, "Decision: Preserve");
        assert.strictEqual(yield* recall(project, foreign), "");
        assert.isFalse((yield* recall(other, foreign)).includes(one));
        assert.isTrue(
          (yield* Effect.flip(saveProjectMemoryNote(other, cacheId, "wrong")))._tag ===
            "ProjectMemoryError",
        );
        yield* saveProjectMemoryNote(project, cacheId, "Changed note");
        yield* deleteProjectMemoryNote(project, taskId);
        yield* sql`DELETE FROM orchestration_v2_projection_messages WHERE thread_id=${side}`;
        yield* sql`DELETE FROM orchestration_v2_projection_messages WHERE thread_id=${one}`;
        yield* sql`UPDATE orchestration_v2_projection_messages SET payload_json='{"text":"edited"}' WHERE thread_id=${two}`;
        const updated = yield* readProjectMemory(project);
        assert.isFalse(updated.nodes.some((n) => n.kind === "file" || n.kind === "decision"));
        assert.deepEqual(
          updated.nodes.filter((n) => n.kind === "note").map((n) => n.detail),
          ["Changed note"],
        );
        yield* Effect.gen(function* () {
          const store = yield* ProjectionStore.ProjectionStoreV2;
          const date = DateTime.makeUnsafe(now);
          const messageId = MessageId.make("live-assistant");
          const update = (streaming: boolean, text: string) =>
            store.apply({
              id: EventId.make("event:" + text),
              threadId: one,
              type: "message.updated",
              occurredAt: date,
              payload: {
                id: messageId,
                threadId: one,
                role: "assistant",
                createdBy: "agent",
                creationSource: "provider",
                streaming,
                text,
                runId: null,
                nodeId: null,
                attachments: [],
                createdAt: date,
                updatedAt: date,
              },
            });
          const decisions = () =>
            readProjectMemory(project).pipe(
              Effect.map((g) => g.nodes.filter((n) => n.kind === "decision").map((n) => n.detail)),
            );
          yield* update(true, "Decision: partial");
          assert.deepEqual(yield* decisions(), []);
          yield* update(false, "Decision: Finished with src/final.ts");
          assert.deepEqual(yield* decisions(), ["Decision: Finished with src/final.ts"]);
          yield* update(false, "Decision: Correction with src/final.ts");
          assert.deepEqual(yield* decisions(), ["Decision: Correction with src/final.ts"]);
        }).pipe(Effect.provide(ProjectionStore.layer));
      }),
  );

  it.effect(
    "finds older chats and facts outside the recent graph without changing linked-note identities",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const project = ProjectId.make("project:large");
        yield* runMigrations();
        yield* sql`INSERT INTO projection_projects(project_id,title,workspace_root,scripts_json,created_at,updated_at)
        VALUES (${project},'Large','/large','[]','2026','2026')`;
        yield* sql`WITH RECURSIVE seq(n) AS (VALUES(0) UNION ALL SELECT n+1 FROM seq WHERE n<100)
        INSERT INTO orchestration_v2_projection_threads(thread_id,project_id,title,default_provider,runtime_mode,interaction_mode,created_at,updated_at,payload_json)
        SELECT 'large:'||n,${project},CASE n WHEN 0 THEN 'Oldest archive' ELSE 'Chat '||n END,'x','read-only','default','2026',printf('%03d',n),'{}' FROM seq`;
        yield* sql`WITH RECURSIVE seq(n) AS (VALUES(0) UNION ALL SELECT n+1 FROM seq WHERE n<325)
        INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
        SELECT 'large:message:'||n,CASE n WHEN 0 THEN 'large:0' ELSE 'large:99' END,'user',0,'2026',printf('%03d',n),
        json_object('text',CASE n WHEN 0 THEN '[[Atlas|Historic name]]' ELSE 'Recent subject '||n END) FROM seq`;
        yield* sql`INSERT INTO poseidon_memory_facts(message_id,thread_id,ordinal,kind,value,excerpt,updated_at)
        SELECT message_id,thread_id,0,'topic',CASE thread_id WHEN 'large:0' THEN 'Atlas' ELSE 'Recent subject' END,json_extract(payload_json,'$.text'),updated_at
        FROM orchestration_v2_projection_messages WHERE thread_id IN ('large:0','large:99')`;
        const noteId = yield* saveProjectMemoryNote(
          project,
          undefined,
          "Atlas\nNotebook for the archive.",
        );
        const recent = yield* readProjectMemory(project);
        assert.isFalse(recent.nodes.some((node) => node.id === "chat:large:0"));
        const matchingSource = yield* readProjectMemory(project, " Historic NAME ");
        const matched = matchingSource.nodes.find((node) => node.id === "note:" + noteId);
        assert.strictEqual(matched?.sources[0]?.messageId, "large:message:0");
        assert.isTrue(
          matchingSource.edges.some(
            (edge) => edge.source === "chat:large:0" && edge.target === matched?.id,
          ),
        );
        const matchingTitle = yield* readProjectMemory(project, "OLDEST");
        assert.isTrue(matchingTitle.nodes.some((node) => node.label === "Oldest archive"));
        const matchingNote = yield* readProjectMemory(project, "notebook");
        assert.isTrue(matchingNote.nodes.some((node) => node.id === "note:" + noteId));
        const injection = yield* readProjectMemory(project, "%' OR 1=1 --");
        assert.deepEqual(
          injection.nodes.map((node) => node.kind),
          ["project"],
        );
        const olderId = yield* saveProjectMemoryNote(
          project,
          undefined,
          "Foundations\nOriginal blueprint.",
        );
        yield* sql`UPDATE poseidon_memory_notes SET updated_at='2000' WHERE project_id=${project} AND id=${olderId}`;
        for (let i = 0; i < 102; i++)
          yield* saveProjectMemoryNote(project, undefined, "Journal " + i);
        const window = yield* readProjectMemory(project);
        assert.lengthOf(
          window.nodes.filter((node) => node.kind === "note"),
          100,
        );
        assert.isFalse(window.nodes.some((node) => node.id === "note:" + olderId));
        const historic = yield* readProjectMemory(project, "original blueprint");
        assert.isTrue(historic.nodes.some((node) => node.id === "note:" + olderId));
        const linkedId = yield* saveProjectMemoryNote(
          project,
          undefined,
          "New brief\nSee [[Foundations]]",
        );
        const matchingLink = yield* readProjectMemory(project, "New brief");
        assert.isTrue(
          matchingLink.edges.some(
            (edge) => edge.source === "note:" + linkedId && edge.target === "note:" + olderId,
          ),
        );
        const duplicate = yield* saveProjectMemoryNote(
          project,
          undefined,
          "# FOUNDATIONS\nOther page",
        );
        const ambiguous = yield* readProjectMemory(project, "New brief");
        assert.isTrue(
          ambiguous.edges.some(
            (edge) => edge.source === "note:" + linkedId && edge.target === "topic:foundations",
          ),
        );
        yield* deleteProjectMemoryNote(project, duplicate);
        yield* saveProjectMemoryNote(project, olderId, "Foundations\nEdited blueprint.");
        const edited = yield* readProjectMemory(project, "Edited blueprint");
        assert.isTrue(edited.nodes.some((node) => node.id === "note:" + olderId));
      }),
  );
});

it.effect("keeps cleared choices as history and briefs only private local helpers", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const project = ProjectId.make("project:choices");
    const addThread = (id: string, payload: object = {}) =>
      sql`INSERT INTO orchestration_v2_projection_threads(thread_id,project_id,title,default_provider,runtime_mode,interaction_mode,created_at,updated_at,payload_json)
            VALUES (${id},${project},${id},'x','read-only','default','2026','2026',${JSON.stringify(payload)})`;
    const helperLineage = (parentThreadId: string) => ({
      lineage: { relationshipToParent: "subagent", parentThreadId },
    });
    const addTask = (child: string, parent: string, run: string) =>
      sql`INSERT INTO orchestration_v2_projection_subagents(subagent_id,thread_id,run_id,parent_node_id,provider,driver,provider_instance_id,child_thread_id,origin,status,updated_at,payload_json)
            VALUES (${"task:" + child},${parent},${run},'node','x','x','x',${child},'app_owned','running','2026','{}')`;
    const lookup = (thread: string, prompt: string, sender?: string) =>
      recallProjectMemory(
        project,
        ThreadId.make(thread),
        prompt,
        sender ? ThreadId.make(sender) : undefined,
      ).pipe(
        Effect.map((value) =>
          value ? (JSON.parse(value) as Array<{ text: string }>).map((entry) => entry.text) : [],
        ),
      );
    yield* runMigrations({ toMigrationInclusive: 122 });
    yield* sql`INSERT INTO projection_projects(project_id,title,workspace_root,scripts_json,created_at,updated_at)
          VALUES (${project},'Choices','/choices','[]','2026','2026')`;
    yield* addThread("parent");
    yield* addThread("later");
    yield* addThread("fresh");
    yield* addThread("helper", helperLineage("parent"));
    yield* addThread("external", {
      ...helperLineage("parent"),
      delegatedFrom: { environmentId: "other" },
    });
    yield* addThread("shared-parent", { guestShare: { id: "share" } });
    yield* addThread("shared-child", helperLineage("shared-parent"));
    yield* addThread("untrusted-child", helperLineage("parent"));
    for (const [id, thread, role, text] of [
      ["1", "parent", "user", "Use the old logo."],
      ["2", "parent", "user", "Project decision: Export audio at 44.1 kHz."],
      ["3", "parent", "user", "Use the old logo for the archive."],
      ["4", "later", "user", "Actually, use the new logo."],
      ["5", "later", "user", "For this project, export audio at 48 kHz. This replaces 44.1 kHz."],
      ["6", "later", "assistant", "Decision: Use the old logo."],
      ["7", "parent", "user", "Use assets/legacy-mark.svg as the app icon."],
      ["8", "later", "user", "Actually, use assets/wave.svg as the app icon."],
      ["9", "parent", "user", "Set the landing page color to purple."],
      ["a", "later", "user", "Set the landing page color to orange."],
      ["b", "later", "user", "Actually, use assets/demo.svg as the app icon for this mockup only."],
    ] as const) {
      yield* sql`INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
          VALUES (${id},${thread},${role},0,${id},${id},${JSON.stringify({ text, createdBy: role === "user" ? "user" : "agent", creationSource: role === "user" ? "web" : "provider" })})`;
    }
    yield* sql`INSERT INTO poseidon_memory_notes(project_id,id,text,updated_at)
        VALUES (${project},'old-note','Design notes'||char(10)||'Use the old logo.'||char(10)||'Release on Mondays.','1')`;
    for (const [run, thread, body] of [
      ["source", "parent", { text: "Build the page" }],
      ["shared", "shared-parent", { text: "Help" }],
      ["untrusted", "parent", { text: "Help", context: { guest: { name: "Guest" } } }],
    ] as const) {
      yield* sql`INSERT INTO orchestration_v2_projection_runs(run_id,thread_id,ordinal,provider,status,requested_at,payload_json)
           VALUES (${run},${thread},${run === "untrusted" ? 2 : 1},'x','running','2026','{}')`;
      yield* sql`INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,run_id,role,streaming,created_at,updated_at,payload_json)
           VALUES (${"input:" + run},${thread},${run},'user',0,'2026','2026',${JSON.stringify(body)})`;
    }
    yield* addTask("helper", "parent", "source");
    yield* addTask("external", "parent", "source");
    yield* addTask("shared-child", "shared-parent", "shared");
    yield* addTask("untrusted-child", "parent", "untrusted");
    for (const [owner, child] of [
      ["parent", "helper"],
      ["parent", "external"],
      ["shared-parent", "shared-child"],
      ["parent", "untrusted-child"],
    ] as const) {
      const run = "working:" + child;
      const input = "child-message:" + child;
      yield* sql`INSERT INTO orchestration_v2_projection_runs(run_id,thread_id,ordinal,provider,status,requested_at,payload_json)
          VALUES (${run},${child},1,'x','running','2026',${JSON.stringify({ userMessageId: input })})`;
      yield* sql`INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,run_id,role,streaming,created_at,updated_at,payload_json)
          VALUES (${input},${child},${run},'user',0,'2026','2026',${JSON.stringify({ text: "Build it", senderThreadId: owner, createdBy: "agent" })})`;
    }
    yield* runMigrations();

    const answers = yield* lookup("fresh", "Which logo and audio export should we use?");
    assert.isTrue(answers.some((text) => text.includes("new logo")));
    assert.isTrue(answers.some((text) => text.includes("48 kHz")));
    assert.isFalse(answers.some((text) => text.includes("44.1 kHz")));
    assert.isFalse(answers.some((text) => /old logo\.(?:$|\n)/i.test(text)));
    assert.isTrue(answers.some((text) => text.includes("for the archive")));
    assert.isTrue(answers.some((text) => text.includes("Release on Mondays")));
    const graph = yield* readProjectMemory(project);
    assert.isTrue(
      graph.edges.some(
        (edge) =>
          edge.source === "decision:1:0" &&
          edge.target === "decision:4:0" &&
          edge.relation === "replaced_by",
      ),
    );
    assert.isTrue(
      graph.edges.some((edge) => edge.source === "note:old-note" && edge.target === "decision:4:0"),
    );
    const assets = yield* lookup(
      "fresh",
      "Which app icon SVG should I use for the landing page color?",
    );
    assert.isFalse(
      assets.some((text) => text.includes("legacy-mark.svg") || text.includes("purple")),
    );
    assert.isTrue(assets.some((text) => text.includes("wave.svg")));
    assert.isTrue(assets.some((text) => text.includes("orange")));
    const helper = yield* lookup("helper", "Continue working on the page", "parent");
    assert.isTrue(helper.some((text) => text.includes("new logo")));
    assert.isFalse(helper.some((text) => text.includes("Release on Mondays")));
    for (const id of ["external", "shared-child", "untrusted-child"])
      assert.deepEqual(yield* lookup(id, "Which logo?"), []);
    assert.deepEqual(yield* lookup("helper", "Which logo?", "shared-parent"), []);
    assert.deepEqual(yield* lookup("fresh", "Which logo?", "parent"), []);
    const forwarded: string[] = [];
    const handle = forwardProjectCorrections((update) =>
      Effect.sync(() => {
        forwarded.push(update.threadId + " " + update.entries);
        return true;
      }),
    );
    const date = DateTime.makeUnsafe("2026-12-03T12:00:00Z");
    const correction = (messageId: string, text: string) =>
      handle({
        type: "message.updated",
        id: EventId.make("event:" + messageId),
        threadId: ThreadId.make("later"),
        occurredAt: date,
        payload: {
          id: MessageId.make(messageId),
          threadId: ThreadId.make("later"),
          role: "user",
          createdBy: "user",
          creationSource: "web",
          streaming: false,
          text,
          runId: null,
          nodeId: null,
          attachments: [],
          createdAt: date,
          updatedAt: date,
        },
      });
    yield* correction("4", "Actually, use the new logo.");
    yield* correction("4", "Actually, use the new logo.");
    assert.lengthOf(forwarded, 1);
    assert.match(forwarded[0]!, /^helper .*new logo/);
    assert.isFalse(forwarded[0]!.includes("48 kHz") || forwarded[0]!.includes("old logo"));
    yield* correction("a", "Set the landing page color to orange.");
    yield* correction("9", "Set the landing page color to purple.");
    assert.lengthOf(forwarded, 2);
    assert.match(forwarded[1]!, /^helper .*orange/);
    yield* correction("b", "Actually, use assets/demo.svg as the app icon for this mockup only.");
    assert.lengthOf(forwarded, 2);
    const recalledIcon = yield* lookup(
      "fresh",
      "Which app icon should we use, including SVG files?",
    );
    assert.isTrue(recalledIcon.some((text) => text.includes("wave.svg")));
    assert.isFalse(recalledIcon.some((text) => text.includes("demo.svg")));
    const mockup = yield* lookup(
      "fresh",
      "Actually, use assets/demo.svg as the app icon for this mockup only.",
    );
    assert.isFalse(mockup.some((text) => text.includes("wave.svg")));
    yield* sql`INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,run_id,role,streaming,created_at,updated_at,payload_json)
      VALUES ('guest-steer','helper','working:helper','user',0,'2026','2026','{"text":"A guest joined","context":{"guest":{"name":"Guest"}}}')`;
    yield* correction("8", "Actually, use assets/wave.svg as the app icon.");
    assert.lengthOf(forwarded, 2);
    yield* sql`DELETE FROM orchestration_v2_projection_messages WHERE message_id='guest-steer'`;
    yield* sql`UPDATE orchestration_v2_projection_runs SET status='completed' WHERE run_id='working:helper'`;
    yield* correction("8", "Actually, use assets/wave.svg as the app icon.");
    assert.lengthOf(forwarded, 2);
    yield* sql`DELETE FROM orchestration_v2_projection_messages WHERE message_id='4'`;
    assert.isTrue(
      (yield* lookup("fresh", "Which logo?")).some((text) => text.includes("old logo.")),
    );
  }).pipe(Effect.provide(Layer.fresh(projectMemoryTestLayer))),
);
