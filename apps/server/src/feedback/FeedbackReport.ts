import { AgentFeedbackKind, AgentFeedbackTrace } from "@poseidon/contracts";
import { resolvePoseidonMcpToolId } from "@poseidon/shared/poseidonMcpToolPresentation";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

// Code points, as the scrubber caps them, so a valid input stays a valid report after redaction.
const FeedbackText = Schema.String.check(Schema.isMaxCodePoints(300));

/** Turns the outline of a requested report covers at least. */
export const FEEDBACK_TRACE_TURNS = 5;

const reportFields = {
  kind: AgentFeedbackKind,
  subject: Schema.String.annotate({
    description: "Poseidon tool name, `poseidon` command, or `general`.",
  }),
  expected: FeedbackText,
  actual: FeedbackText,
  workaround: FeedbackText.annotate({ description: "What you did instead, or empty." }),
  // Annotate before the default: an annotation after it never reaches the JSON schema.
  userRequested: Schema.Boolean.annotate({ description: "The user asked for this report." }).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(false)),
  ),
};

export const FeedbackInput = Schema.Struct({
  ...reportFields,
  turns: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
    .annotate({
      description: "How many recent turns, counting this one, the problem spans.",
    })
    .pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
});

export const FeedbackTrace = AgentFeedbackTrace;
export type FeedbackTrace = AgentFeedbackTrace;

const storedFields = {
  id: Schema.String,
  threadId: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  source: Schema.Literals(["mcp", "cli"]),
  sent: Schema.Boolean,
};

export const FeedbackReport = Schema.Struct({
  ...reportFields,
  ...storedFields,
  trace: Schema.NullOr(FeedbackTrace),
});

/** What `poseidon_feedback` answers: the report, with only the size of what its trace attached. */
export const FeedbackSubmitResult = Schema.Struct({
  ...reportFields,
  ...storedFields,
  trace: Schema.NullOr(FeedbackTrace.mapFields(Struct.omit(["entries"]))),
});

export const FEEDBACK_AWAITING_APPROVAL_NOTE =
  "The user sees this report in a card and chooses there whether to send it and whether to include the conversation. Nothing is sent until they do, and you will not learn their choice. Do not wait for it or send it another way. Call again only if the user asks to change it; that shows a new card.";

/** What `poseidon_feedback` answers for a requested report: shown to the user, not yet sent. */
export const FeedbackAwaitingApproval = Schema.Struct({
  status: Schema.Literal("awaiting_approval"),
  note: Schema.String,
});
export type FeedbackAwaitingApproval = typeof FeedbackAwaitingApproval.Type;

export const FEEDBACK_OFF_MESSAGE =
  "Agent feedback is off. Turn it on in Poseidon under Settings > Labs, then try again.";

export class FeedbackOffError extends Schema.TaggedError<FeedbackOffError>()(
  "FeedbackOffError",
  {},
) {
  override get message() {
    return FEEDBACK_OFF_MESSAGE;
  }
}

export type FeedbackSource = "mcp" | "cli";

// Requested reports count when their card is shown, unprompted ones when stored.
export const MAX_REPORTS_PER_TURN = 3;
// Reports from no turn, such as `poseidon feedback`, have no turn to count in.
export const MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR = 10;

export class FeedbackLimitError extends Schema.TaggedError<FeedbackLimitError>()(
  "FeedbackLimitError",
  { scope: Schema.Literals(["turn", "hour", "cards"]) },
) {
  override get message() {
    switch (this.scope) {
      case "turn":
        return `This turn already sent ${MAX_REPORTS_PER_TURN} agent feedback reports; nothing was sent.`;
      case "cards":
        return `This turn already showed the user ${MAX_REPORTS_PER_TURN} agent feedback reports to approve; nothing was shown.`;
      case "hour":
        return `This machine already sent ${MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR} agent feedback reports outside a turn in the last hour; nothing was sent.`;
    }
  }
}

export class FeedbackNotRequestedError extends Schema.TaggedError<FeedbackNotRequestedError>()(
  "FeedbackNotRequestedError",
  { source: Schema.Literals(["mcp", "cli"]) },
) {
  override get message() {
    return this.source === "cli"
      ? "Agent feedback is set to When I ask: ask your agent in a thread to send it, so you can approve what is sent."
      : "Agent feedback is set to When I ask: send a report only when the user asks for one.";
  }
}

export class FeedbackStorageError extends Schema.TaggedError<FeedbackStorageError>()(
  "FeedbackStorageError",
  { cause: Schema.Defect() },
) {
  override get message() {
    return "Could not save agent feedback.";
  }
}

/** The MCP client label `poseidon feedback` signs in with, so its reports count as `cli`. */
export const FEEDBACK_CLI_CLIENT_LABEL = "poseidon feedback cli";

/** Listed `poseidon` command paths a report may name. A CLI test keeps this in step with binCli. */
export const POSEIDON_CLI_COMMANDS: ReadonlyArray<string> = [
  "poseidon",
  "poseidon help",
  "poseidon serve",
  "poseidon app",
  "poseidon pair",
  "poseidon auth",
  "poseidon auth connect-device",
  "poseidon auth connect-device approve",
  "poseidon auth connect-device list",
  "poseidon auth connect-device revoke",
  "poseidon auth pairing",
  "poseidon auth pairing create",
  "poseidon auth pairing list",
  "poseidon auth pairing revoke",
  "poseidon auth session",
  "poseidon auth session issue",
  "poseidon auth session list",
  "poseidon auth session revoke",
  "poseidon environment",
  "poseidon environment link",
  "poseidon environment list",
  "poseidon environment unlink",
  "poseidon browser",
  "poseidon browser setup",
  "poseidon project",
  "poseidon project add",
  "poseidon project remove",
  "poseidon project rename",
  "poseidon thread",
  "poseidon thread list",
  "poseidon thread start",
  "poseidon thread send",
  "poseidon thread show",
  "poseidon feedback",
  "poseidon feedback list",
  "poseidon workflow",
  "poseidon workflow start",
  "poseidon workflow list",
  "poseidon workflow show",
  "poseidon workflow resume",
  "poseidon workflow cancel",
  "poseidon workflow signal",
  "poseidon workflow withdraw",
  "poseidon workflow questions",
  "poseidon workflow hooks",
  "poseidon workflow store",
  "poseidon workflow store list",
  "poseidon workflow store set",
  "poseidon workflow store delete",
  "poseidon up",
  "poseidon status",
  "poseidon service",
  "poseidon service install",
  "poseidon service restart",
  "poseidon service uninstall",
  "poseidon service status",
  "poseidon service protect",
  "poseidon update",
  "poseidon install",
  "poseidon uninstall",
  "poseidon theme",
  "poseidon theme set",
  "poseidon theme clear",
  "poseidon theme show",
  "poseidon trace",
  "poseidon trace summary",
  "poseidon doctor",
  "poseidon policy",
  "poseidon policy show",
  "poseidon policy check",
  "poseidon policy templates",
  "poseidon policy settings",
  "poseidon triage",
  "poseidon connect",
  "poseidon connect link",
  "poseidon connect login",
  "poseidon connect logout",
  "poseidon connect publish",
  "poseidon connect status",
  "poseidon connect unlink",
];

export type FeedbackInput = typeof FeedbackInput.Type;
export type FeedbackReport = typeof FeedbackReport.Type;

export const FEEDBACK_SUBJECT_MESSAGE =
  "Set subject to the exact Poseidon tool name, the poseidon command, or `general`.";

// The shared resolver knows the presented tools; the prefix covers the rest, such as these.
// Codex also registers `poseidon-direct` for Poseidon tools it keeps out of Code Mode.
const POSEIDON_PREFIX =
  /^(?:mcp__poseidon[-_]?code(?:[-_]direct)?__|poseidon[-_]?code(?:[-_]direct)?[.:/])/iu;

/** The bare name of a registered Poseidon tool however a provider prefixed it, else undefined. */
export const resolvePoseidonToolName = (name: string, toolNames: ReadonlyArray<string>) => {
  const tool = resolvePoseidonMcpToolId(name) ?? name.replace(POSEIDON_PREFIX, "");
  if (toolNames.includes(tool)) return tool;
  // OpenCode 2 prefixes tools with `poseidon-<thread>_`, underscores and all: the longest name wins.
  if (!/^poseidon-/iu.test(name)) return undefined;
  return toolNames
    .filter((candidate) => name.endsWith(`_${candidate}`))
    .toSorted((a, b) => b.length - a.length)[0];
};

/** The stored subject, or undefined when the value names no Poseidon tool, `poseidon` command, or `general`. */
export const resolveFeedbackSubject = (value: string, toolNames: ReadonlyArray<string>) => {
  const subject = value.trim();
  if (subject === "general" || POSEIDON_CLI_COMMANDS.includes(subject)) return subject;
  return resolvePoseidonToolName(subject, toolNames);
};
