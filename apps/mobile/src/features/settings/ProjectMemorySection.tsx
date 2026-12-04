import { scopedThreadKey } from "@poseidon/client-runtime/environment";
import {
  layoutMemoryGraph,
  matchesMemorySearch,
  memoryDisplayDetail,
  memoryGraphLabel,
  memoryLabels,
  memoryNodePaths,
  withMemorySearchResults,
} from "@poseidon/client-runtime/projectMemoryLayout";
import type { EnvironmentProject } from "@poseidon/client-runtime/state/shell";
import {
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  MessageId,
  type ProjectMemoryGraph,
  type ProjectMemoryNode,
  type ProjectMemorySource,
} from "@poseidon/contracts";
import { msg, T, useGT, useMessages } from "gt-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, G, Line, Path, Text as GraphLabel } from "react-native-svg";
import { useResolveClassNames } from "uniwind";

import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { useServerConfigs } from "../../state/entities";
import {
  projectMemoryRead,
  projectMemorySave,
  projectMemoryForget,
} from "../../state/projectMemory";
import { formatEnvironmentQueryError, useEnvironmentQuery } from "../../state/query";
import { useDebouncedValue } from "../../state/queries";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { requestThreadMessageJump } from "../threads/threadMessageJump";
import { useOpenLinkedThread } from "../threads/useOpenLinkedThread";
import { SettingsSection } from "./components/SettingsSection";

const kinds = {
  project: msg("Project"),
  chat: msg("Chat"),
  note: msg("Note"),
  file: msg("File"),
  decision: msg("Decision"),
  topic: msg("Topic"),
} as const;

function MemoryMap({
  graph,
  selected,
  search,
  onSelect,
}: {
  graph: ProjectMemoryGraph;
  selected: string | undefined;
  search: string;
  onSelect: (id: string) => void;
}) {
  const { vertices, edges, bounds } = useMemo(
    () =>
      layoutMemoryGraph(
        graph,
        search ? graph.nodes.filter((node) => matchesMemorySearch(node, search)) : graph.nodes,
        selected,
        Boolean(search),
      ),
    [graph, search, selected],
  );
  const visible = memoryLabels(vertices, 1, selected);
  const primary = String(useResolveClassNames("text-primary").color);
  const secondary = String(useResolveClassNames("text-foreground-muted").color);
  const text = String(useResolveClassNames("text-foreground").color);
  const colors = {
    project: text,
    chat: secondary,
    topic: secondary,
    file: secondary,
    note: text,
    decision: primary,
  };
  return (
    <Svg
      width="100%"
      height={215}
      viewBox={[bounds.x, bounds.y, bounds.width, bounds.height].join(" ")}
      accessible={false}
    >
      {edges.map(({ a, b }) => (
        <Line
          key={a + ":" + b}
          x1={vertices[a]!.x}
          y1={vertices[a]!.y}
          x2={vertices[b]!.x}
          y2={vertices[b]!.y}
          stroke={secondary}
          strokeOpacity={0.35}
          strokeWidth={1.25}
        />
      ))}
      {vertices.map(({ node, x, y, degree }) => {
        const radius = node.kind === "project" ? 8 : Math.min(7, 3.5 + Math.sqrt(degree));
        return (
          <G key={node.id} x={x} y={y} onPress={() => onSelect(node.id)}>
            <Circle r={17} fill="transparent" />
            {(node.kind === "project" || node.id === selected) && (
              <Circle r={radius + 4} stroke={colors[node.kind]} fill="none" />
            )}
            <Path
              d={memoryNodePaths[node.kind]}
              scale={radius / 8}
              fill={colors[node.kind]}
              fillRule="evenodd"
            />
            {visible.has(node.id) && (
              <GraphLabel y={radius + 17} fill={text} fontSize={13} textAnchor="middle">
                {memoryGraphLabel(node)}
              </GraphLabel>
            )}
          </G>
        );
      })}
    </Svg>
  );
}

export function ProjectMemorySection({
  member,
  title,
}: {
  member: Pick<EnvironmentProject, "environmentId" | "id">;
  title: string;
}) {
  const gt = useGT();
  const enabled = useServerConfigs().get(member.environmentId)?.projectMemory === true;
  const canRead = useEnvironmentScope(member.environmentId, AuthOrchestrationReadScope);
  const [expanded, setExpanded] = useState(false);
  if (!enabled || !canRead) return null;
  return (
    <SettingsSection title={title}>
      <ListActionRow
        icon="point.3.connected.trianglepath.dotted"
        label={expanded ? gt("Close project memory") : gt("Open project memory")}
        onPress={() => setExpanded(!expanded)}
      />
      {expanded && <MemoryContents member={member} />}
    </SettingsSection>
  );
}

function MemoryContents({ member }: { member: Pick<EnvironmentProject, "environmentId" | "id"> }) {
  const gt = useGT(),
    m = useMessages();
  const environmentId = member.environmentId,
    projectId = member.id;
  const canEdit = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const query = useEnvironmentQuery(projectMemoryRead({ environmentId, input: { projectId } }));
  const save = useAtomCommand(projectMemorySave, { reportFailure: false }),
    forget = useAtomCommand(projectMemoryForget, { reportFailure: false });
  const openThread = useOpenLinkedThread();
  const [selected, setSelected] = useState<string>();
  const [search, setSearch] = useState("");
  const term = search.trim();
  const sent = useDebouncedValue(term, 200);
  const history = useEnvironmentQuery(
    term && sent ? projectMemoryRead({ environmentId, input: { projectId, search: sent } }) : null,
  );
  const [previousHistory, setPreviousHistory] = useState<ProjectMemoryGraph | null>(null);
  if (!term && previousHistory) setPreviousHistory(null);
  else if (term && history.data && previousHistory !== history.data)
    setPreviousHistory(history.data);
  const searching = Boolean(term) && (term !== sent || (!history.data && !history.error));
  const refresh = () => {
    query.refresh();
    if (term && sent) history.refresh();
  };
  const [limit, setLimit] = useState(18);
  const [draft, setDraft] = useState<{ id?: string; text: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const historyGraph = term ? (history.data ?? previousHistory) : null;
  const graph = useMemo(
    () => withMemorySearchResults(query.data, historyGraph),
    [query.data, historyGraph],
  );
  const current = graph?.nodes.find((node) => node.id === selected);
  const detail = current ? memoryDisplayDetail(current) : "";
  const connected = new Set(
    graph?.edges.flatMap((edge) =>
      edge.source === selected ? [edge.target] : edge.target === selected ? [edge.source] : [],
    ),
  );
  const filter = search.trim().toLocaleLowerCase();
  const items =
    graph?.nodes.filter((node) =>
      current
        ? connected.has(node.id)
        : node.kind !== "project" && matchesMemorySearch(node, filter),
    ) ?? [];
  const select = (id: string) => {
    setSelected(id);
    setLimit(18);
  };
  const origin = (source: ProjectMemorySource) => {
    const target = { threadId: source.threadId, environmentId };
    if (source.messageId)
      requestThreadMessageJump(scopedThreadKey(target), MessageId.make(source.messageId));
    openThread(target);
  };
  async function saveDraft() {
    if (!draft || !draft.text.trim() || pending || !canEdit) return;
    setPending(true);
    setError("");
    const result = await save({
      environmentId,
      input: { projectId, text: draft.text.trim(), ...(draft.id ? { noteId: draft.id } : {}) },
    });
    setPending(false);
    if (result._tag === "Failure") {
      setError(formatEnvironmentQueryError(result.cause, m));
      return;
    }
    setDraft(undefined);
    setSelected("note:" + result.value);
    setSearch("");
    refresh();
  }
  async function remove(noteId: string) {
    if (!canEdit || pending) return;
    setPending(true);
    setError("");
    const result = await forget({ environmentId, input: { projectId, noteId } });
    setPending(false);
    if (result._tag === "Failure") {
      setError(formatEnvironmentQueryError(result.cause, m));
      return;
    }
    setSelected(undefined);
    refresh();
  }
  return (
    <View className="gap-2 pb-3">
      {!graph ? (
        <View className="gap-2 px-4">
          <Text textRole="footnote">{query.error ?? gt("Loading project memory…")}</Text>
          {query.error && <Button label={gt("Try again")} onPress={query.refresh} />}
        </View>
      ) : (
        <>
          {term && history.error && (
            <View className="gap-2 px-4">
              <Text textRole="footnote">{history.error}</Text>
              <Button label={gt("Try again")} onPress={history.refresh} />
            </View>
          )}
          {graph.nodes.some((n) => n.kind !== "project") ? (
            <MemoryMap graph={graph} selected={selected} search={filter} onSelect={select} />
          ) : (
            !term && (
              <Text className="px-4 text-foreground-muted" textRole="footnote">
                <T>Chats, notes and the files they mention will appear here.</T>
              </Text>
            )
          )}
          {current && !draft && (
            <View className="gap-2 px-4">
              <Text textRole="footnote" className="text-foreground-muted">
                {m(kinds[current.kind])}
              </Text>
              <Text className="font-poseidon-medium" selectable>
                {current.label}
              </Text>
              {Boolean(detail) && (
                <Text textRole="footnote" selectable>
                  {detail}
                </Text>
              )}
              <Button
                label={gt("All memories")}
                size="compact"
                tone="text"
                onPress={() => setSelected(undefined)}
              />
            </View>
          )}
          {current &&
            !draft &&
            current.sources.map((source) => (
              <ListActionRow
                key={source.threadId + "/" + (source.messageId ?? "")}
                icon="bubble.left"
                label={source.label}
                description={gt("Open source chat")}
                onPress={() => origin(source)}
              />
            ))}
          {canEdit &&
            (draft ? (
              <View className="gap-2 px-4">
                <AppTextInput
                  accessibilityLabel={gt("Note text")}
                  value={draft.text}
                  onChangeText={(text) => setDraft({ ...draft, text })}
                  multiline
                  maxLength={2000}
                  placeholder={gt("What should this project remember?")}
                  className="min-h-20 rounded-lg border border-border p-2 text-foreground"
                />
                <View className="flex-row gap-2">
                  <Button
                    label={gt("Save note")}
                    loading={pending}
                    disabled={!draft.text.trim()}
                    onPress={() => void saveDraft()}
                  />
                  <Button
                    label={gt("Cancel")}
                    tone="text"
                    disabled={pending}
                    onPress={() => {
                      setDraft(undefined);
                      setError("");
                    }}
                  />
                </View>
              </View>
            ) : (
              <View className="flex-row flex-wrap gap-2 px-4">
                <Button
                  label={gt("Add note")}
                  size="compact"
                  disabled={pending}
                  onPress={() => {
                    setError("");
                    setDraft({ text: "" });
                  }}
                />
                {current?.kind === "note" && (
                  <>
                    <Button
                      label={gt("Edit note")}
                      size="compact"
                      tone="text"
                      disabled={pending}
                      onPress={() => {
                        setError("");
                        setDraft({ id: current.id.slice(5), text: current.detail });
                      }}
                    />
                    <Button
                      label={gt("Forget")}
                      size="compact"
                      tone="text"
                      disabled={pending}
                      onPress={() =>
                        Dialog.confirm({
                          title: gt("Forget this note?"),
                          confirmText: gt("Forget note"),
                          destructive: true,
                          onConfirm: () => void remove(current.id.slice(5)),
                        })
                      }
                    />
                  </>
                )}
              </View>
            ))}
          {Boolean(error) && (
            <Text className="px-4 text-danger-foreground" accessibilityRole="alert">
              {error}
            </Text>
          )}
          {!draft && (graph.nodes.length > 1 || Boolean(term)) && (
            <>
              <View className="gap-2 px-4">
                {current && (
                  <Text textRole="footnote" className="font-poseidon-medium">
                    <T>Connected to</T>
                  </Text>
                )}
                {!current && (
                  <AppTextInput
                    accessibilityLabel={gt("Search project memory")}
                    maxLength={200}
                    placeholder={gt("Search memory")}
                    value={search}
                    onChangeText={(text) => {
                      setSearch(text);
                      setLimit(18);
                    }}
                    className="rounded-lg border border-border px-3 py-2 text-foreground"
                  />
                )}
              </View>
              {items.slice(0, limit).map((node: ProjectMemoryNode) => (
                <ListActionRow
                  key={node.id}
                  label={node.label}
                  detail={
                    graph.edges.some(
                      (edge) =>
                        edge.source === current?.id &&
                        edge.target === node.id &&
                        edge.relation === "replaced_by",
                    )
                      ? gt("Current")
                      : m(kinds[node.kind])
                  }
                  onPress={() => select(node.id)}
                />
              ))}
              {items.length === 0 && (
                <Text className="px-4 text-foreground-muted" textRole="footnote">
                  {searching ? <T>Searching…</T> : <T>No matching memories</T>}
                </Text>
              )}
              {items.length > limit && (
                <Button label={gt("Show more")} tone="text" onPress={() => setLimit(limit + 18)} />
              )}
            </>
          )}
        </>
      )}
    </View>
  );
}
