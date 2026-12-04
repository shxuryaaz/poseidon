import { EnvironmentId, ProjectId, ThreadId, type ProjectMemoryGraph } from "@poseidon/contracts";
import { scopedThreadKey } from "@poseidon/client-runtime/environment";
import { useSyncExternalStore } from "react";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import { selectActiveRightPanelSurface, useRightPanelStore } from "../rightPanelStore";
import { ProjectMemoryPage } from "./ProjectMemoryPage";

const state = vi.hoisted(() => ({
  changed: new Set<() => void>(),
  history: null as ProjectMemoryGraph | null,
  read: vi.fn((target: { input: { search?: string } }) => target),
  navigate: vi.fn(),
  find: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useNavigate: () => state.navigate,
}));
vi.mock("../components/sidebar/mainAppLocation", () => ({ useNavigateToMainApp: () => vi.fn() }));
vi.mock("../state/session", async (original) => ({
  ...(await original<typeof import("../state/session")>()),
  useEnvironmentScope: () => true,
}));
vi.mock("../state/entities", async (original) => ({
  ...(await original<typeof import("../state/entities")>()),
  readThreadShell: () => null,
}));
vi.mock("../state/use-atom-command", () => ({ useAtomCommand: () => vi.fn() }));
vi.mock("../state/projectMemory", () => ({
  projectMemoryRead: state.read,
  projectMemorySave: {},
  projectMemoryForget: {},
}));
vi.mock("../components/chat/threadFindStore", () => ({ openThreadFindOnQuery: state.find }));
vi.mock("../state/query", () => ({
  formatEnvironmentQueryError: () => "",
  useEnvironmentQuery: (target: { input: { search?: string } } | null) => ({
    data: useSyncExternalStore(
      (notify) => {
        state.changed.add(notify);
        return () => state.changed.delete(notify);
      },
      () => (target === null ? null : target.input.search ? state.history : recent),
    ),
    error: null,
    refresh: vi.fn(),
  }),
}));

const recent: ProjectMemoryGraph = {
  nodes: [
    { id: "root", kind: "project", label: "Atlas", detail: "", sources: [] },
    { id: "recent", kind: "chat", label: "Yesterday", detail: "", sources: [] },
  ],
  edges: [{ source: "root", target: "recent" }],
};

it("keeps keyboard focus while searching older memory and opens the cited side chat on its parent", async () => {
  const environmentId = EnvironmentId.make("host");
  const projectId = ProjectId.make("atlas");
  const threadId = ThreadId.make("old-side");
  const parentThreadId = ThreadId.make("old-main");
  const source = {
    threadId,
    parentThreadId,
    messageId: "m",
    excerpt: "Use the launch plan.",
    label: "Early planning",
  };
  await using screen = await render(
    <ProjectMemoryPage environmentId={environmentId} projectId={projectId} />,
    { router: false /* Navigation is captured while the panel store is real. */ },
  );
  const search = screen.getByRole("searchbox", { name: "Search project memory" });
  await search.fill("launch");
  await expect
    .poll(() => state.read.mock.calls)
    .toContainEqual([{ environmentId, input: { projectId, search: "launch" } }]);
  await expect.element(screen.getByText("Searching…")).toBeVisible();
  expect(document.activeElement).toBe(search.element());
  state.history = {
    nodes: [
      {
        id: "old",
        kind: "decision",
        label: "Use the launch plan",
        detail: "Use the launch plan.",
        sources: [source],
      },
    ],
    edges: [],
  };
  state.changed.forEach((refresh) => refresh());
  const node = screen.getByRole("button", { name: "Decision: Use the launch plan" });
  await expect.element(node).toBeVisible();
  expect(document.activeElement).toBe(search.element());
  await node.click();
  await screen.getByRole("button", { name: "Early planning" }).click();
  expect(state.navigate).toHaveBeenCalledWith({
    to: "/$environmentId/$threadId",
    params: { environmentId, threadId: parentThreadId },
  });
  expect(
    selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, {
      environmentId,
      threadId: parentThreadId,
    })?.id,
  ).toBe("thread:old-side");
  expect(state.find).toHaveBeenCalledWith(scopedThreadKey({ environmentId, threadId }), {
    query: source.excerpt,
    start: { entryId: "m", occurrence: 0 },
  });
});
