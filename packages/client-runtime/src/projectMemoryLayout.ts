import type { ProjectMemoryGraph, ProjectMemoryNode } from "@poseidon/contracts";

type Vertex = { node: ProjectMemoryNode; x: number; y: number; degree: number };
type CameraBounds = { x: number; y: number; width: number; height: number };

const MEMORY_CANVAS_LIMIT = 88;

/** Node silhouettes share an 8-unit radius across the graph and its legend. */
export const memoryNodePaths = {
  project: "M-9 -5Q-9 -7 -7 -7H-3L-.5 -4H7Q9 -4 9 -2V5Q9 7 7 7H-7Q-9 7 -9 5ZM-6 -1.5H6V0H-6Z",
  chat: "M-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0ZM-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0Z",
  note: "M-6.5 -7H3L7 -3V7H-6.5Z",
  decision: "M0 -9L8 0L0 9L-8 0Z",
  file: "M-8 -4H8V4H-8Z",
  topic: "M-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0Z",
} as const satisfies Record<ProjectMemoryNode["kind"], string>;

/** A matched historical node keeps its source even when a recent result shares its name. */
export function withMemorySearchResults(
  recent: ProjectMemoryGraph | null,
  history: ProjectMemoryGraph | null,
): ProjectMemoryGraph | null {
  if (!recent || !history) return history ?? recent;
  const found = new Set(history.nodes.map((node) => node.id));
  const connections = new Set(
    history.edges.map((edge) => JSON.stringify([edge.source, edge.target])),
  );
  return {
    nodes: [...history.nodes, ...recent.nodes.filter((node) => !found.has(node.id))],
    edges: [
      ...history.edges,
      ...recent.edges.filter(
        (edge) => !connections.has(JSON.stringify([edge.source, edge.target])),
      ),
    ],
  };
}

export function matchesMemorySearch(node: ProjectMemoryNode, lowerQuery: string): boolean {
  const includes = (value: string) => value.toLocaleLowerCase().includes(lowerQuery);
  return (
    !lowerQuery ||
    includes(node.label) ||
    includes(node.detail) ||
    node.sources.some(
      (source) =>
        includes(source.label) || (source.excerpt !== undefined && includes(source.excerpt)),
    )
  );
}

export function memoryDisplayDetail(node: ProjectMemoryNode): string {
  if (node.detail === node.label) return "";
  if (node.kind !== "note") return node.detail;
  const end = node.detail.indexOf("\n");
  const first = (end === -1 ? node.detail : node.detail.slice(0, end))
    .replace(/^#{1,6}\s+/, "")
    .trim();
  return first === node.label
    ? end === -1
      ? ""
      : node.detail.slice(end + 1).trimStart()
    : node.detail;
}

export function memoryGraphLabel(node: ProjectMemoryNode): string {
  const text = node.kind === "file" ? node.label.split(/[/\\]/).at(-1) || node.label : node.label;
  const characters = Array.from(text);
  return characters.length > 25 ? characters.slice(0, 24).join("") + "…" : text;
}

function labelHalfWidth(node: ProjectMemoryNode): number {
  const em = node.kind === "project" ? 14 : 13;
  let width = 0;
  for (const char of memoryGraphLabel(node)) {
    if (/[^ -~]|[MWmw@%]/u.test(char)) width += 1.1;
    else if (/[ilj !.,:;'|]/u.test(char)) width += 0.42;
    else width += 0.8;
  }
  return (width * em) / 2 + 6;
}

function seed(id: string) {
  let value = 2166136261;
  for (const char of id) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}

/** Lay out a bounded neighborhood once. The graph stays still while the user reads or pans. */
export function layoutMemoryGraph(
  graph: ProjectMemoryGraph,
  matches: readonly ProjectMemoryNode[],
  selectedId: string | undefined,
  searching: boolean,
) {
  const degree = new Map<string, number>();
  const neighbors = new Map<string, Set<string>>();
  for (const { source, target } of graph.edges) {
    for (const [a, b] of [
      [source, target],
      [target, source],
    ] as const) {
      const next = neighbors.get(a) ?? new Set<string>();
      next.add(b);
      neighbors.set(a, next);
      degree.set(a, next.size);
    }
  }
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const chosen = new Set<string>();
  const add = (id: string) => {
    if (byId.has(id) && chosen.size < MEMORY_CANVAS_LIMIT) chosen.add(id);
  };
  const project = graph.nodes.find((node) => node.kind === "project");
  if (!searching && project) add(project.id);
  if (selectedId) add(selectedId);
  if (searching) for (const node of matches) add(node.id);
  if (selectedId) for (const id of neighbors.get(selectedId) ?? []) add(id);
  if (searching) {
    for (const node of matches) for (const id of neighbors.get(node.id) ?? []) add(id);
  } else {
    for (const node of [...graph.nodes].sort(
      (a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0),
    ))
      add(node.id);
  }
  const nodes = graph.nodes.filter((node) => chosen.has(node.id));
  const branches = nodes.filter((node) => project && neighbors.get(project.id)?.has(node.id));
  const centers = new Map(
    branches.map((node, index) => {
      const angle = -Math.PI * 0.82 + (index * 2 * Math.PI) / branches.length;
      return [node.id, { x: 148 * Math.cos(angle), y: 126 * Math.sin(angle) }];
    }),
  );
  const vertices: Vertex[] = nodes.map((node, index) => {
    const hash = seed(node.id);
    const angle = index * 2.39996 + (hash % 400) / 1000;
    const radius = 65 + Math.sqrt(index + 1) * 27;
    let x = Math.cos(angle) * radius,
      y = Math.sin(angle) * radius;
    const branch = centers.get(node.id);
    if (node.kind === "project") {
      x = 0;
      y = 0;
    } else if (branch) {
      x = branch.x;
      y = branch.y;
    } else {
      const parents = [...(neighbors.get(node.id) ?? [])].flatMap((id) => {
        const center = centers.get(id);
        return center ? [center] : [];
      });
      if (parents.length) {
        x =
          (parents.reduce((sum, p) => sum + p.x, 0) / parents.length) * 1.55 + 56 * Math.cos(angle);
        y =
          (parents.reduce((sum, p) => sum + p.y, 0) / parents.length) * 1.55 + 56 * Math.sin(angle);
      }
    }
    return { node, x, y, degree: degree.get(node.id) ?? 0 };
  });
  const indices = new Map(vertices.map((p, i) => [p.node.id, i]));
  const edges = graph.edges.flatMap(({ source, target }) => {
    const a = indices.get(source);
    const b = indices.get(target);
    return a === undefined || b === undefined || a === b ? [] : [{ a, b }];
  });
  for (let pass = 0; pass < 58; pass++) {
    const dx = new Float64Array(vertices.length);
    const dy = new Float64Array(vertices.length);
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i]!;
      for (let j = i + 1; j < vertices.length; j++) {
        const b = vertices[j]!;
        const x = a.x - b.x,
          y = a.y - b.y;
        const d2 = Math.max(1, x * x + y * y);
        const repel = 3900 / (d2 * Math.sqrt(d2));
        dx[i]! += x * repel;
        dy[i]! += y * repel;
        dx[j]! -= x * repel;
        dy[j]! -= y * repel;
      }
    }
    for (const { a, b } of edges) {
      const start = vertices[a]!,
        end = vertices[b]!;
      const x = end.x - start.x,
        y = end.y - start.y;
      const distance = Math.max(1, Math.hypot(x, y));
      const rest = start.node.kind === "project" || end.node.kind === "project" ? 145 : 105;
      const force = ((distance - rest) * 0.062) / distance;
      dx[a]! += x * force;
      dy[a]! += y * force;
      dx[b]! -= x * force;
      dy[b]! -= y * force;
    }
    for (const [i, p] of vertices.entries()) {
      if (p.node.kind === "project") continue;
      p.x += Math.max(-13, Math.min(13, dx[i]! - p.x * 0.002));
      p.y += Math.max(-13, Math.min(13, dy[i]! - p.y * 0.004));
    }
  }
  for (const point of vertices) point.x *= 1.28;
  const labels = vertices.map((vertex) => ({ x: vertex.x, half: labelHalfWidth(vertex.node) }));
  const left = Math.min(0, ...labels.map((label) => label.x - label.half)) - 14;
  const top = Math.min(0, ...vertices.map((v) => v.y)) - 44;
  const right = Math.max(0, ...labels.map((label) => label.x + label.half)) + 14;
  const bottom = Math.max(0, ...vertices.map((v) => v.y)) + 48;
  const width = Math.max(432, right - left),
    height = Math.max(280, bottom - top);
  const bounds: CameraBounds = {
    x: (left + right - width) / 2,
    y: (top + bottom - height) / 2,
    width,
    height,
  };
  return { vertices, edges, bounds };
}

/** Keep every node selectable, but give labels enough clear space at the current zoom. */
export function memoryLabels(
  vertices: readonly Vertex[],
  zoom: number,
  selectedId: string | undefined,
) {
  const placed: { x: number; y: number; half: number }[] = [];
  const visible = new Set<string>();
  const ordered = [...vertices].sort(
    (a, b) =>
      Number(b.node.id === selectedId) - Number(a.node.id === selectedId) ||
      Number(b.node.kind === "project") - Number(a.node.kind === "project") ||
      b.degree - a.degree,
  );
  for (const p of ordered) {
    const box = {
      x: p.x,
      y: p.y + 20 / zoom,
      half: labelHalfWidth(p.node) / zoom,
    };
    if (
      placed.some(
        (other) =>
          Math.abs(other.x - box.x) < other.half + box.half &&
          Math.abs(other.y - box.y) < 16 / zoom,
      )
    )
      continue;
    placed.push(box);
    visible.add(p.node.id);
  }
  return visible;
}
