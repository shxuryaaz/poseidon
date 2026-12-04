import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { scopedThreadKey, scopeThreadRef } from "@poseidon/client-runtime/environment";
import {
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  type EnvironmentId,
  type ProjectId,
  type ProjectMemorySource,
} from "@poseidon/contracts";
import { T, useMessages } from "gt-react";
import { withMemorySearchResults } from "@poseidon/client-runtime/projectMemoryLayout";
import { useRetainedValue } from "../components/Sidebar.logic";
import { readThreadShell } from "../state/entities";
import { resolveThreadOpenRoute } from "../lib/sideChatPane";
import { useDebouncedValue } from "../state/queries";
import { Button } from "../components/ui/button";
import { SidebarInset } from "../components/ui/sidebar";
import { useNavigateToMainApp } from "../components/sidebar/mainAppLocation";
import { openThreadFindOnQuery } from "../components/chat/threadFindStore";
import { projectMemoryRead, projectMemorySave, projectMemoryForget } from "../state/projectMemory";
import { formatEnvironmentQueryError, useEnvironmentQuery } from "../state/query";
import { useEnvironmentScope } from "../state/session";
import { useAtomCommand } from "../state/use-atom-command";
import { ProjectMemoryView } from "./ProjectMemoryView";

export function ProjectMemoryPage({
  environmentId,
  projectId,
}: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
}) {
  const navigate = useNavigate();
  const close = useNavigateToMainApp();
  const messages = useMessages();
  const canRead = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const canEdit = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const memory = useEnvironmentQuery(
    canRead ? projectMemoryRead({ environmentId, input: { projectId } }) : null,
    messages,
  );
  const [search, setSearch] = useState("");
  const term = search.trim();
  const sent = useDebouncedValue(term, 200);
  const history = useEnvironmentQuery(
    canRead && term && sent
      ? projectMemoryRead({ environmentId, input: { projectId, search: sent } })
      : null,
    messages,
  );
  const held = useRetainedValue(
    canRead && term ? JSON.stringify([environmentId, projectId]) : null,
    history.data,
  );
  const graph = canRead ? withMemorySearchResults(memory.data, term ? held : null) : null;
  const searchPending = Boolean(term) && (sent !== term || (!history.data && !history.error));
  const refresh = () => {
    memory.refresh();
    if (term && sent) history.refresh();
  };
  const save = useAtomCommand(projectMemorySave, { reportFailure: false });
  const forget = useAtomCommand(projectMemoryForget, { reportFailure: false });
  const openSource = async (source: ProjectMemorySource) => {
    const ref = scopeThreadRef(environmentId, source.threadId);
    const shell =
      readThreadShell(ref) ??
      (source.parentThreadId
        ? { lineage: { sideChat: true, parentThreadId: source.parentThreadId } }
        : null);
    const route = resolveThreadOpenRoute(ref, shell);
    await navigate({ to: "/$environmentId/$threadId", params: route });
    if (source.messageId && source.excerpt) {
      openThreadFindOnQuery(scopedThreadKey(ref), {
        query: source.excerpt,
        start: { entryId: source.messageId, occurrence: 0 },
      });
    }
  };
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden">
      {graph ? (
        <ProjectMemoryView
          projectTitle={graph.nodes.find((node) => node.kind === "project")?.label ?? ""}
          graph={graph}
          onSearchChange={setSearch}
          searchPending={searchPending}
          searchFailure={
            term && history.error ? { message: history.error, retry: history.refresh } : undefined
          }
          onOpenSource={openSource}
          onClose={() => void close()}
          {...(canEdit
            ? {
                onSaveNote: async (text: string, noteId?: string) => {
                  const result = await save({
                    environmentId,
                    input: { projectId, text, ...(noteId === undefined ? {} : { noteId }) },
                  });
                  if (result._tag === "Failure")
                    throw new Error(formatEnvironmentQueryError(result.cause, messages));
                  refresh();
                  return result.value;
                },
                onForgetNote: async (noteId: string) => {
                  const result = await forget({ environmentId, input: { projectId, noteId } });
                  if (result._tag === "Failure")
                    throw new Error(formatEnvironmentQueryError(result.cause, messages));
                  refresh();
                },
              }
            : {})}
        />
      ) : (
        <div
          className="m-auto flex flex-col items-center gap-3 px-4 text-sm text-muted-foreground"
          role="status"
        >
          {memory.error ??
            (canRead ? (
              <T>Loading project memory…</T>
            ) : (
              <T>Project memory requires access to this environment.</T>
            ))}
          <div className="flex gap-2">
            {memory.error ? (
              <Button size="sm" variant="outline" onClick={memory.refresh}>
                <T>Try again</T>
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => void close()}>
              <T>Back</T>
            </Button>
          </div>
        </div>
      )}
    </SidebarInset>
  );
}
