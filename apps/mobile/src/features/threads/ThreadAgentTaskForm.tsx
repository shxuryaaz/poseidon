import {
  AuthOrchestrationOperateScope,
  canDelegateFromThread,
  CommandId,
  isDelegatedAppThread,
  isListedThreadLineage,
  type ScopedThreadRef,
} from "@poseidon/contracts";
import { T, useGT, useMessages } from "gt-react-native";
import { useRef, useState } from "react";
import { Keyboard, View } from "react-native";

import { AppText, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { uuidv4 } from "../../lib/uuid";
import { useEnvironmentServerConfig, useProject, useQuietThreadShell } from "../../state/entities";
import { formatEnvironmentQueryError } from "../../state/query";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useQuietThreadStructure } from "../../state/use-thread-detail";

export function ThreadAgentTaskForm({ target }: { readonly target: ScopedThreadRef }) {
  const gt = useGT();
  const messages = useMessages();
  const shell = useQuietThreadShell(target);
  const project = useProject(
    shell && { environmentId: target.environmentId, projectId: shell.projectId },
  );
  const detail = useQuietThreadStructure(target)?.projection;
  const enabled = useEnvironmentServerConfig(target.environmentId)?.userDelegatedTasks === true;
  const canOperate = useEnvironmentScope(target.environmentId, AuthOrchestrationOperateScope);
  const delegate = useAtomCommand(threadEnvironment.delegateTask, { reportFailure: false });
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const request = useRef<{ task: string; id: CommandId } | null>(null);
  if (
    !enabled ||
    !canOperate ||
    !shell ||
    !detail ||
    !project ||
    project.isScratch ||
    shell.archivedAt ||
    shell.deletedAt ||
    !isListedThreadLineage(shell.lineage) ||
    isDelegatedAppThread(shell.source)
  )
    return null;
  const runId = shell.source.activeRunId ?? shell.source.latestRunId;
  const run = detail.runs.find((entry) => entry.id === runId);
  if (!canDelegateFromThread(shell.source, run)) {
    return (
      <AppText className="py-3 text-sm text-foreground-muted">
        <T>Send a message in this chat before starting an agent.</T>
      </AppText>
    );
  }
  const task = draft.trim();
  const start = async () => {
    if (!task || busy) return;
    if (request.current?.task !== task) request.current = { task, id: CommandId.make(uuidv4()) };
    setBusy(true);
    setError(null);
    const result = await delegate({
      environmentId: target.environmentId,
      input: {
        threadId: target.threadId,
        task,
        commandId: request.current.id,
        creationSource: "mobile",
      },
    }).finally(() => setBusy(false));
    if (result._tag === "Failure") {
      setError(formatEnvironmentQueryError(result.cause, messages));
      return;
    }
    request.current = null;
    setDraft("");
    setStarted(true);
    Keyboard.dismiss();
  };
  return (
    <View className="gap-2 border-b border-border py-3">
      <AppTextInput
        multiline
        accessibilityLabel={gt("Agent task")}
        placeholder={gt("What should the agent do?")}
        value={draft}
        editable={!busy}
        onChangeText={(text) => {
          setDraft(text);
          setStarted(false);
          setError(null);
        }}
        className="min-h-16"
      />
      {error ? (
        <AppText accessibilityRole="alert" className="text-sm text-danger-foreground">
          {error}
        </AppText>
      ) : null}
      <View className="flex-row items-center justify-between gap-3">
        <Button
          label={gt("Start agent")}
          size="compact"
          tone="primary"
          disabled={!task}
          loading={busy}
          onPress={() => void start()}
        />
        {started ? (
          <AppText accessibilityLiveRegion="polite" className="text-sm text-foreground-muted">
            <T>Agent started.</T>
          </AppText>
        ) : null}
      </View>
    </View>
  );
}
