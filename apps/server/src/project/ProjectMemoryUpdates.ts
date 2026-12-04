import {
  MessageId,
  type OrchestrationV2DomainEvent,
  type RunId,
  type ThreadId,
} from "@poseidon/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { OrchestratorV2 } from "../orchestration-v2/Orchestrator.ts";
import { ProjectionStoreV2 } from "../orchestration-v2/ProjectionStore.ts";
import { ProviderSessionManagerV2 } from "../orchestration-v2/ProviderSessionManager.ts";
import { forkParked } from "../serverActivation.ts";
import { activeHelperCorrections } from "./ProjectMemory.ts";
import { extractMemoryFacts, projectDecision } from "./projectMemoryGraph.ts";

interface HelperCorrection {
  readonly threadId: ThreadId;
  readonly runId: RunId;
  readonly entries: string;
}

export function forwardProjectCorrections<E, R>(
  send: (update: HelperCorrection, messageId: MessageId) => Effect.Effect<boolean, E, R>,
) {
  const delivered = new Map<string, string>();
  return Effect.fnUntraced(function* (event: OrchestrationV2DomainEvent) {
    let messageId: MessageId;
    if (event.type === "message.updated") {
      const m = event.payload;
      if (
        m.role !== "user" ||
        m.streaming ||
        m.createdBy !== "user" ||
        m.context?.guest ||
        m.senderThreadId ||
        m.linkedSender ||
        m.scheduledTaskId ||
        (m.creationSource !== "web" && m.creationSource !== "mobile")
      )
        return;
      if (
        !extractMemoryFacts(m.text, "user").some((fact) => {
          const choice = fact.kind === "decision" && projectDecision(fact.value);
          return choice && (choice.revision || choice.slot);
        })
      )
        return;
      messageId = m.id;
    } else if (event.type === "run.updated" && event.payload.status === "running") {
      // A queued instruction only becomes project memory once its run starts.
      messageId = event.payload.userMessageId;
    } else return;
    for (const update of yield* activeHelperCorrections(messageId)) {
      const key = [messageId, update.threadId, update.runId].map(encodeURIComponent).join("/");
      if (delivered.get(key) === update.entries) continue;
      const accepted = yield* send(update, messageId);
      if (accepted) {
        if (delivered.size >= 512) delivered.delete(delivered.keys().next().value!);
        delivered.set(key, update.entries);
      }
    }
  });
}

export const startProjectMemoryUpdates = Effect.gen(function* () {
  const engine = yield* OrchestratorV2;
  const projections = yield* ProjectionStoreV2;
  const sessions = yield* ProviderSessionManagerV2;
  const forward = forwardProjectCorrections(
    Effect.fnUntraced(function* (update, messageId) {
      const { run, providerThread, providerTurn } = yield* projections.getRunningTurnContext(
        update.threadId,
      );
      if (run?.id !== update.runId || !providerThread?.providerSessionId || !providerTurn)
        return false;
      const session = yield* sessions.get(providerThread.providerSessionId);
      if (Option.isNone(session)) return false;
      // Both drivers check that this exact turn is still active. An ordinary chat send would
      // start a new run if this helper finished in the meantime.
      if (session.value.driver !== "claudeAgent" && session.value.driver !== "codex") return false;
      return yield* session.value
        .steerTurn({
          threadId: update.threadId,
          runId: update.runId,
          providerThread,
          providerTurnId: providerTurn.id,
          message: {
            messageId: MessageId.make("project-memory:" + messageId + ":" + update.runId),
            text:
              "The project owner updated a saved choice. Apply it where relevant to your existing task and permissions.\n" +
              update.entries,
            attachments: [],
            createdBy: "system",
            creationSource: "server",
          },
        })
        .pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false),
        );
    }),
  );
  yield* forkParked(
    Stream.runForEach(engine.streamDomainEvents, (event) =>
      forward(event).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Could not pass a project correction to a running helper", { cause }),
        ),
      ),
    ).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("Project memory update listener stopped", { cause }),
      ),
    ),
  );
});
