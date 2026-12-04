import { thrownErrorMessage } from "@poseidon/client-runtime/errors";
import { squashAtomCommandFailure } from "@poseidon/client-runtime/state/runtime";
import {
  CommandId,
  isOrchestrationV2WorkActive,
  type NodeId,
  type ScopedThreadRef,
  type ThreadId,
} from "@poseidon/contracts";
import * as DateTime from "effect/DateTime";
import { T, useGT, useMessages } from "gt-react";
import { ArrowUpRightIcon, GitForkIcon } from "lucide-react";
import { useRef, useState } from "react";
import { randomUUID } from "../../lib/utils";
import { useQuietThreadProjection } from "../../state/entities";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";
import { Textarea } from "../ui/textarea";
import { threadRelationshipStatusLabel } from "./ThreadRelationshipIcon";

export function BackgroundAgents(props: {
  readonly threadRef: ScopedThreadRef;
  readonly canStart: boolean;
  readonly runningCount: number;
  readonly onOpenThread: (threadId: ThreadId) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [open, setOpen] = useState(false);
  const [task, setTask] = useState("");
  const [starting, setStarting] = useState(false);
  const [started, setStarted] = useState(false);
  const [stopping, setStopping] = useState<NodeId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const retry = useRef<{ task: string; id: CommandId } | null>(null);
  const sending = useRef(false);
  const projection = useQuietThreadProjection(open ? props.threadRef : null)?.projection;
  const delegate = useOrchestrationCommand(threadEnvironment.delegateTask, {
    reportFailure: false,
  });
  const interrupt = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const agents = (projection?.subagents ?? []).toSorted(
    (a, b) =>
      DateTime.toEpochMillis(b.startedAt ?? b.updatedAt) -
      DateTime.toEpochMillis(a.startedAt ?? a.updatedAt),
  );
  const start = async () => {
    const prompt = task.trim();
    if (!props.canStart || sending.current || !prompt) return;
    sending.current = true;
    setStarting(true);
    setError(null);
    if (retry.current?.task !== prompt)
      retry.current = { task: prompt, id: CommandId.make(randomUUID()) };
    try {
      const result = await delegate({
        environmentId: props.threadRef.environmentId,
        input: { threadId: props.threadRef.threadId, task: prompt, commandId: retry.current.id },
      });
      if (result._tag === "Failure") {
        setError(
          thrownErrorMessage(squashAtomCommandFailure(result), m) ??
            gt("Could not start the agent."),
        );
        return;
      }
      retry.current = null;
      setStarted(true);
      setTask("");
    } finally {
      sending.current = false;
      setStarting(false);
    }
  };
  const stop = async (subagentId: NodeId) => {
    setStopping(subagentId);
    setError(null);
    try {
      const result = await interrupt({
        environmentId: props.threadRef.environmentId,
        input: { threadId: props.threadRef.threadId, subagentId },
      });
      if (result._tag === "Failure") {
        setError(
          thrownErrorMessage(squashAtomCommandFailure(result), m) ?? gt("Could not stop subagent"),
        );
      }
    } finally {
      setStopping(null);
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant="ghost-muted"
            size="xs"
            aria-label={
              props.runningCount
                ? gt("Background agents, {count} running", { count: props.runningCount })
                : gt("Background agents")
            }
            title={gt("Background agents")}
          />
        }
      >
        <GitForkIcon aria-hidden className="size-3.5" />
        <span className="hidden lg:inline">
          <T>Agents</T>
        </span>
        {props.runningCount > 0 ? (
          <span className="font-medium tabular-nums" aria-hidden>
            {props.runningCount}
          </span>
        ) : null}
      </DialogTrigger>
      <DialogPopup bottomStickOnMobile>
        <DialogHeader>
          <DialogTitle>
            <T>Background agents</T>
          </DialogTitle>
          <DialogDescription>
            <T>Give an agent a task. You can keep working in this chat.</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {props.canStart ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void start();
              }}
            >
              <Textarea
                aria-label={gt("Agent task")}
                placeholder={gt("What should the agent do?")}
                value={task}
                disabled={starting}
                rows={3}
                onChange={(event) => {
                  setStarted(false);
                  setTask(event.target.value);
                }}
              />
              <div className="flex items-center justify-between gap-3">
                <span role="status" className="text-xs text-muted-foreground">
                  {started ? gt("Agent started") : ""}
                </span>
                <Button type="submit" size="sm" disabled={starting || !task.trim()}>
                  <T>Start agent</T>
                </Button>
              </div>
            </form>
          ) : null}
          {error ? (
            <p role="alert" className="mt-2 text-sm text-destructive-foreground">
              {error}
            </p>
          ) : null}
          {agents.length > 0 ? (
            <ul aria-label={gt("Agent tasks")} className="mt-5 divide-y border-t border-border">
              {agents.map((agent) => (
                <li key={agent.id} className="flex flex-col gap-1.5 py-3">
                  <div className="flex min-w-0 items-baseline justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-muted-foreground">
                        {threadRelationshipStatusLabel(agent.status, m)}
                      </div>
                      <p className="line-clamp-2 text-sm font-medium">
                        {agent.title || agent.prompt}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {isOrchestrationV2WorkActive(agent.status) &&
                      (agent.childThreadId || agent.nativeTaskRef) ? (
                        <Button
                          type="button"
                          variant="ghost-muted"
                          size="xs"
                          disabled={stopping !== null}
                          onClick={() => void stop(agent.id)}
                        >
                          <T>Stop</T>
                        </Button>
                      ) : null}
                      {agent.childThreadId ? (
                        <Button
                          type="button"
                          variant="ghost-muted"
                          size="xs"
                          onClick={() => {
                            if (agent.childThreadId) {
                              setOpen(false);
                              props.onOpenThread(agent.childThreadId);
                            }
                          }}
                        >
                          <T>Open</T>
                          <ArrowUpRightIcon aria-hidden className="size-3" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  {agent.result || agent.progress ? (
                    <p className="line-clamp-3 whitespace-pre-line text-xs text-muted-foreground">
                      {agent.result || agent.progress}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
