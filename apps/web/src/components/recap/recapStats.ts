import { scopedProjectKey, scopeProjectRef } from "@poseidon/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@poseidon/client-runtime/state/models";
import { isListedThreadLineage, type ScopedProjectRef } from "@poseidon/contracts";

export interface RecapProject {
  readonly ref: ScopedProjectRef;
  readonly title: string;
  readonly chats: number;
}

export interface RecapStats {
  readonly chats: number;
  /** When the oldest chat was created. */
  readonly since: string | null;
  /** Projects that hold at least one chat, largest first. */
  readonly projects: ReadonlyArray<RecapProject>;
  /** Chats started without a project. */
  readonly looseChats: number;
  readonly busiestDay: { readonly day: string; readonly chats: number } | null;
}

type RecapThread = Pick<
  EnvironmentThreadShell,
  "environmentId" | "projectId" | "createdAt" | "lineage" | "delegatedFrom" | "workflowRun"
>;
type RecapProjectInput = Pick<EnvironmentProject, "environmentId" | "id" | "title" | "isScratch">;

// The local calendar day, so a late-night session counts for the day the user lived it.
const localDay = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** What the first-run recap shows, from the chats and projects the client already holds. */
export function recapStats(
  projects: ReadonlyArray<RecapProjectInput>,
  threads: ReadonlyArray<RecapThread>,
): RecapStats {
  const byKey = new Map(
    projects.map((project) => [
      scopedProjectKey(scopeProjectRef(project.environmentId, project.id)),
      { project, chats: 0 },
    ]),
  );
  const days = new Map<string, number>();
  let chats = 0;
  let looseChats = 0;
  let since: string | null = null;
  for (const thread of threads) {
    // Helper threads are the agent's work, not chats the user had.
    if (
      !isListedThreadLineage(thread.lineage) ||
      thread.delegatedFrom != null ||
      thread.workflowRun != null
    ) {
      continue;
    }
    const entry = byKey.get(
      scopedProjectKey(scopeProjectRef(thread.environmentId, thread.projectId)),
    );
    if (entry === undefined) continue;
    chats += 1;
    if (entry.project.isScratch) looseChats += 1;
    else entry.chats += 1;
    if (since === null || thread.createdAt < since) since = thread.createdAt;
    const day = localDay(thread.createdAt);
    if (day !== null) days.set(day, (days.get(day) ?? 0) + 1);
  }
  let busiestDay: RecapStats["busiestDay"] = null;
  for (const [day, count] of days) {
    if (busiestDay === null || count > busiestDay.chats) busiestDay = { day, chats: count };
  }
  return {
    chats,
    since,
    looseChats,
    busiestDay,
    projects: [...byKey.values()]
      .filter((entry) => entry.chats > 0 && !entry.project.isScratch)
      .map((entry) => ({
        ref: scopeProjectRef(entry.project.environmentId, entry.project.id),
        title: entry.project.title,
        chats: entry.chats,
      }))
      .toSorted((left, right) => right.chats - left.chats || left.title.localeCompare(right.title)),
  };
}

export interface RecapMapNode extends RecapProject {
  /** Position in a 0..100 square around a centre at 50,50. */
  readonly x: number;
  readonly y: number;
}

/** Lays projects around the centre: the busiest on an inner ring, the rest outside it. */
export function recapMapNodes(projects: ReadonlyArray<RecapProject>, limit = 24) {
  const shown = projects.slice(0, limit);
  const inner = shown.length > 8 ? shown.slice(0, Math.min(8, Math.ceil(shown.length / 3))) : shown;
  const outer = shown.slice(inner.length);
  const ring = (list: ReadonlyArray<RecapProject>, rx: number, ry: number, offset: number) =>
    list.map((project, index): RecapMapNode => {
      const angle = offset + (index / list.length) * Math.PI * 2;
      return { ...project, x: 50 + Math.cos(angle) * rx, y: 50 + Math.sin(angle) * ry };
    });
  return {
    nodes: [
      ...ring(inner, outer.length > 0 ? 21 : 32, outer.length > 0 ? 22 : 32, -Math.PI / 2),
      ...ring(outer, 41, 39, -Math.PI / 2 + 0.31),
    ],
    hidden: projects.length - shown.length,
  };
}
