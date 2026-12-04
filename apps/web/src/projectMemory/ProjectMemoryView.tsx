import type {
  ProjectMemoryGraph,
  ProjectMemoryNode,
  ProjectMemorySource,
} from "@poseidon/contracts";
import { msg, T, useGT, useMessages } from "gt-react";
import {
  ArrowUpRightIcon,
  CheckIcon,
  FileIcon,
  FocusIcon,
  FolderIcon,
  ListIcon,
  MessageCircleIcon,
  MinusIcon,
  NetworkIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  StickyNoteIcon,
  TagIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { isElectron } from "~/env";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Textarea } from "~/components/ui/textarea";
import { cn } from "~/lib/utils";
import {
  layoutMemoryGraph,
  matchesMemorySearch,
  memoryDisplayDetail,
  memoryGraphLabel,
  memoryLabels,
  memoryNodePaths,
} from "@poseidon/client-runtime/projectMemoryLayout";

const kinds = {
  project: { label: msg("Project"), icon: FolderIcon, color: "text-foreground" },
  chat: { label: msg("Chat"), icon: MessageCircleIcon, color: "text-muted-foreground" },
  note: { label: msg("Note"), icon: StickyNoteIcon, color: "text-foreground" },
  decision: { label: msg("Decision"), icon: CheckIcon, color: "text-sidebar-brand" },
  file: { label: msg("File"), icon: FileIcon, color: "text-muted-foreground" },
  topic: { label: msg("Topic"), icon: TagIcon, color: "text-muted-foreground" },
} as const;

function MemoryKey({ kind }: { kind: ProjectMemoryNode["kind"] }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="-10 -10 20 20"
      className={cn("size-2.5 shrink-0", kinds[kind].color)}
    >
      <path d={memoryNodePaths[kind]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

type ProjectMemoryViewProps = {
  projectTitle: string;
  graph: ProjectMemoryGraph;
  onOpenSource: (source: ProjectMemorySource) => void;
  onSearchChange?: (value: string) => void;
  searchPending?: boolean;
  searchFailure?: { message: string; retry: () => void } | undefined;
  onSaveNote?: (text: string, noteId?: string) => void | string | Promise<void | string>;
  onForgetNote?: (noteId: string) => void | Promise<void>;
  onClose?: () => void;
};

const initialCamera = { x: 0, y: 0, zoom: 1 };
type Camera = typeof initialCamera;
type Point = { x: number; y: number };

function zoomCamera(camera: Camera, factor: number, anchor: Point) {
  const zoom = Math.max(0.4, Math.min(4.5, Number((camera.zoom * factor).toFixed(3))));
  const ratio = 1 - camera.zoom / zoom;
  return {
    zoom,
    x: camera.x + (anchor.x - camera.x) * ratio,
    y: camera.y + (anchor.y - camera.y) * ratio,
  };
}

function MemoryCanvas({
  graph,
  matches,
  searching,
  selectedId,
  onSelect,
}: {
  graph: ProjectMemoryGraph;
  matches: readonly ProjectMemoryNode[];
  searching: boolean;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const gt = useGT(),
    m = useMessages();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; camera: Camera; scale: number } | null>(
    null,
  );
  const [camera, setCamera] = useState(initialCamera);
  const { vertices, edges, bounds } = layoutMemoryGraph(graph, matches, selectedId, searching);
  const labelIds = memoryLabels(vertices, camera.zoom, selectedId);
  const cx = bounds.x + bounds.width / 2,
    cy = bounds.y + bounds.height / 2;
  const selected = vertices.findIndex((p) => p.node.id === selectedId);
  const near = new Set([selected]);
  for (const { a, b } of edges) {
    if (a === selected) near.add(b);
    if (b === selected) near.add(a);
  }
  const hitIds = new Set(matches.map((n) => n.id));
  const width = bounds.width / camera.zoom,
    height = bounds.height / camera.zoom;
  const viewBox = [cx + camera.x - width / 2, cy + camera.y - height / 2, width, height].join(" ");
  // oxlint-disable-next-line poseidon/no-unreasoned-state-sync -- A non-passive wheel listener keeps zoom anchored to the pointer on this SVG.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const wheel = (event: WheelEvent) => {
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      event.preventDefault();
      const world = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 200 : 1);
      setCamera((current) =>
        zoomCamera(current, Math.exp(-Math.max(-150, Math.min(150, delta)) * 0.003), {
          x: world.x - cx,
          y: world.y - cy,
        }),
      );
    };
    svg.addEventListener("wheel", wheel, { passive: false });
    return () => svg.removeEventListener("wheel", wheel);
  }, [cx, cy]);
  return (
    <div className="relative h-full min-h-56 overflow-hidden bg-background">
      <svg
        ref={svgRef}
        viewBox={viewBox}
        role="group"
        aria-label={gt("Project knowledge graph")}
        className="absolute inset-0 size-full touch-none cursor-grab select-none active:cursor-grabbing"
        onPointerDown={(event) => {
          if (
            event.button !== 0 ||
            !event.isPrimary ||
            (event.target as Element).closest("[data-memory-node]")
          )
            return;
          const scale = event.currentTarget.getScreenCTM()?.a;
          if (!scale) return;
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, camera, scale };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start || start.id !== event.pointerId) return;
          setCamera({
            ...start.camera,
            x: start.camera.x - (event.clientX - start.x) / start.scale,
            y: start.camera.y - (event.clientY - start.y) / start.scale,
          });
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        {edges.map(({ a, b }) => (
          <line
            key={`${a}:${b}`}
            x1={vertices[a]!.x}
            y1={vertices[a]!.y}
            x2={vertices[b]!.x}
            y2={vertices[b]!.y}
            vectorEffect="non-scaling-stroke"
            className={
              selected === a || selected === b
                ? "stroke-sidebar-brand/65"
                : "stroke-muted-foreground/30"
            }
          />
        ))}
        {vertices.map(({ node, x, y, degree }, index) => {
          const active = node.id === selectedId,
            project = node.kind === "project";
          const radius = project ? 8.7 : Math.min(8, 3.9 + Math.sqrt(degree) * 1.15);
          const highlight = hitIds.has(node.id) && searching;
          return (
            <g
              key={node.id}
              data-memory-node={node.id}
              role="button"
              tabIndex={0}
              aria-pressed={active}
              aria-label={gt("{kind}: {name}", {
                kind: m(kinds[node.kind].label),
                name: node.label,
              })}
              transform={`translate(${x} ${y}) scale(${1 / camera.zoom})`}
              className={cn(
                "group cursor-pointer outline-none",
                kinds[node.kind].color,
                selected !== -1 && !near.has(index) && !highlight && "opacity-65",
              )}
              onClick={() => onSelect(node.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(node.id);
                }
              }}
            >
              <title>{node.label}</title>
              <circle r={18} fill="transparent" />
              {(project || active || highlight) && (
                <circle
                  r={radius + 5}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.15}
                  opacity={active || highlight ? 0.95 : 0.48}
                />
              )}
              <circle
                r={radius + 8}
                fill="none"
                stroke="currentColor"
                className="opacity-0 group-focus-visible:opacity-100"
              />
              <path
                d={memoryNodePaths[node.kind]}
                transform={`scale(${radius / 8})`}
                fill="currentColor"
                fillRule="evenodd"
              />
              <text
                x={0}
                y={radius + 18}
                textAnchor="middle"
                strokeWidth={4}
                strokeLinejoin="round"
                paintOrder="stroke"
                className={cn(
                  "pointer-events-none fill-foreground stroke-background text-2xs",
                  project && "text-sm font-semibold",
                  !labelIds.has(node.id) &&
                    "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                )}
              >
                {memoryGraphLabel(node)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-2xs font-medium text-muted-foreground">
          {(Object.keys(kinds) as ProjectMemoryNode["kind"][])
            .filter((kind) => kind !== "project" && vertices.some((v) => v.node.kind === kind))
            .map((kind) => (
              <span key={kind} className="inline-flex items-center gap-1">
                <MemoryKey kind={kind} />
                {m(kinds[kind].label)}
              </span>
            ))}
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center rounded-lg border border-border/80 bg-popover p-0.5">
          <Button
            variant="ghost"
            size="icon-xs"
            title={gt("Zoom out")}
            aria-label={gt("Zoom out")}
            disabled={camera.zoom <= 0.4}
            onClick={() => setCamera((c) => zoomCamera(c, 1 / 1.28, c))}
          >
            <MinusIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            title={gt("Fit graph")}
            aria-label={gt("Fit graph")}
            onClick={() => setCamera(initialCamera)}
          >
            <FocusIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            title={gt("Zoom in")}
            aria-label={gt("Zoom in")}
            disabled={camera.zoom >= 4.5}
            onClick={() => setCamera((c) => zoomCamera(c, 1.28, c))}
          >
            <PlusIcon />
          </Button>
        </div>
      </div>
      {vertices.length < graph.nodes.length && !searching && (
        <div className="pointer-events-none absolute top-3 left-3 text-xs text-muted-foreground">
          {gt("Showing {shown} of {total}", { shown: vertices.length, total: graph.nodes.length })}
        </div>
      )}
    </div>
  );
}

export function ProjectMemoryView({
  projectTitle,
  graph,
  onOpenSource,
  onSaveNote,
  onSearchChange,
  searchPending = false,
  searchFailure,
  onForgetNote,
  onClose,
}: ProjectMemoryViewProps) {
  const gt = useGT(),
    m = useMessages();
  const [mode, setMode] = useState<"graph" | "list">("graph");
  const [query, setQuery] = useState("");
  const changeQuery = (value: string) => {
    setQuery(value);
    onSearchChange?.(value);
  };
  const [selectedId, setSelectedId] = useState<string>();
  const [draft, setDraft] = useState<{ noteId?: string; text: string }>();
  const [forgetId, setForgetId] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const queryText = query.trim().toLocaleLowerCase();
  const matches = graph.nodes.filter((node) => matchesMemorySearch(node, queryText));
  const selected = graph.nodes.find((node) => node.id === selectedId);
  const detail = selected ? memoryDisplayDetail(selected) : "";
  const relatedIds = new Set(
    graph.edges.flatMap((edge) =>
      edge.source === selectedId ? [edge.target] : edge.target === selectedId ? [edge.source] : [],
    ),
  );
  const related = graph.nodes.filter((node) => relatedIds.has(node.id));
  const hasContent = graph.nodes.some((node) => node.kind !== "project");
  const selecting = (id: string) => {
    setSelectedId(id);
    setDraft(undefined);
    setError("");
    setForgetId(undefined);
  };
  const closeDetail = () => {
    setSelectedId(undefined);
    setDraft(undefined);
    setError("");
    setForgetId(undefined);
  };
  const addNote = () => {
    setSelectedId(undefined);
    setForgetId(undefined);
    setError("");
    setDraft({ text: "" });
  };
  async function saveNote() {
    if (!draft || !onSaveNote || !draft.text.trim() || pending) return;
    setPending(true);
    setError("");
    try {
      const savedId = await onSaveNote(draft.text.trim(), draft.noteId);
      if (savedId) {
        changeQuery("");
        setSelectedId("note:" + savedId);
      }
      setDraft(undefined);
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : gt("Couldn’t save this note. Try again."),
      );
    }
    setPending(false);
  }
  async function forgetNote() {
    if (!forgetId || !onForgetNote || pending) return;
    setPending(true);
    setError("");
    try {
      await onForgetNote(forgetId);
      closeDetail();
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : gt("Couldn’t forget this note. Try again."),
      );
    }
    setPending(false);
  }
  return (
    <section
      aria-label={gt("Project memory")}
      className="@container/memory flex h-full min-h-0 w-full flex-col bg-background text-foreground"
    >
      <WorkspacePageHeader electron={isElectron} className="border-b border-border/70">
        <NetworkIcon aria-hidden="true" className="size-5 shrink-0 text-sidebar-brand" />
        <div className="min-w-0 grow">
          <h2 className="truncate text-sm leading-5 font-semibold">
            <T>Project memory</T>
          </h2>
          <p className="truncate text-xs text-muted-foreground">{projectTitle}</p>
        </div>
        {onSaveNote && (
          <Button variant="outline" size="sm" disabled={pending} onClick={addNote}>
            <PlusIcon />
            <T>Add note</T>
          </Button>
        )}
        {onClose && (
          <Button
            variant="ghost-muted"
            size="icon-sm"
            aria-label={gt("Close project memory")}
            title={gt("Close project memory")}
            onClick={onClose}
          >
            <XIcon />
          </Button>
        )}
      </WorkspacePageHeader>
      {searchFailure && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-center gap-2 px-3 py-1 text-xs text-muted-foreground"
        >
          {searchFailure.message}
          <Button variant="ghost" size="sm" onClick={searchFailure.retry}>
            <T>Try again</T>
          </Button>
        </div>
      )}
      <div className="flex shrink-0 items-center gap-3 border-b border-border/60 px-3 py-2 @xl/memory:px-5">
        <div className="min-w-0 max-w-72 grow">
          <InputGroup>
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label={gt("Search project memory")}
              placeholder={gt("Search memory")}
              value={query}
              maxLength={200}
              onChange={(event) => {
                changeQuery(event.target.value);
                setSelectedId(undefined);
                setForgetId(undefined);
              }}
            />
          </InputGroup>
        </div>
        <div
          className="ml-auto flex items-center gap-0.5"
          role="group"
          aria-label={gt("Memory view")}
        >
          <Button
            size="sm"
            variant={mode === "graph" ? "secondary" : "ghost-muted"}
            aria-pressed={mode === "graph"}
            onClick={() => setMode("graph")}
          >
            <NetworkIcon />
            <T>Graph</T>
          </Button>
          <Button
            size="sm"
            variant={mode === "list" ? "secondary" : "ghost-muted"}
            aria-pressed={mode === "list"}
            onClick={() => setMode("list")}
          >
            <ListIcon />
            <T>List</T>
          </Button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col @3xl/memory:flex-row">
        <main className="relative min-h-36 min-w-0 flex-1 overflow-auto scrollbar-gutter-both">
          {!hasContent && !queryText ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-5 py-6 text-center">
              <NetworkIcon className="size-8 text-sidebar-brand" aria-hidden="true" />
              <p className="text-sm font-semibold">
                <T>Your project memory starts here</T>
              </p>
              <p className="max-w-64 text-xs text-muted-foreground">
                <T>Chats, notes and the files they mention will appear here.</T>
              </p>
            </div>
          ) : !matches.length ? (
            <div className="grid h-full place-content-center justify-items-center gap-2 px-4 text-sm">
              <p>{searchPending ? <T>Searching…</T> : <T>No matching memories</T>}</p>
              <Button variant="ghost" size="sm" onClick={() => changeQuery("")}>
                <T>Clear search</T>
              </Button>
            </div>
          ) : mode === "graph" ? (
            <MemoryCanvas
              graph={graph}
              matches={matches}
              searching={Boolean(queryText)}
              selectedId={selectedId}
              onSelect={selecting}
            />
          ) : (
            <ul className="mx-auto w-full max-w-4xl divide-y divide-border/55 px-3 @xl/memory:px-5">
              {matches.map((node) => {
                const style = kinds[node.kind],
                  Icon = style.icon;
                return (
                  <li key={node.id}>
                    <button
                      type="button"
                      aria-pressed={selectedId === node.id}
                      onClick={() => selecting(node.id)}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-3 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:bg-accent"
                    >
                      <Icon aria-hidden="true" className={cn("size-4 shrink-0", style.color)} />
                      <span className="min-w-0 grow truncate text-sm">{node.label}</span>
                      <span className="text-xs text-muted-foreground">{m(style.label)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </main>
        {(selected || draft) && (
          <aside
            aria-label={gt("Memory details")}
            className="max-h-[46%] shrink-0 overflow-y-auto border-t border-border/70 bg-card px-4 py-3 @3xl/memory:h-full @3xl/memory:max-h-none @3xl/memory:w-64 @3xl/memory:border-t-0 @3xl/memory:border-l"
          >
            <div className="mb-3 flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span className="flex items-center gap-1.5">
                {draft
                  ? draft.noteId
                    ? gt("Edit note")
                    : gt("New note")
                  : selected && (
                      <>
                        <MemoryKey kind={selected.kind} />
                        {m(kinds[selected.kind].label)}
                      </>
                    )}
              </span>
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt("Close details")}
                disabled={pending}
                onClick={closeDetail}
              >
                <XIcon />
              </Button>
            </div>
            {draft ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveNote();
                }}
                className="space-y-3"
              >
                <Textarea
                  autoFocus
                  maxLength={2000}
                  rows={5}
                  aria-label={gt("Note text")}
                  placeholder={gt("What should this project remember?")}
                  value={draft.text}
                  onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm" disabled={!draft.text.trim() || pending}>
                    <T>Save note</T>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => {
                      setDraft(undefined);
                      setError("");
                    }}
                  >
                    <T>Cancel</T>
                  </Button>
                </div>
              </form>
            ) : (
              selected && (
                <>
                  <h3 className="text-base leading-snug font-semibold wrap-anywhere">
                    {selected.label}
                  </h3>
                  {detail && (
                    <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                      {detail}
                    </p>
                  )}
                  {selected.kind === "note" && (onSaveNote || onForgetNote) && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {onSaveNote && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setError("");
                            setForgetId(undefined);
                            setDraft({
                              noteId: selected.id.slice(5),
                              text: selected.detail || selected.label,
                            });
                          }}
                        >
                          <PencilIcon />
                          <T>Edit</T>
                        </Button>
                      )}
                      {onForgetNote && (
                        <Button
                          variant="ghost-muted"
                          size="sm"
                          disabled={pending}
                          onClick={() => setForgetId(selected.id.slice(5))}
                        >
                          <Trash2Icon />
                          <T>Forget</T>
                        </Button>
                      )}
                    </div>
                  )}
                  {forgetId && (
                    <div className="mt-3 space-y-2 rounded-md border border-border p-2 text-sm">
                      <p>
                        <T>Forget this note?</T>
                      </p>
                      <div className="flex gap-2">
                        <Button
                          variant="destructive-outline"
                          size="sm"
                          disabled={pending}
                          onClick={() => void forgetNote()}
                        >
                          <T>Forget note</T>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={pending}
                          onClick={() => setForgetId(undefined)}
                        >
                          <T>Cancel</T>
                        </Button>
                      </div>
                    </div>
                  )}
                  {selected.sources.length > 0 && (
                    <div className="mt-5 space-y-1">
                      <h4 className="pb-1 text-xs font-semibold">
                        <T>Sources</T>
                      </h4>
                      {selected.sources.map((source) => (
                        <button
                          key={source.threadId + "/" + (source.messageId ?? "")}
                          type="button"
                          onClick={() => onOpenSource(source)}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-ring"
                        >
                          <MessageCircleIcon className="size-3.5 shrink-0" />
                          <span className="min-w-0 grow truncate">{source.label}</span>
                          <ArrowUpRightIcon className="size-3.5 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                  {related.length > 0 && (
                    <div className="mt-5 space-y-1">
                      <h4 className="pb-1 text-xs font-semibold">
                        <T>Connected to</T>
                      </h4>
                      {related.map((node) => (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => selecting(node.id)}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 text-left text-xs hover:bg-accent focus-visible:outline-ring"
                        >
                          <MemoryKey kind={node.kind} />
                          <span className="min-w-0 truncate">{node.label}</span>
                          {graph.edges.some(
                            (edge) =>
                              edge.source === selected.id &&
                              edge.target === node.id &&
                              edge.relation === "replaced_by",
                          ) && (
                            <span className="ml-auto text-muted-foreground">
                              <T>Current</T>
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )
            )}
            {error && (
              <p role="alert" className="mt-2 text-xs text-destructive-foreground">
                {error}
              </p>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
