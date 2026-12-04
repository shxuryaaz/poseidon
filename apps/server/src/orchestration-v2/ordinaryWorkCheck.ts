import type {
  MessageId,
  RunAttemptId,
  OrchestrationV2AppThread,
  OrchestrationV2ConversationMessage,
  OrchestrationV2Run,
  OrchestrationV2TurnItem,
} from "@poseidon/contracts";

import * as Effect from "effect/Effect";
import { POSEIDON_WORK_CHECK_INSTRUCTIONS } from "@poseidon/provider-core/server/orchestrationInstructions";
import type { ProjectionStoreV2Shape } from "./ProjectionStore.ts";
import {
  currentAttemptWorkItems,
  inspectWorkCheck,
  WORK_CHECK_ITEM_TYPES,
} from "./workVerification.ts";

export const WORK_CHECK_FOLLOW_UP =
  "Poseidon could not confirm the previous fix from its recorded actions. Continue that request and check the result. " +
  POSEIDON_WORK_CHECK_INSTRUCTIONS;

export function privateWorkChat(thread: OrchestrationV2AppThread): boolean {
  return (
    thread.interactionMode === "default" &&
    !thread.linkOrigin &&
    !thread.guestShare &&
    !thread.workflowRun &&
    !thread.delegatedFrom &&
    !thread.lineage.sideChat &&
    thread.lineage.relationshipToParent !== "subagent"
  );
}

export function authoredWorkMessage(message: OrchestrationV2ConversationMessage): boolean {
  return (
    message.createdBy === "user" &&
    (message.creationSource === "web" || message.creationSource === "mobile") &&
    !message.notification &&
    !message.context?.guest &&
    !message.scheduledTaskId &&
    !message.linkedSender &&
    !message.senderThreadId &&
    !message.workflowScript
  );
}

// Only an explicit implementation request merits a check without an observed edit. Ambiguous
// requests (including other languages) use a real file change as the signal.
export function workRequestIntent(text: string): "fix" | "after-edit" | "skip" {
  const request = text.trim().replace(/[’‘]/g, "'");
  if (
    !request ||
    request.startsWith("/") ||
    /(?:^|[.;,:!?(—\n]\s*|\b(?:please|and|but)\s+)no (?:code |file )?(?:changes?|edits?|tests?|checks?)\b/i.test(
      request,
    ) ||
    /\b(?:skip|omit) (?:the |all |any )?(?:tests?|verification|checks?)\b/i.test(request) ||
    /\b(?:do not|don't|never) (?:make (?:any )?(?:changes|edits)|(?:change|edit|implement|fix) (?:anything|it|this|files|code)|(?:verify|test|run (?:any )?(?:tests?|checks?))\b)/i.test(
      request,
    ) ||
    /\b(?:(?:just|only) (?:discuss|explain|talk|plan|review|suggest|brainstorm)|(?:discuss|talk|explain|plan) only|without (?:changing (?:anything|files|code)|editing (?:anything|files|code)|implementing|running tests))\b/i.test(
      request,
    ) ||
    /^(?:stop|pause|cancel)(?:\s+(?:here|now|this|working))?[.!]?$/i.test(request)
  )
    return "skip";
  if (
    /^(?:(?:please|can you|could you|would you)\s+)*(?:explain|discuss|review|brainstorm|describe|tell me|talk (?:to|me)|how (?:do|can|could|should|would|might|will)|what|why|does|should (?:i|we)|is (?:this|it)|do (?:we|i) need)\b/i.test(
      request,
    )
  ) {
    return /\b(?:and|then)\s+(?:then\s+)?(?:fix|implement|patch|update|change|repair)\b/i.test(
      request,
    )
      ? "after-edit"
      : "skip";
  }
  return /^(?:(?:please|now|can you|could you|would you|can we|help me)\s+)*(?:fix|implement|repair|refactor|patch|debug)\b/i.test(
    request,
  )
    ? "fix"
    : "after-edit";
}

function checkOrdinaryWork(
  condition: string,
  intent: "fix" | "after-edit",
  items: ReadonlyArray<OrchestrationV2TurnItem>,
): NonNullable<OrchestrationV2Run["workCheck"]> | undefined {
  if (
    intent === "after-edit" &&
    !items.some((item) => item.type === "file_change" && item.status === "completed")
  )
    return;
  const check = inspectWorkCheck(condition, items);
  if (!check)
    return {
      status: "unverified",
      detail: "No passing check for the requested behavior was recorded.",
    };
  return {
    status: check.passed ? "passed" : "unverified",
    detail: check.receipt.detail,
    evidenceItemId: check.receipt.itemId,
  };
}

function needsHumanInput(items: ReadonlyArray<OrchestrationV2TurnItem>): boolean {
  return items.some(
    (item) =>
      item.type === "run_interrupt_request" ||
      item.toolNonExecutionKind === "user-rejected" ||
      item.type === "approval_request" ||
      (item.type === "secret_request" && item.secretStatus !== "saved") ||
      (item.type === "user_input_request" && !item.questionAnswer) ||
      (item.type === "link_request" && item.linkStatus !== "linked") ||
      (item.type === "assistant_message" &&
        !item.streaming &&
        /\b(?:(?:please|you (?:will )?need to|you must|could you|can you) (?:sign in|log in|authenticate|grant|approve|authorize|provide (?:your |the )?(?:password|credentials|token|access)|confirm (?:which|that I (?:can|may|should)))|(?:need|requires?|awaiting|waiting for) (?:your |user )(?:access|approval|permission|confirmation|input|credentials)|(?:requires?|needs?) (?:a |an )?(?:login|sign.in|password|access token|authentication|permission)|permission denied|access denied)\b/i.test(
          item.text,
        )),
  );
}

// Read only this run. Previous attempts can share a run ID, including after a steering restart.
export function checkStoredWork(
  store: ProjectionStoreV2Shape,
  run: OrchestrationV2Run,
  attemptId: RunAttemptId,
  messageId: MessageId,
  condition: string,
  intent: "fix" | "after-edit",
  isFollowUp: boolean,
) {
  return store
    .getThreadRecords(run.threadId, ["turnItems", "providerTurns"], {
      turnItemRunId: run.id,
      providerTurnAttemptIds: [attemptId],
      turnItemTypes: [
        ...WORK_CHECK_ITEM_TYPES,
        "user_message",
        "assistant_message",
        "approval_request",
        "user_input_request",
        "secret_request",
        "link_request",
        "run_interrupt_request",
      ],
    })
    .pipe(
      Effect.map(({ turnItems, providerTurns }) => {
        if (
          turnItems.some(
            (item) =>
              item.type === "user_message" &&
              item.createdBy === "user" &&
              item.messageId !== messageId,
          )
        )
          return;
        const items = currentAttemptWorkItems(run, providerTurns, turnItems);
        const workCheck = checkOrdinaryWork(condition, intent, items);
        if (!workCheck) return;
        const blocked = workCheck.status === "unverified" && needsHumanInput(turnItems);
        return {
          workCheck:
            blocked && !workCheck.evidenceItemId
              ? { ...workCheck, detail: "The check stopped for permission or user input." }
              : workCheck,
          retry: !isFollowUp && workCheck.status === "unverified" && !blocked,
        };
      }),
      Effect.catch((cause) =>
        Effect.as(
          Effect.logWarning("Could not read the actions for a work check", {
            runId: run.id,
            cause,
          }),
          intent === "fix"
            ? {
                workCheck: {
                  status: "unverified" as const,
                  detail: "Could not read the actions for this check.",
                },
                retry: false,
              }
            : undefined,
        ),
      ),
    );
}
