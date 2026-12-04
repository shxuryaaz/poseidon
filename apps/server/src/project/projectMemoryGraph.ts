import type {
  ProjectMemoryGraph,
  ProjectMemoryNode,
  ProjectMemorySource,
  ThreadId,
} from "@poseidon/contracts";

export interface MemoryFact {
  readonly kind: "decision" | "file" | "topic";
  readonly value: string;
  readonly excerpt: string;
}

export interface IndexedMemoryFact extends MemoryFact {
  readonly messageId: string;
  readonly threadId: ThreadId;
  readonly threadTitle: string;
  readonly parentThreadId?: ThreadId | null;
  readonly ordinal: number;
  readonly updatedAt: string;
  readonly seq: number;
  readonly authored: number;
}

export interface MemoryNote {
  readonly id: string;
  readonly text: string;
  readonly updatedAt: string;
  readonly seq: number;
}

const fileReference =
  /(?:^|[\s(`"'@])((?:\.\/)?(?:[\w.@%-]+\/)+[\w.@%-]+\.[a-zA-Z][\w-]{0,9}|[\w@%-]+\.(?:tsx?|jsx?|mjs|cjs|md|py|rs|go|css|scss|html|sql|toml|ya?ml|json|swift|kt|java|sh|vue|svelte))(?=[:\s\]),`"';!?]|\.(?:\s|$)|$)/g;
const decision =
  /^(?:we(?:'ve| have)? (?:decided|agreed|settled on|chose)\b|i(?:'ve| have)? (?:decided|chosen|prefer)\b|let['’]s (?:use|keep|go with|switch to)\b|remember(?: that| to|\s*:)|always\b|never\b)/i;
const decisionLabel = /^(?:project\s+)?decision\s*:\s*/i;
const projectScope = /^for\s+this\s+project\b[\s,:—-]*/i;
const quotedOrTentative =
  /^(?:[>"'“‘`]|(?:for example|example|suppose|hypothetically|maybe|perhaps|should|could|would|what|which|who|when|where|why|how)\b|e\.g\.|(?:can|may|will|do|does|did|is|are|has|have)\s+(?:we|i|you|it|the|this|our)\b)/i;
const exampleHeading = /^(?:(?:for |an? |here(?:'s| is) an? )?example|sample)(?:\s+\d+)?\s*:\s*$/i;
const userPreference =
  /^(?:please\s+)?(?:use|keep|prefer|choose|switch|replace|swap|set|change|update|go with|stick (?:to|with)|make sure|from now on|do not|don[’']t|we need to|i want (?:all|every|the|this|our|each))\b/i;
const correctionPrefix =
  /^(?:(?:actually|on second thought|i changed my mind|from now on|instead)\s*[,—:-]?\s+|no,\s+|(?:correction|updated decision)\s*:\s*)/i;
const choose =
  /^(?:please\s+)?(?:use|keep|prefer|choose|switch to|go with|stick (?:to|with))\s+(.+)$/i;
const temporaryScope =
  /\b(?:(?:(?:just|only) )?this (?:once|time)|for now|as a one[- ]off|(?:(?:for|in|on) this|(?:only|just) (?:for|in|on) the) (?:mockup|prototype|draft|demo|preview|test|example|experiment|build|run|turn|task|chat|session|request)|temporarily)\b(?: only)?/i;
const temporaryClause = new RegExp(
  `(?:,[ \\t]*(?:but )?)?(?:(?:just|only) )?${temporaryScope.source}[ \\t]*[,\\u2014:]?`,
  "gi",
);
const display =
  "(?:(?:desktop|mobile|web|ios|android|macos|windows|linux)(?: (?:app|version|site|devices?))?|(?:dark|light)[ -](?:mode|theme))";
const displayScope = new RegExp(
  `\\b(?:only )?(?:on|in|for) (?:the )?(${display}(?: (?:and|or) ${display})*)(?: only)?(?=\\s*(?:[,.!?:;\\u2014]|$)|\\s+(?:to|on|in|for|instead of|rather than|from now on)\\b)`,
  "gi",
);

function scopedInstruction(text: string) {
  const scopes = new Set<string>();
  const instruction = text.replace(displayScope, (_match, scope: string) => {
    for (const name of scope.toLowerCase().split(/ (?:and|or) /))
      scopes.add(name.split(/[ -]/)[0]!);
    return "";
  });
  return {
    instruction: instruction
      .replace(/^\s*[,—:-]\s*/, "")
      .replace(/\s+/g, " ")
      .trim(),
    scope: scopes.size ? " @" + [...scopes].sort().join("+") : "",
  };
}

// On the originating turn the explicit exception still wins over the saved project choice.
export function withoutTemporaryScope(prompt: string) {
  return prompt.replace(temporaryClause, "");
}

export function hasDeclarativeChoiceMarker(text: string) {
  return /\b(?:from\s+now\s+on|default\s+for\s+this\s+project)\b/i.test(text);
}

function declaredSetting(text: string) {
  if (!hasDeclarativeChoiceMarker(text)) return undefined;
  const statement = text.replace(/[.!]$/, "");
  const lasting = statement.replace(/\s+from now on$/i, "");
  const [left, right, other] = lasting.split(/\s+is\s+/i);
  const plain = /^[\p{L}\p{N}#][\p{L}\p{N}.#%+_-]*(?: [\p{L}\p{N}#][\p{L}\p{N}.#%+_-]*){0,5}$/u;
  if (!left || !right || other !== undefined || !plain.test(left) || !plain.test(right))
    return undefined;
  if (
    /\b(?:i|we|they|maybe|perhaps|probably|possibly|might|may|could|would|should|if|unless|or|not|example|said|says|heard|suggest(?:s|ed)?|thinks?)\b/i.test(
      lasting,
    )
  )
    return undefined;
  if (/^our default for this project$/i.test(right)) {
    const namedDefault = /^the \S+ ([\p{L}][\p{L}\p{N}_-]*)$/iu.exec(left);
    return namedDefault && choiceWords(namedDefault[1]!);
  }
  if (lasting === statement || /^our /i.test(left) === /^our /i.test(right)) return undefined;
  return choiceWords(/^our /i.test(left) ? left : right);
}

const credential =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:api[_-]?key|password|passwd|secret|access[_-]?token|authorization)\b["']?\s*[:=]|\bBearer\s+\S{10}|\b(?:sk-|gh[opusr]_|github_pat_|AKIA)[A-Za-z0-9_-]{10,}|https?:\/\/[^\s/]+:[^\s/]+@/i;

export function extractMemoryFacts(text: string, role: "user" | "assistant"): MemoryFact[] {
  const facts = new Map<string, MemoryFact>();
  const add = (kind: MemoryFact["kind"], value: string, excerpt: string) => {
    if (value && facts.size < 16) facts.set(kind + ":" + value, { kind, value, excerpt });
  };
  // Only visible prose is evidence. Fenced examples and credential assignment lines are excluded.
  let fence = "";
  let inExample = false;
  for (const raw of text.slice(0, 16_384).split(/\r?\n/)) {
    const line = raw.trim();
    const marker = /^(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) {
        fence = "";
        inExample = false;
      }
      continue;
    }
    if (fence) continue;
    if (!line || exampleHeading.test(line)) {
      inExample = Boolean(line);
      continue;
    }
    if (inExample || credential.test(line) || temporaryScope.test(line)) continue;
    const prose = line.replace(/^(?:[-*+]\s+|\d+[.)]\s+)/, "").replaceAll("**", "");
    const body = prose.replace(decisionLabel, "").replace(projectScope, "");
    const instruction = scopedInstruction(body.replace(correctionPrefix, "")).instruction.replace(
      correctionPrefix,
      "",
    );
    if (
      body &&
      !quotedOrTentative.test(body) &&
      (decisionLabel.test(prose) ||
        decision.test(body) ||
        (role === "user" &&
          (userPreference.test(instruction) ||
            declaredSetting(instruction) ||
            (instruction !== prose &&
              /^(?:export|set|change|replace|choose|go with)\b/i.test(instruction))))) &&
      !prose.includes("?")
    ) {
      add("decision", prose.slice(0, 420), line.slice(0, 150));
    }
    for (const match of line.matchAll(/\[\[([^\][|#\n]{1,100})(?:[#|][^\][\n]{0,120})?\]\]/g)) {
      add("topic", match[1]!.trim(), match[0]);
    }
    for (const match of line.matchAll(fileReference)) {
      const path = match[1]!.replace(/^\.\//, "");
      if (path.length <= 220 && !path.split("/").includes("..")) add("file", path, match[1]!);
    }
  }
  return [...facts.values()];
}

function choiceWords(value: string) {
  return topicKey(value)
    .replace(/[.!;]+$/, "")
    .replace(/[“”"‘’`]/g, "")
    .replace(/^(?:the|a|an|our)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const choiceModifiers =
  /^(?:(?:old|new|current|previous|original|updated|latest|replacement|different|red|blue|green|black|white|purple|gold|yellow|gray|grey)\s+)+/;
function selection(value: string) {
  const [name, relation, qualifier] = value.split(/\s+(for|as)\s+(.+)/i);
  const named = choiceWords(name ?? "");
  const subject = named.replace(choiceModifiers, "");
  const scope = qualifier && choiceWords(qualifier);
  // Two tools used "for the website" may serve different purposes. "As the logo" names a role.
  const broad =
    scope &&
    /\b(?:website|web|site|page|app|project|release|archive|desktop|mobile|server|client|frontend|backend|header|footer|screen)\b/i.test(
      scope,
    );
  if (
    scope &&
    (relation?.toLowerCase() === "as" ||
      (!broad && subject === named && !/^(?:the|our)\s/i.test(name ?? "")))
  )
    return { subject: "setting:" + scope.replace(choiceModifiers, ""), slot: true };
  return {
    subject: "setting:" + subject + (scope ? " for " + scope : ""),
    slot: subject !== named,
  };
}

export function projectDecision(value: string) {
  if (temporaryScope.test(value)) return undefined;
  const bodyText = value.replace(decisionLabel, "").replace(projectScope, "");
  if (quotedOrTentative.test(bodyText)) return undefined;
  const prose = bodyText
    .replace(/^(?:let[’']s\s+|(?:we|i)(?:[’']ve| have)? (?:decided|agreed) to\s+)/i, "")
    .replace(
      /^(?:we(?:[’']ve| have)? (?:settled on|chose)|i(?:[’']ve| have)? (?:chosen|prefer))\s+/i,
      "Use ",
    );
  const original = prose.replace(correctionPrefix, "");
  const scoped = scopedInstruction(original);
  const instruction = scoped.instruction.replace(correctionPrefix, "");
  const parts = instruction.split(
    /(?:[.!;]\s+(?:this|that) (?:replaces|overrides|supersedes)\s+|,?\s+(?:instead of|rather than|not)\s+)/i,
    2,
  );
  const claim = parts[0]!.trim().replace(/\s+instead([.!]?)$/i, "$1");
  const body = userPreference.test(claim)
    ? claim.replace(/\s+for this project(?=[.!]?$)/i, "")
    : claim;
  if (!body || /[?;]|\b(?:also|and then)\b/i.test(body)) return undefined;
  const change = /^(?:replace|swap)\s+(.+?)\s+(?:with|for)\s+(.+)$/i.exec(body);
  const selected = choose.exec(body)?.[1] ?? change?.[2];
  const setting = /^(?:set|change|switch|update)\s+(.+?)\s+to\s+.+$/i.exec(body);
  const numeric = /^(.+?)\s+(?:at|to|of|is)\s+\d[\d.,]*\s*([\p{L}%]+)\b/iu.exec(body);
  const named = /^([\p{L}][\p{L}\p{N} _-]{0,70}?)\s*(?::|=|\s+is\s+)\s*(.+)$/u.exec(body);
  const choice = selected && selection(selected);
  const field = (setting ?? named)?.[1];
  const namedSetting = declaredSetting(body) ?? (field && choiceWords(field));
  const subject = choice
    ? choice.subject
    : namedSetting
      ? "setting:" + namedSetting
      : numeric
        ? "measure:" + choiceWords(numeric[1]!) + ":" + topicKey(numeric[2]!)
        : undefined;
  if (!subject) return undefined;
  const previous = change?.[1] ?? (selected ? parts[1] : undefined);
  const namedSlot = Boolean(namedSetting || numeric || (choice && choice.slot));
  const revised =
    original !== prose ||
    instruction !== scoped.instruction ||
    parts.length > 1 ||
    change !== null ||
    claim !== instruction ||
    /^(?:switch|change|update)\b/i.test(body) ||
    (selected !== undefined && /^(?:the |our )?(?:new|updated|replacement)\s/i.test(selected));
  return {
    subject: subject + scoped.scope,
    ...(namedSlot ? { slot: true } : {}),
    ...(revised
      ? { revision: true, text: scoped.scope ? original : change ? "Use " + change[2] : body }
      : {}),
    ...(previous ? { previous: selection(previous).subject + scoped.scope } : {}),
  };
}

export function noteRecallParts(text: string) {
  const decisions = new Map(
    extractMemoryFacts(text, "user")
      .filter((fact) => fact.kind === "decision")
      .map((fact) => [fact.excerpt, projectDecision(fact.value)] as const),
  );
  if (![...decisions.values()].some(Boolean) && !temporaryScope.test(text)) return null;
  const result: Array<{ text: string; subject?: string }> = [];
  for (const line of text.split(/\r?\n/)) {
    if (temporaryScope.test(line)) continue;
    const choice = decisions.get(line.trim().slice(0, 150));
    const last = result.at(-1);
    if (choice) result.push({ text: line.trim(), ...choice });
    else if (last && !last.subject) last.text += "\n" + line;
    else result.push({ text: line });
  }
  return JSON.stringify(result.filter((part) => part.text.trim()));
}

export function noteTitle(text: string): string {
  return (text.split(/\r?\n/, 1)[0] ?? "")
    .replace(/^#{1,6}\s+/, "")
    .trim()
    .slice(0, 80);
}

export const topicKey = (label: string) => label.trim().normalize("NFKC").toLowerCase();

export function buildProjectMemoryGraph(
  project: { id: string; title: string; workspaceRoot: string },
  threads: ReadonlyArray<{ id: ThreadId; title: string; parentThreadId?: ThreadId | null }>,
  facts: ReadonlyArray<IndexedMemoryFact>,
  notes: ReadonlyArray<MemoryNote & { facts: ReadonlyArray<MemoryFact> }>,
  linkedNotes: ReadonlyArray<MemoryNote>,
): ProjectMemoryGraph {
  const nodes = new Map<string, ProjectMemoryNode>();
  const edges = new Map<string, ProjectMemoryGraph["edges"][number]>();
  const choices: Array<{
    id: string;
    subject: string;
    previous?: string;
    revision?: boolean;
    slot?: boolean;
    authored: boolean;
    updatedAt: string;
    seq: number;
    ordinal: number;
  }> = [];
  const rootId = "project:" + project.id;
  const put = (
    id: string,
    kind: ProjectMemoryNode["kind"],
    label: string,
    detail: string,
    source?: ProjectMemorySource,
  ) => {
    const prior = nodes.get(id);
    if (!prior) nodes.set(id, { id, kind, label, detail, sources: source ? [source] : [] });
    else if (
      source &&
      prior.sources.length < 8 &&
      !prior.sources.some((s) => s.threadId === source.threadId && s.messageId === source.messageId)
    ) {
      nodes.set(id, { ...prior, sources: [...prior.sources, source] });
    }
    return id;
  };
  const link = (source: string, target: string, relation?: "replaced_by") => {
    if (source !== target)
      edges.set(JSON.stringify([source, target]), {
        source,
        target,
        ...(relation ? { relation } : {}),
      });
  };
  const chat = (threadId: ThreadId, title: string, parentThreadId?: ThreadId | null) => {
    const id = "chat:" + threadId;
    put(id, "chat", title, title, {
      threadId,
      label: title,
      ...(parentThreadId ? { parentThreadId } : {}),
    });
    link(rootId, id);
    return id;
  };
  put(rootId, "project", project.title, project.workspaceRoot);
  const titledNotes = new Map(linkedNotes.map((note) => [topicKey(noteTitle(note.text)), note]));
  const addNote = (note: MemoryNote, source?: ProjectMemorySource) => {
    const id = put("note:" + note.id, "note", noteTitle(note.text), note.text, source);
    link(rootId, id);
    return id;
  };
  const entity = (kind: "file" | "topic", value: string, source?: ProjectMemorySource) => {
    const key = kind === "topic" ? topicKey(value) : value;
    const linkedNote = kind === "topic" ? titledNotes.get(key) : undefined;
    return linkedNote
      ? addNote(linkedNote, source)
      : put(kind + ":" + key, kind, value, value, source);
  };
  for (const note of notes) {
    addNote(note);
    for (const [ordinal, fact] of note.facts.entries()) {
      if (fact.kind !== "decision") link("note:" + note.id, entity(fact.kind, fact.value));
      else {
        const choice = projectDecision(fact.value);
        if (choice)
          choices.push({
            ...choice,
            id: "note:" + note.id,
            authored: true,
            updatedAt: note.updatedAt,
            seq: note.seq,
            ordinal,
          });
      }
    }
  }
  for (const thread of threads) chat(thread.id, thread.title, thread.parentThreadId);
  const messageNodes = new Map<
    string,
    {
      decisions: Array<{ id: string; text: string }>;
      entities: Array<{ id: string; excerpt: string }>;
    }
  >();
  for (const fact of facts) {
    const source = {
      threadId: fact.threadId,
      ...(fact.parentThreadId ? { parentThreadId: fact.parentThreadId } : {}),
      messageId: fact.messageId,
      excerpt: fact.excerpt,
      label: fact.threadTitle,
    };
    const from = chat(fact.threadId, fact.threadTitle, fact.parentThreadId);
    const id =
      fact.kind === "decision"
        ? put(
            "decision:" + fact.messageId + ":" + fact.ordinal,
            "decision",
            fact.value.slice(0, 82),
            fact.value,
            source,
          )
        : entity(fact.kind, fact.value, source);
    link(from, id);
    const group = messageNodes.get(fact.messageId) ?? { decisions: [], entities: [] };
    if (fact.kind === "decision") {
      group.decisions.push({ id, text: fact.value });
      const choice = projectDecision(fact.value);
      if (choice)
        choices.push({
          ...choice,
          id,
          authored: Boolean(fact.authored),
          updatedAt: fact.updatedAt,
          seq: fact.seq,
          ordinal: fact.ordinal,
        });
    } else group.entities.push({ id, excerpt: fact.excerpt });
    messageNodes.set(fact.messageId, group);
  }
  for (const { decisions, entities } of messageNodes.values()) {
    for (const item of decisions) {
      for (const target of entities)
        if (item.text.includes(target.excerpt)) link(item.id, target.id);
    }
  }
  // Preserve the original words and source on the graph. A connection leads to the latest
  // visible choice even if an assistant repeated the obsolete wording afterwards.
  const revised = new Set(
    choices
      .filter((choice) => choice.authored && (choice.revision || choice.slot))
      .map((choice) => choice.subject),
  );
  choices.sort(
    (a, b) =>
      a.updatedAt.localeCompare(b.updatedAt) ||
      a.seq - b.seq ||
      a.ordinal - b.ordinal ||
      a.id.localeCompare(b.id),
  );
  const current = new Map<string, string>();
  for (const choice of choices) {
    if (!choice.authored || !revised.has(choice.subject)) continue;
    current.set(choice.subject, choice.id);
    if (choice.previous) current.set(choice.previous, choice.id);
  }
  for (const choice of choices) {
    const winner = current.get(choice.subject);
    if (winner) link(choice.id, winner, "replaced_by");
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}
