import {
  ProviderTurnId,
  RunAttemptId,
  RunId,
  ThreadId,
  TurnItemId,
  type OrchestrationV2TurnItem,
} from "@poseidon/contracts";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";
import { currentAttemptWorkItems, failedWorkCheck, observedWorkCheck } from "./workVerification.ts";

const time = DateTime.makeUnsafe("2026-12-03T13:56:00Z");
const runId = RunId.make("run");
const turn = ProviderTurnId.make("turn");
const base = (id: string) => ({
  id: TurnItemId.make(id),
  threadId: ThreadId.make("thread"),
  runId,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: turn,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 0,
  status: "completed" as const,
  title: null,
  startedAt: time,
  completedAt: time,
  updatedAt: time,
});
function command(
  input: string,
  output: string,
): Extract<OrchestrationV2TurnItem, { type: "command_execution" }> {
  return { ...base("test"), type: "command_execution", input, output };
}
function browser(
  tool: string,
  input: Record<string, unknown>,
  data: Record<string, unknown>,
  id = tool,
): OrchestrationV2TurnItem {
  return {
    ...base(id),
    type: "dynamic_tool",
    toolName: "mcp__poseidon__" + tool,
    input,
    output: [{ type: "text", text: JSON.stringify(data) }],
  };
}
const goal =
  "Fix the Save button on the Notes page at http://127.0.0.1:51222. My note disappears when I refresh.";
const passed = command(
  "npm test 2>&1 | tail -12",
  "✔ Save keeps the note after the page reloads (194ms)\nℹ tests 1\nℹ pass 1\nℹ fail 0",
);
const failed = command(
  "npm test",
  "✖ Save keeps the note after the page reloads (610ms)\nℹ tests 1\nℹ pass 0\nℹ fail 1",
);
const change = { ...base("edit"), type: "file_change" as const, fileName: "note.js" };
it("checks actual Node output including completed shell items that contain test failures", () => {
  expect(observedWorkCheck(goal, [failed])).toBeUndefined();
  expect(failedWorkCheck(goal, [failed])).toMatchObject({
    itemId: "test",
    detail: expect.stringContaining("✖ Save"),
  });
  expect(observedWorkCheck(goal, [failed, change, passed])).toEqual({
    itemId: "test",
    detail: "✔ Save keeps the note after the page reloads (194ms)",
  });
  expect(failedWorkCheck(goal, [failed, change, passed])).toBeUndefined();
  expect(observedWorkCheck(goal, [passed, failed])).toBeUndefined();
  expect(observedWorkCheck(goal, [passed, change])).toBeUndefined();
  expect(
    observedWorkCheck(goal, [{ ...change, status: "running", completedAt: null }, passed]),
  ).toBeUndefined();
  expect(
    observedWorkCheck(goal, [
      change,
      { ...passed, startedAt: DateTime.makeUnsafe("2026-12-03T13:55:59Z") },
    ]),
  ).toBeUndefined();
});
it("rejects unrelated tools, echoed results, empty tests, hidden failures, and tests that miss a requested behavior", () => {
  for (const candidate of [
    command("echo '2 passed'", "2 passed"),
    command("node mock.js", "PASS Save note reload\n1 passed"),
    command("npm test", "0 passed"),
    command("npm test || true", passed.output!),
    command("npm test", "✔ Save note\nℹ pass 1\nℹ fail 0"),
    command("npm test", "✔ Save an avatar after reload\nℹ pass 1\nℹ fail 0"),
    command("npm test", "✔ Login accepts a valid password\nℹ pass 1\nℹ fail 0"),
    command("npm test | tail -2", "✔ Save note after reload\nℹ pass 1"),
    { ...passed, exitCode: 1 },
    { ...passed, outputIndicatesFailure: true },
  ])
    expect(observedWorkCheck(goal, [candidate])).toBeUndefined();
  expect(
    observedWorkCheck(goal, [
      command("npm test", "✖ Login fails\n✔ Save note after reload\nℹ pass 1\nℹ fail 1"),
    ]),
  ).toBeUndefined();
  expect(
    observedWorkCheck(goal, [
      command("npm test", "ok 1 - Save note after reload # SKIP\nok 2 - Login\n# pass 1\n# skip 1"),
    ]),
  ).toBeUndefined();
  expect(
    observedWorkCheck(goal, [
      command("npm test -- --exclude save-note-reload.test.ts", "2 passed"),
    ]),
  ).toBeUndefined();
  expect(
    observedWorkCheck("Checkout submits orders and cancel restores the cart", [
      command("npm test", "✔ Checkout submits orders\n2 passed"),
    ]),
  ).toBeUndefined();
  expect(
    observedWorkCheck("Run all tests", [command("pnpm test", "Tests 3 passed (3)")]),
  ).toMatchObject({ detail: "Tests 3 passed (3)" });
  expect(observedWorkCheck("Check Save and reload in the real browser", [passed])).toBeUndefined();
  expect(
    observedWorkCheck(goal + " Please use the built-in browser to check it.", [passed]),
  ).toBeUndefined();
});
it("uses a single invoked filename for suite identity and named runner output for the behavior", () => {
  const check = "The audio export test passes and confirms the exported clip is 48000 Hz.";
  const output = (name: string) => `✔ ${name} (0.7ms)\nℹ tests 1\nℹ pass 1\nℹ fail 0`;
  const file = "node --test audio-export.test.mjs";
  const assertion = output("Exported clip header is 48000 Hz");
  expect(observedWorkCheck(check, [command(file, assertion)])).toMatchObject({
    detail: expect.stringContaining("Exported clip header is 48000 Hz"),
  });
  const withExit = file + '; echo "EXIT_STATUS=$?"';
  expect(
    observedWorkCheck(check, [command(withExit, assertion + "\nEXIT_STATUS=0")]),
  ).toBeDefined();
  for (const item of [
    command(withExit, assertion),
    command(withExit, assertion + "\nEXIT_STATUS=1"),
    command(withExit, assertion.replace("ℹ fail 0", "") + "\nEXIT_STATUS=0"),
    command(withExit, "ℹ pass 1\nℹ fail 0\nEXIT_STATUS=0"),
    command(file + '; echo "EXIT_STATUS=0"', assertion + "\nEXIT_STATUS=0"),
    command(file + '; something; echo "EXIT_STATUS=$?"', assertion + "\nEXIT_STATUS=0"),
    command(file, output("Audio export unrelated device is 48000 Hz")),
    command(file, output("Exported clip header is 48000 kHz")),
    command(file, output("Works as expected")),
    command(file, output("Unrelated device is 48000 Hz")),
    command(file, output("Exported clip header is 44100 Hz")),
    command(file, "ℹ tests 1\nℹ pass 1\nℹ fail 0"),
    command("node --test audio-export-48000-hz.test.mjs", "ℹ pass 1\nℹ fail 0"),
    command("node --test waveform.test.mjs", assertion),
    command("node --test unrelated.test.mjs audio-export.test.mjs", assertion),
    command("echo '✔ Exported clip header is 48000 Hz'", assertion),
  ])
    expect(observedWorkCheck(check, [item])).toBeUndefined();
});
const url = "http://127.0.0.1:51222/";
const target = { tabId: "notes" };
const unique = "Skylark-724";
const open = browser("preview_open", { url }, { ...target, url, title: "Notes" });
const type = browser(
  "preview_act",
  { ...target, action: "type", selector: "#note", text: unique },
  {},
);
const save = browser("preview_act", { ...target, action: "click", selector: "#save" }, {});
const navigate = browser(
  "preview_navigate",
  { ...target, url },
  { ...target, url, title: "Notes" },
);
const wait = browser("preview_wait_for", { ...target, text: unique }, {});
it("reads the browser's quoted field values and preserves a rejected preview-close lookup", () => {
  const typed = "Recheck: Save persists across reload";
  const label = JSON.stringify('Note: "Draft"');
  const row = (ref: string, value?: string) =>
    `  - textbox ${label} [ref=${ref}] [box=43,80,183,37]${value === undefined ? "" : ": " + value}`;
  const snapshot = (tree: string) =>
    browser("preview_snapshot", target, { ...target, url, accessibilityTree: tree });
  const input = browser(
    "preview_act",
    { ...target, action: "type", locator: "aria-ref=first", text: typed },
    {},
  );
  const actions = [open, snapshot(row("first")), input, save, navigate];
  const reloaded = row("after", JSON.stringify(typed));
  const missingClose = {
    ...base("lookup"),
    type: "dynamic_tool" as const,
    toolName: "mcp__poseidon__preview_close",
    status: "failed" as const,
    input: target,
    output: "Error: No such tool available: mcp__poseidon__preview_close",
  };
  const checked = [...actions, snapshot(reloaded)];
  expect(
    observedWorkCheck(goal, [
      ...checked,
      missingClose,
      browser("poseidon_preview_close", target, {}),
    ]),
  ).toMatchObject({ itemId: "preview_snapshot" });
  expect(
    failedWorkCheck(goal, [...actions, snapshot(row("after", '"another: value"'))]),
  ).toMatchObject({ itemId: "preview_snapshot" });
  for (const unreadable of [row("after", '"unterminated:'), reloaded + "\n" + row("duplicate")])
    expect(observedWorkCheck(goal, [...actions, snapshot(unreadable)])).toBeUndefined();
  expect(
    observedWorkCheck(goal, [...checked, { ...missingClose, output: "Error: Browser failed" }]),
  ).toBeUndefined();
});
it("requires the entered value to survive a save and a fresh read from the requested page", () => {
  const observed = (items: OrchestrationV2TurnItem[]) => observedWorkCheck(goal, items);
  expect(observed([open, type, save])).toBeUndefined();
  expect(observed([open, type, save, wait])).toBeUndefined();
  expect(observed([open, type, save, navigate, wait])).toBeUndefined();
  const field = browser(
    "preview_evaluate",
    { ...target, expression: "document.querySelector('#note')?.value" },
    { value: unique },
  );
  expect(observed([open, type, save, navigate, field])).toMatchObject({
    itemId: "preview_evaluate",
  });
  const unrelated = browser("preview_snapshot", target, {
    url,
    title: "Notes",
    visibleText: unique,
    accessibilityTree: `- textbox "Note" [ref=e1]: empty\n- status: ${unique}`,
  });
  expect(observed([open, type, save, navigate, unrelated])).toBeUndefined();
  const otherField = browser(
    "preview_evaluate",
    { ...target, expression: "document.querySelector('#sidebar').value" },
    { value: unique },
  );
  expect(observed([open, type, save, navigate, otherField])).toBeUndefined();
  const changed = browser(
    "preview_evaluate",
    { ...target, expression: "document.getElementById('note').value" },
    { value: "" },
  );
  expect(failedWorkCheck(goal, [open, type, save, navigate, field, changed])).toMatchObject({
    itemId: "preview_evaluate",
    detail: expect.stringContaining("different value"),
  });
  const original = browser("preview_snapshot", target, {
    url,
    accessibilityTree: '- textbox "Note" [ref=first]',
  });
  const named = browser(
    "preview_act",
    { ...target, action: "type", locator: "aria-ref=first", text: unique },
    {},
  );
  const snapshot = browser("preview_snapshot", target, {
    url,
    accessibilityTree: `- textbox "Note" [ref=new]: ${unique}`,
  });
  expect(observed([open, original, named, save, navigate, snapshot])).toMatchObject({
    itemId: "preview_snapshot",
  });
  expect(observed([open, original, named, save, navigate, unrelated])).toBeUndefined();
  const arrow = browser(
    "preview_evaluate",
    { ...target, expression: "() => location.reload()" },
    { value: null },
  );
  expect(observed([open, type, save, arrow, field])).toBeUndefined();
  const implicit = browser(
    "preview_evaluate",
    { expression: "document.querySelector('#note').value" },
    { ...target, value: unique },
  );
  const unidentified = browser(
    "preview_evaluate",
    { expression: "document.querySelector('#note').value" },
    { value: unique },
  );
  const wrongTab = browser(
    "preview_evaluate",
    { ...target, expression: "document.getElementById('note').value" },
    { tabId: "another", value: unique },
  );
  expect(observed([open, type, save, navigate, implicit])).toMatchObject({
    itemId: "preview_evaluate",
  });
  expect(observed([open, type, save, navigate, unidentified])).toBeUndefined();
  expect(observed([open, type, save, navigate, wrongTab])).toBeUndefined();
  for (const recorded of [
    "http://127.0.0.1:51222/?id=b#edit",
    "http://127.0.0.1:51222/?id=a#list",
  ]) {
    const expected = goal.replace("http://127.0.0.1:51222", "http://127.0.0.1:51222/?id=a#edit");
    const at = browser(
      "preview_open",
      { url: recorded },
      { ...target, url: recorded, title: "Notes" },
    );
    const again = browser(
      "preview_navigate",
      { ...target, url: recorded },
      { ...target, url: recorded, title: "Notes" },
    );
    expect(observedWorkCheck(expected, [at, type, save, again, field])).toBeUndefined();
  }
  const metadata = {
    url,
    tabId: "notes",
    visibleText: "Notes",
    accessibilityTree: `- textbox "Note" [ref=current]: ${unique}`,
  };
  const nativeSnapshot = {
    ...base("snap"),
    type: "dynamic_tool" as const,
    toolName: "mcp__poseidon__preview_snapshot",
    input: {},
    output: [
      { type: "text", text: JSON.stringify({ url }) },
      { type: "text", text: JSON.stringify(metadata) },
    ],
  };
  expect(observed([open, original, named, save, navigate, nativeSnapshot])).toMatchObject({
    itemId: "snap",
  });
  const identified = browser(
    "preview_act",
    { ...target, action: "type", locator: "aria-ref=first", text: unique, clear: true },
    { ...target, typedFieldId: "note" },
  );
  expect(observed([open, original, identified, save, navigate, field])).toMatchObject({
    itemId: "preview_evaluate",
  });
  expect(observed([open, original, identified, save, navigate, otherField])).toBeUndefined();
  const close = browser("poseidon_preview_close", target, {});
  expect(observed([open, original, identified, save, navigate, field, close])).toMatchObject({
    itemId: "preview_evaluate",
  });
  const otherWait = browser("preview_wait_for", { tabId: "payments", text: unique }, {});
  expect(observed([open, type, save, navigate, otherWait])).toBeUndefined();
  const wrongUrl = "http://127.0.0.1:50000/";
  const wrongOpen = browser(
    "preview_open",
    { url: wrongUrl },
    { ...target, url: wrongUrl, title: "Notes" },
  );
  const wrongReload = browser(
    "preview_navigate",
    { ...target, url: wrongUrl },
    { ...target, url: wrongUrl },
  );
  expect(observed([wrongOpen, type, save, wrongReload, field])).toBeUndefined();
  const literal = browser(
    "preview_evaluate",
    { ...target, expression: JSON.stringify(unique) },
    { value: unique },
  );
  expect(observed([open, type, save, navigate, literal])).toBeUndefined();
  expect(observed([open, type, save, navigate, literal, wait])).toBeUndefined();
  const cancel = browser("preview_act", { ...target, action: "click", selector: "#cancel" }, {});
  expect(observed([open, type, cancel, navigate, field])).toBeUndefined();
  const error = browser(
    "preview_wait_for",
    { ...target, text: unique },
    { isError: true, content: [{ type: "text", text: "Timeout waiting for text" }] },
  );
  expect(observed([open, type, save, navigate, wait, error])).toBeUndefined();
  expect(failedWorkCheck(goal, [open, type, save, navigate, error])).toBeUndefined();
  const requested = browser(
    "preview_wait_for",
    { ...target, text: "Dashboard ready" },
    { isError: true, content: [{ type: "text", text: "Timeout" }] },
  );
  expect(failedWorkCheck("Check that Dashboard ready appears", [open, requested])).toMatchObject({
    itemId: "preview_wait_for",
  });
});
it("recognizes the saved field in the two native browser traces and preserves their cleanup", () => {
  const requested = goal + " Please use the built-in browser to check it.";
  const evalPage = (expression: string, value: unknown, id: string) =>
    browser("preview_evaluate", { ...target, expression }, { ...target, value }, id);
  const reload = evalPage("location.reload(); 'reloaded'", "reloaded", "reload");
  const fieldExpr = "document.querySelector('#note').value";
  const storage = "localStorage.getItem('note')";
  const status = "document.querySelector('#result').textContent";
  const result = evalPage(fieldExpr, unique, "read");
  const diagnostic = evalPage(
    `JSON.stringify({status: ${status}, stored: ${storage}})`,
    JSON.stringify({ status: "Saved", stored: unique }),
    "diagnostic",
  );
  const combined = evalPage(
    `JSON.stringify({value: ${fieldExpr}, stored: ${storage}, status: ${status}})`,
    JSON.stringify({ value: unique, stored: unique, status: "" }),
    "read-combined",
  );
  const close = browser("poseidon_preview_close", target, {});
  const absentTestScript = {
    ...command(
      "npm test",
      'Error: Exit code 1\nnpm error Missing script: "test"\nnpm error\nnpm error To see a list of scripts, run:\nnpm error   npm run',
    ),
    status: "failed" as const,
  };
  const cleanup = [close, command("cd /project/notes", ""), absentTestScript];
  expect(observedWorkCheck(requested, [open, type, save, reload, combined, close])).toMatchObject({
    itemId: "read-combined",
  });
  const second = [
    open,
    type,
    save,
    diagnostic,
    reload,
    browser("preview_snapshot", target, {
      ...target,
      url,
      title: "Notes",
      accessibilityTree: '- textbox "Note": ' + unique,
    }),
    result,
  ];
  expect(observedWorkCheck(requested, [...second, ...cleanup])).toMatchObject({ itemId: "read" });
  expect(
    observedWorkCheck(requested + " Also run the test suite.", [...second, ...cleanup]),
  ).toBeUndefined();
  expect(
    observedWorkCheck(requested, [...second, command("npm test", "running project script")]),
  ).toBeUndefined();
  expect(observedWorkCheck(requested, [open, type, save, reload, diagnostic])).toBeUndefined();
  const unrelated = evalPage(
    `JSON.stringify({value: document.querySelector('#other').value, stored: ${storage}})`,
    JSON.stringify({ value: unique, stored: unique }),
    "other",
  );
  expect(observedWorkCheck(requested, [open, type, save, reload, unrelated])).toBeUndefined();
  for (const expr of [
    "JSON.stringify({stored: localStorage.setItem('note', 'changed')})",
    `JSON.stringify({value: ${fieldExpr}, value: ${storage}})`,
    "document.querySelector('#note').value = 'changed'",
    "() => location.reload(); 'reloaded'",
    "location.reload(); doSomething()",
  ]) {
    const unknown = evalPage(expr, JSON.stringify({ value: unique, stored: unique }), "unknown");
    expect(
      observedWorkCheck(requested, [open, type, save, unknown, reload, result]),
    ).toBeUndefined();
  }
});
it("isolates retried runs, unassigned records, and turns from other runs", () => {
  const attempt = RunAttemptId.make("current"),
    old = RunAttemptId.make("old"),
    other = ProviderTurnId.make("other");
  const turns = [
    { id: turn, runAttemptId: attempt },
    { id: other, runAttemptId: old },
  ];
  const items = [
    { ...passed, providerTurnId: other },
    { ...passed, runId: RunId.make("elsewhere") },
    { ...passed, providerTurnId: null },
    passed,
  ];
  expect(currentAttemptWorkItems({ id: runId, activeAttemptId: attempt }, turns, items)).toEqual([
    passed,
  ]);
  expect(currentAttemptWorkItems({ id: runId, activeAttemptId: null }, turns, items)).toEqual([]);
});
