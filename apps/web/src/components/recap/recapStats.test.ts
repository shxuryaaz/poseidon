import { EnvironmentId, ProjectId } from "@poseidon/contracts";
import { describe, expect, it } from "vite-plus/test";

import { recapMapNodes, recapStats } from "./recapStats";

const environmentId = EnvironmentId.make("env-1");
const project = (id: string, title: string, isScratch?: true) => ({
  environmentId,
  id: ProjectId.make(id),
  title,
  ...(isScratch ? { isScratch } : {}),
});
const thread = (projectId: string, createdAt: string, extra: object = {}) => ({
  environmentId,
  projectId: ProjectId.make(projectId),
  createdAt,
  lineage: { rootThreadId: "t", parentThreadId: null, relationshipToParent: null },
  delegatedFrom: null,
  workflowRun: null,
  ...extra,
});

describe("recapStats", () => {
  it("counts the user's chats per project and keeps helper threads out", () => {
    const stats = recapStats(
      [
        project("a", "Alpha"),
        project("b", "Beta"),
        project("s", "Scratch", true),
        project("e", "Empty"),
      ],
      [
        thread("a", "2026-11-02T10:00:00"),
        thread("b", "2026-11-03T10:00:00"),
        thread("b", "2026-11-03T12:00:00"),
        thread("b", "2026-10-30T09:00:00"),
        thread("s", "2026-11-03T13:00:00"),
        thread("b", "2026-11-03T14:00:00", {
          lineage: { rootThreadId: "t", parentThreadId: "p", relationshipToParent: "subagent" },
        }),
        thread("gone", "2026-11-03T15:00:00"),
      ] as never,
    );
    expect(stats.chats).toBe(5);
    expect(stats.looseChats).toBe(1);
    expect(stats.since).toBe("2026-10-30T09:00:00");
    expect(stats.busiestDay).toEqual({ day: "2026-11-03", chats: 3 });
    expect(stats.projects.map((entry) => [entry.title, entry.chats])).toEqual([
      ["Beta", 3],
      ["Alpha", 1],
    ]);
  });

  it("keeps every map node inside the square and reports what it left out", () => {
    const projects = recapStats(
      Array.from({ length: 30 }, (_, index) => project(`p${index}`, `P${index}`)),
      Array.from({ length: 30 }, (_, index) => thread(`p${index}`, "2026-11-02T10:00:00")) as never,
    ).projects;
    const { nodes, hidden } = recapMapNodes(projects);
    expect(nodes).toHaveLength(24);
    expect(hidden).toBe(6);
    for (const node of nodes) {
      expect(node.x).toBeGreaterThan(0);
      expect(node.x).toBeLessThan(100);
      expect(node.y).toBeGreaterThan(0);
      expect(node.y).toBeLessThan(100);
    }
  });
});
