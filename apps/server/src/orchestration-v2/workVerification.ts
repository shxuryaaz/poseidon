import * as NodeUtil from "node:util";
import type {
  OrchestrationV2ProviderTurn,
  OrchestrationV2Run,
  OrchestrationV2TurnItem,
  TurnItemId,
} from "@poseidon/contracts";
import { commandItemOutput } from "@poseidon/shared/commandOutput";
import { resolvePoseidonMcpToolId } from "@poseidon/shared/poseidonMcpToolPresentation";
import { successfulToolResultData } from "@poseidon/shared/toolOutput";
import * as DateTime from "effect/DateTime";

export const WORK_CHECK_ITEM_TYPES = ["command_execution", "dynamic_tool", "file_change"] as const;

export function currentAttemptWorkItems(
  run: Pick<OrchestrationV2Run, "id" | "activeAttemptId">,
  turns: ReadonlyArray<Pick<OrchestrationV2ProviderTurn, "id" | "runAttemptId">>,
  items: ReadonlyArray<OrchestrationV2TurnItem>,
) {
  if (run.activeAttemptId == null) return [];
  const turnIds = new Set(
    turns.filter((t) => t.runAttemptId === run.activeAttemptId).map((t) => t.id),
  );
  return items.filter(
    (i) => i.runId === run.id && i.providerTurnId != null && turnIds.has(i.providerTurnId),
  );
}

const commonWords = new Set(
  "a all an and any app application are as at be both broken browser bug button by can change check checking code correctly do does done ensure expected fix for from has have i if in is it its make me my of on once only or our page pass passes passing please project properly run should so still suite test tests that the their them then there these this to use user verify when where which while will with work working works".split(
    " ",
  ),
);
const persistenceWords = /\b(?:persist\w*|reload\w*|refresh\w*|reopen\w*|sav(?:e|es|ed|ing))\b/i;
const testRunner =
  /^(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test(?:[:\w-]*)|e2e)(?:\s|$)|(?:(?:npx|bunx|(?:pnpm|yarn|bun)\s+exec)\s+)?(?:vitest|jest|playwright\s+test|cypress\s+run)(?:\s|$)|(?:vp(?:\s+run)?\s+test|node\s+--test|(?:python[3.0-9]*\s+-m\s+)?(?:pytest|unittest)|go\s+test|cargo\s+test|swift\s+test|dotnet\s+test|rspec|bundle\s+exec\s+rspec|(?:\.\/)?(?:mvnw?|gradlew?)\s+test)(?:\s|$))/i;

// Recognize actual runner output. A completed shell item can still contain failed tests
// (Claude's piped commands, for example, may lack an exit code).
const failingTests =
  /(?:^\s*(?:not ok\b|[✖✗×]\s|FAIL(?:ED)?(?:\s|$)|(?:[#ℹ]\s*)?(?:fail(?:ed)?|errors?|cancelled)\s+[1-9]\d*\b)|\b[1-9]\d*\s+(?:failed|errors?|cancelled)\b)/im;
const passingSummary =
  /(?:^\s*(?:[#ℹ]\s*)?(?:pass(?:ed)?|success(?:ful)?)\s+[1-9]\d*\b|\b[1-9]\d*\s+passed\b|^ok\s+\S.*\s[\d.]+s\s*$|\b[1-9]\d*\s+(?:runs?|examples?),\s*(?:[1-9]\d*\s+assertions?,\s*)?0 failures?)/im;
const namedPass =
  /(?:^\s*(?:[✓✔]\s*|ok\s+\d+\s*-\s*|PASS\s+)\S|^\S+::\S+\s+PASSED\b|^test\s+\S+\s+\.\.\.\s+ok$)/i;
const namedFail = /^\s*(?:[✖✗×]\s+|not ok\s+\d+\s*-\s*|FAIL(?:ED)?\s+)\S/i;
const zeroFailures =
  /(?:^\s*(?:[#ℹ]\s*)?(?:fail(?:ed)?|errors?)\s+0\b|\b0 (?:failed|failures?)\b)/im;

function subjects(text: string): Set<string> {
  const words =
    text
      .replace(/https?:\/\/[^\s)]+/gi, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .replace(/\b(?:reload|refresh|reopen)(?:ed|ing|s)?\b/g, "reload")
      .replace(/\b(?:saved|saves|saving)\b/g, "save")
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(
    words
      .filter((word) => !commonWords.has(word))
      .map((word) => (word.length > 4 ? word.replace(/s$/, "") : word))
      .filter((word) => !commonWords.has(word)),
  );
}

const genericActions = new Set(
  "after before during again new existing local actual live built real save reload persist keep disappear click enter read back show appear open display page".split(
    " ",
  ),
);

function matchesSubject(wanted: ReadonlySet<string>, label: string) {
  const actual = subjects(label);
  if (wanted.size === 0) return false;
  for (const word of wanted) {
    if (
      (["reload", "save", "delete", "undo", "redo", "logout"].includes(word) || /^\d/.test(word)) &&
      !actual.has(word)
    )
      return false;
  }
  // "Save the avatar after reload" does not verify notes, even though both actions match.
  const subject = [...wanted].filter((word) => !genericActions.has(word));
  if (subject.length && !subject.some((word) => actual.has(word))) return false;
  let matched = 0;
  for (const word of wanted) if (actual.has(word)) matched++;
  // A long request often describes both the symptom and the desired behavior in different words.
  return matched >= Math.min(2, wanted.size);
}

function unwrapCommand(value: string) {
  const trimmed = value.trim();
  const shell = /^(?:\S*\/)?(?:bash|zsh|sh)\s+-(?:l?c)\s+(['"])(.*)\1$/s.exec(trimmed);
  return shell?.[2] ?? trimmed;
}

function testedResult(
  item: Extract<OrchestrationV2TurnItem, { type: "command_execution" }>,
  goal: string,
  wanted: ReadonlySet<string>,
) {
  if (item.status !== "completed" && item.status !== "failed") return;
  let command = unwrapCommand(item.input).replace(
    /^cd\s+(?:[\w./-]+|"[\w.\s/-]+"|'[\w.\s/-]+')\s*&&\s*/,
    "",
  );
  const reportExit = /;[ \t]*echo[ \t]+"EXIT_STATUS=\$\?"$/;
  const reportsExit = reportExit.test(command);
  command = command.replace(reportExit, "").trim();
  const piped = /\s*\|\s*tail\s+(?:-n\s+|-)\d+\s*$/.test(command);
  command = command
    .replace(/\s*\|\s*tail\s+(?:-n\s+|-)\d+\s*$/, "")
    .replace(/\s+2>&1\s*$/, "")
    .trim();
  if (!testRunner.test(command) || /[;&|<>\n$\x60]/.test(command)) return;
  const output = NodeUtil.stripVTControlCharacters(commandItemOutput(item) ?? "");
  if (reportsExit && (!/\r?\nEXIT_STATUS=0\s*$/.test(output) || !zeroFailures.test(output))) return;
  const lines = output.split(/\r?\n/);
  const failed =
    item.status === "failed" ||
    item.outputIndicatesFailure === true ||
    (item.exitCode != null && item.exitCode !== 0) ||
    failingTests.test(output);
  const summary = lines.find(
    (line) =>
      (failed ? failingTests : passingSummary).test(line) &&
      !/^\s*(?:Test Files|Test Suites)\b/i.test(line),
  );
  if (!summary || (!failed && piped && !zeroFailures.test(output))) return;
  const names = failed ? namedFail : namedPass;
  const runNames = lines.filter(
    (line) => names.test(line) && !/\b(?:skip(?:ped)?|todo|pending)\b/i.test(line),
  );
  // A single invoked file can identify the requested suite, but cannot attest to its behavior.
  // E.g. "audio export test passes AND the exported clip is 48000 Hz" needs the latter
  // in the runner's actual assertion, even when the command names audio-export.test.mjs.
  const selection = command.replace(testRunner, "").trim();
  const path = /^(?:--\s+|run\s+)?([\w./][\w./-]*\.[\w]+)$/.exec(selection)?.[1];
  const suite = path && /test|spec/i.test(path) ? subjects(path) : undefined;
  const clauses = goal
    .split(/\band\b|[;\n]/i)
    .map((text) => ({
      terms: subjects(text),
      suiteName:
        /^\s*(.+?)\s+(?:tests?|test suite)\s+(?:pass(?:es)?|succeeds?|is green)[.!]?\s*$/i.exec(
          text,
        )?.[1],
      // Numeric results and their units alone could also describe a different measured item.
      subject: subjects(text.replace(/\b\d+(?:\.\d+)?\s*[\p{L}]+\b/gu, "")),
    }))
    .filter((clause) => clause.terms.size);
  const scopeInPath = (name: string) => {
    const terms = subjects(name);
    return !!suite && terms.size > 0 && [...terms].every((word) => suite.has(word));
  };
  const measured = (text: string) =>
    [...text.matchAll(/\b(\d+(?:\.\d+)?)\s*((?:k|m|g)?hz|ms|s|px|kb|mb|gb)\b/gi)].map(
      ([, number, unit]) => number + unit!.toLowerCase(),
    );
  const expectedMeasures = measured(goal);
  const precise = runNames.find((label) => {
    const actual = subjects(label);
    if (
      !matchesSubject(wanted, label) ||
      !expectedMeasures.every((v) => measured(label).includes(v))
    )
      return false;
    return clauses.every(({ terms, suiteName, subject }) => {
      if (suiteName)
        return matchesSubject(terms, label) || (clauses.length > 1 && scopeInPath(suiteName));
      if (!matchesSubject(terms, label)) return false;
      if (![...terms].some((word) => /^\d/.test(word))) return true;
      const concrete = [...subject].filter(
        (word) => word !== "confirm" && !genericActions.has(word),
      );
      return !concrete.length || concrete.some((word) => actual.has(word));
    });
  });
  if (reportsExit && !precise) return;
  const general = wanted.size === 0 && /\btests?\b/i.test(goal);
  const selectedFile =
    !lines.some((line) => namedPass.test(line) || namedFail.test(line)) &&
    clauses.length === 1 &&
    clauses[0]?.suiteName &&
    scopeInPath(clauses[0].suiteName);
  if (!precise && !general && !selectedFile) return;
  const detail = precise ?? (selectedFile ? `${selection} · ${summary.trim()}` : summary.trim());
  return { passed: !failed, detail: detail.trim().slice(0, 320) };
}

interface PageCheck {
  url?: string | undefined;
  title?: string | undefined;
  tree?: string | undefined;
  typed?: string | undefined;
  field?: string | undefined;
  fieldId?: string | undefined;
  submitted?: boolean;
  reloaded?: boolean;
  acted?: boolean;
}

function pageUrl(value: unknown) {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url;
  } catch {
    /* A missing or invalid URL cannot establish a navigation. */
  }
}

function locatorLabel(input: Readonly<Record<string, unknown>>, tree: string | undefined) {
  const target = input.locator ?? input.selector;
  if (typeof target !== "string") return "";
  if (!target.startsWith("aria-ref=")) return target;
  const ref = target.slice("aria-ref=".length);
  return tree?.split("\n").find((line) => line.includes(`[ref=${ref}]`)) ?? "";
}

// Expressions must actually execute a read or reload; a function literal has no effect.
const reloadExpression =
  /^\s*(?:window\.)?location\.reload\(\)\s*(?:;\s*(?:'[^'\\\r\n]*'|"[^"\\\r\n]*")\s*)?;?\s*$/;
const domReadExpression =
  /^document\.(querySelector|getElementById)\(\s*(?:'([^'\\\r\n]+)'|"([^"\\\r\n]+)")\s*\)\??\.(value|textContent)$/;
const storageReadExpression =
  /^(?:window\.)?(?:localStorage|sessionStorage)\.getItem\(\s*(?:'[^'\\\r\n]+'|"[^"\\\r\n]+")\s*\)$/;

// Accept direct reads, or a flat diagnostic object made entirely from those reads.
// Only a .value read from the same field can prove persistence. Storage and status text cannot.
function readPageFields(
  expression: string,
  result: unknown,
  page: PageCheck,
): { value?: unknown } | undefined {
  if (expression.length > 4096) return;
  const source = expression.trim().replace(/;$/, "").trim();
  const isSavedField = (match: RegExpExecArray | null) => {
    if (match?.[4] !== "value") return false;
    const literal = match[2] ?? match[3];
    const selector = match[1] === "getElementById" ? "#" + literal : literal;
    return (
      selector === page.field || (page.fieldId !== undefined && selector === "#" + page.fieldId)
    );
  };
  const direct = domReadExpression.exec(source);
  if (direct || storageReadExpression.test(source))
    return { value: isSavedField(direct) ? result : undefined };
  const record = /^JSON\.stringify\(\s*\{([^{}]+)\}\s*\)$/.exec(source);
  if (!record || typeof result !== "string") return;
  let values: unknown;
  try {
    values = JSON.parse(result);
  } catch {
    return;
  }
  if (!values || typeof values !== "object" || Array.isArray(values)) return;
  let value: unknown;
  const seen = new Set<string>();
  for (const property of record[1]!.split(",")) {
    const pair = /^\s*([A-Za-z_$][\w$]*)\s*:\s*(.+?)\s*$/s.exec(property);
    if (!pair) return;
    const [, key, read] = pair as RegExpExecArray & [string, string, string];
    const match = domReadExpression.exec(read);
    if (seen.has(key) || (!match && !storageReadExpression.test(read))) return;
    seen.add(key);
    if (isSavedField(match) && Object.hasOwn(values, key))
      value = (values as Record<string, unknown>)[key];
  }
  return { value };
}
const namedField = /^\s*- (textbox|searchbox|combobox) ("(?:[^"\\]|\\.)+")/;

function fieldValueFromTree(tree: string, original: string | undefined) {
  const identity = original?.match(namedField)?.[0]?.trim();
  if (!identity) return;
  const fields = tree
    .split("\n")
    .filter((line) => line.match(namedField)?.[0]?.trim() === identity);
  if (fields.length !== 1) return;
  const tail = fields[0]!.trim().slice(identity.length);
  const value = /^(?:\s+\[[^\]\r\n]*\])*\s*:\s*(.*)$/.exec(tail)?.[1];
  if (!value?.startsWith('"')) return value;
  try {
    // The browser quotes strings containing a colon, quotes or other snapshot punctuation.
    const decoded: unknown = JSON.parse(value);
    return typeof decoded === "string" ? decoded : undefined;
  } catch {
    return;
  }
}

function pageCheck(
  tool: string,
  page: PageCheck,
  data: Readonly<Record<PropertyKey, unknown>>,
  input: Readonly<Record<string, unknown>>,
  goal: string,
  wanted: ReadonlySet<string>,
  requestedPages: readonly URL[],
) {
  const icon = data.toolIcon;
  const url = pageUrl(
    data.url ??
      (typeof icon === "object" && icon !== null && "pageUrl" in icon ? icon.pageUrl : undefined),
  );
  const isNavigation = tool === "preview_open" || tool === "preview_navigate";
  if (isNavigation || (url && page.url !== url.href)) {
    if (tool === "preview_navigate" && url && page.url === url.href && page.submitted) {
      page.reloaded = true;
    } else {
      page.typed = page.field = page.fieldId = page.tree = page.title = undefined;
      page.submitted = page.reloaded = page.acted = false;
    }
    page.url = url?.href;
  }
  if (typeof data.title === "string") page.title = data.title;
  if (isNavigation || data.loadError != null || data.available === false) return;
  if (
    requestedPages.length &&
    !requestedPages.some((target) => {
      const here = pageUrl(page.url);
      return (
        here?.origin === target.origin &&
        ((target.pathname === "/" && !target.search && !target.hash) ||
          here.pathname === target.pathname) &&
        (!target.search || here.search === target.search) &&
        (!target.hash || here.hash === target.hash)
      );
    })
  )
    return;
  if (tool === "preview_act") {
    const label = locatorLabel(input, page.tree);
    if (input.action === "type" && typeof input.text === "string" && input.text.trim()) {
      page.typed = input.text;
      page.field = label;
      page.fieldId = typeof data.typedFieldId === "string" ? data.typedFieldId : undefined;
      page.submitted = page.reloaded = false;
    } else if (input.action === "click" || (input.action === "press" && input.key === "Enter")) {
      page.submitted =
        page.typed !== undefined &&
        (!/\bsav(?:e|es|ed|ing)\b/i.test(goal) ||
          /sav(?:e|es|ing)|submit/i.test(label) ||
          (input.action === "press" && !/\bsave button\b/i.test(goal)));
      page.reloaded = false;
    }
    if (["click", "press", "type", "select"].includes(String(input.action))) page.acted = true;
    return;
  }
  const expression = typeof input.expression === "string" ? input.expression : "";
  if (tool === "preview_evaluate" && reloadExpression.test(expression)) {
    page.reloaded = page.submitted === true;
    page.tree = undefined;
    return;
  }
  const fieldRead =
    tool === "preview_evaluate" ? readPageFields(expression, data.value, page) : undefined;
  if (tool === "preview_evaluate" && !fieldRead) {
    page.typed = undefined;
    page.submitted = page.reloaded = page.acted = false;
    return;
  }
  const text =
    typeof input.text === "string" && tool === "preview_wait_for" ? input.text : undefined;
  const tree =
    tool === "preview_snapshot" && typeof data.accessibilityTree === "string"
      ? data.accessibilityTree
      : undefined;
  if (tree !== undefined) page.tree = tree;
  if (persistenceWords.test(goal)) {
    const typed = page.typed;
    if (!typed || !page.reloaded || !page.url) return;
    const subject = new Set(
      [...wanted].filter(
        (word) =>
          !["save", "reload", "persist", "after", "keep", "disappear", "disappears"].includes(word),
      ),
    );
    const pageLabel = [page.title, page.field, pageUrl(page.url)?.pathname].join(" ");
    if (subject.size && ![...subjects(pageLabel)].some((word) => subject.has(word))) return;
    // A page-wide wait would also match the entered value in a sidebar or status message.
    // Read the same selector, or the unique named field originally targeted by its snapshot ref.
    const value = fieldRead
      ? fieldRead.value
      : tree
        ? fieldValueFromTree(tree, page.field)
        : undefined;
    if (typeof value === "string") {
      return value === typed
        ? { passed: true, detail: "The saved field held the same value after the page reopened." }
        : {
            passed: false,
            detail: "The saved field held a different value after the page reopened.",
          };
    }
    return;
  }
  if (
    tool !== "preview_wait_for" ||
    /\b(?:not|never|disappear|without|hidden|fit|width|height|overlap)\b/i.test(goal)
  )
    return;
  const target = text ?? (typeof input.urlIncludes === "string" ? input.urlIncludes : undefined);
  if (
    target &&
    matchesSubject(wanted, target) &&
    (page.acted || /\b(?:visible|appears?|shows?|contains?|opens?)\b/i.test(goal))
  ) {
    return {
      passed: true,
      detail:
        (text ? "Found the requested text on the page: " : "The page reached: ") +
        target.slice(0, 240),
    };
  }
}

/** Caller supplies activity from exactly one attempt, in projection order. */
export function inspectWorkCheck(
  condition: string,
  items: readonly OrchestrationV2TurnItem[],
): { passed: boolean; receipt: WorkCheckReceipt } | undefined {
  const wanted = subjects(condition);
  const needsBrowser =
    /\b(?:in|use|using|through|with) (?:the |a )?(?:(?:real|built-in|actual|live) )?(?:browser|chrome)\b/i.test(
      condition,
    );
  const needsTestSuite =
    /\b(?:(?:run|pass) (?:the |all )*tests|test suite|(?:unit|integration|regression) tests?|(?:npm|pnpm|yarn|bun) (?:run )?test)\b/i.test(
      condition,
    );
  const requestedPages = (condition.match(/https?:\/\/[^\s)"'<>]+/gi) ?? [])
    .map((raw) => pageUrl(raw.replace(/[.,;!?]+$/, "")))
    .filter((url) => url !== undefined);
  const pages = new Map<string, PageCheck>();
  let evidence: { passed: boolean; receipt: WorkCheckReceipt } | undefined;
  let lastChangeAt = -Infinity;
  for (const item of items) {
    if (item.toolNonExecutionKind) {
      evidence = undefined;
      continue;
    }
    let detail: string | undefined;
    let passed = true;
    if (item.type === "file_change") {
      // A check cannot establish the outcome of an edit that is still in flight.
      if (["idle", "pending", "running", "waiting"].includes(item.status)) return;
      evidence = undefined;
      pages.clear();
      lastChangeAt = Math.max(
        lastChangeAt,
        DateTime.toEpochMillis(item.completedAt ?? item.updatedAt),
      );
      continue;
    }
    if (item.type === "command_execution") {
      const command = unwrapCommand(item.input);
      // npm never ran project code when its requested script was absent. Preserve only a
      // browser-specific result when running the suite was not itself part of the request.
      if (
        needsBrowser &&
        !needsTestSuite &&
        command === "npm test" &&
        (item.status === "failed" || item.exitCode === 1) &&
        /^(?:Error: Exit code 1\r?\n)?npm error Missing script: "test"\r?\nnpm error\r?\nnpm error To see a list of scripts, run:\r?\nnpm error   npm run(?:\r?\nnpm error A complete log of this run can be found in: [^\r\n]+)?\s*$/.test(
          commandItemOutput(item) ?? "",
        )
      )
        continue;
      const result = needsBrowser ? undefined : testedResult(item, condition, wanted);
      detail = result?.detail;
      passed = result?.passed ?? false;
      if (
        !detail &&
        item.status === "completed" &&
        /^(?:(?:pwd|git (?:status|diff))(?:\s+[\w./-]+)*|cd\s+(?:[\w./-]+|"[\w ./-]+"|'[\w ./-]+'))$/.test(
          command,
        )
      )
        continue;
      evidence = undefined;
      if (!detail) {
        pages.clear();
        lastChangeAt = Math.max(
          lastChangeAt,
          DateTime.toEpochMillis(item.completedAt ?? item.updatedAt),
        );
      }
    } else if (item.type === "dynamic_tool") {
      const tool = resolvePoseidonMcpToolId(item.toolName);
      // A rejected lookup of this obsolete close spelling never reached the browser.
      if (
        item.status === "failed" &&
        item.toolName === "mcp__poseidon__preview_close" &&
        item.output === "Error: No such tool available: mcp__poseidon__preview_close"
      )
        continue;
      if (tool === "poseidon_preview_close") {
        // Closing the preview is cleanup. Keep any prior check, but never reuse a closed tab's actions.
        pages.clear();
        continue;
      }
      if (!tool?.startsWith("preview_")) {
        if (
          /^(?:Read|Grep|Glob|ToolSearch|StructuredOutput)$/i.test(item.toolName ?? "") ||
          tool === "poseidon_submit_output" ||
          tool === "send_to_user"
        )
          continue;
        evidence = undefined;
        pages.clear();
        lastChangeAt = Math.max(
          lastChangeAt,
          DateTime.toEpochMillis(item.completedAt ?? item.updatedAt),
        );
        continue;
      }
      const input = item.input;
      if (!input || typeof input !== "object" || Array.isArray(input)) continue;
      const args = input as Readonly<Record<string, unknown>>;
      const data = successfulToolResultData(
        item.output,
        tool === "preview_snapshot" ? "visibleText" : undefined,
      );
      const requested = typeof args.tabId === "string" ? args.tabId : undefined;
      const returned = typeof data?.tabId === "string" ? data.tabId : undefined;
      const tab = returned ?? requested;
      if (!tab || (requested && returned && requested !== returned)) {
        // Older actions sometimes identify only a URL. Separate tabs can show the same URL.
        evidence = undefined;
        pages.clear();
        continue;
      }
      if (item.status !== "completed" || data === undefined) {
        evidence = undefined;
        const page = pages.get(tab);
        // An unsuccessful wait only establishes a missing postcondition if the browser itself timed out.
        const errorText =
          typeof item.output === "string"
            ? item.output.slice(0, 4096)
            : Array.isArray(item.output) && typeof item.output[0]?.text === "string"
              ? item.output[0].text.slice(0, 4096)
              : "";
        if (
          tool === "preview_wait_for" &&
          page &&
          /timed? ?out|timeout/i.test(errorText) &&
          pageCheck(tool, page, {}, args, condition, wanted, requestedPages)
        ) {
          evidence = {
            passed: false,
            receipt: {
              itemId: item.id,
              detail: "The browser timed out waiting for the requested result on this page.",
            },
          };
        }
        pages.delete(tab);
        continue;
      }
      const page = pages.get(tab) ?? {};
      pages.set(tab, page);
      const result = needsTestSuite
        ? undefined
        : pageCheck(tool, page, data, args, condition, wanted, requestedPages);
      detail = result?.detail;
      passed = result?.passed ?? false;
      if (!["preview_status", "preview_recording_stop", "preview_recording_start"].includes(tool))
        evidence = undefined;
    } else continue;
    if (detail && DateTime.toEpochMillis(item.startedAt ?? item.updatedAt) >= lastChangeAt)
      evidence = { passed, receipt: { itemId: item.id, detail } };
  }
  return evidence;
}

interface WorkCheckReceipt {
  readonly itemId: TurnItemId;
  readonly detail: string;
}

export function observedWorkCheck(condition: string, items: readonly OrchestrationV2TurnItem[]) {
  const result = inspectWorkCheck(condition, items);
  return result?.passed ? result.receipt : undefined;
}

export function failedWorkCheck(condition: string, items: readonly OrchestrationV2TurnItem[]) {
  const result = inspectWorkCheck(condition, items);
  return result?.passed === false ? result.receipt : undefined;
}
