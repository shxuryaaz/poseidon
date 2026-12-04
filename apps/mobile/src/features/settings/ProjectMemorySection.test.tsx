import {
  AuthOrchestrationReadScope,
  EnvironmentId,
  ProjectId,
  ThreadId,
} from "@poseidon/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";

const { Children, calls } = vi.hoisted(() => ({
  Children: ({ children }: { children?: ReactNode }) => children,
  calls: {
    canRead: false,
    canEdit: false,
    enabled: false,
    read: vi.fn(),
    open: vi.fn(),
    jump: vi.fn(),
  },
}));
vi.mock("react-native", () => ({ View: Children }));
vi.mock("react-native-svg", () => ({
  default: Children,
  Circle: () => null,
  Path: () => null,
  G: Children,
  Line: () => null,
  Text: Children,
}));
vi.mock("uniwind", () => ({ useResolveClassNames: () => ({ color: "teal" }) }));
vi.mock("../../components/ui/AppText", () => ({ AppText: Children, AppTextInput: () => null }));
vi.mock("../../components/ui/Button", () => ({
  Button: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button onClick={onPress}>{label}</button>
  ),
}));
vi.mock("../../components/ui/Dialog", () => ({ confirm: vi.fn() }));
vi.mock("../../components/ui/ListActionRow", () => ({
  ListActionRow: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button onClick={onPress}>{label}</button>
  ),
}));
vi.mock("./components/SettingsSection", () => ({ SettingsSection: Children }));
vi.mock("../../state/entities", () => ({
  useServerConfigs: () => new Map([["host", { projectMemory: calls.enabled }]]),
}));
vi.mock("../../state/session", () => ({
  useEnvironmentScope: (_host: unknown, scope: string) =>
    scope === AuthOrchestrationReadScope ? calls.canRead : calls.canEdit,
}));
vi.mock("../../state/projectMemory", () => ({
  projectMemoryRead: calls.read,
  projectMemorySave: {},
  projectMemoryForget: {},
}));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => vi.fn() }));
vi.mock("../../state/queries", () => ({ useDebouncedValue: (value: string) => value }));
vi.mock("../../state/query", () => ({
  formatEnvironmentQueryError: () => "",
  useEnvironmentQuery: () => ({
    data: {
      nodes: [
        { id: "p", kind: "project", label: "Guide", detail: "", sources: [] },
        {
          id: "n",
          kind: "decision",
          label: "Use local files",
          detail: "All notes belong to this project.",
          sources: [
            { threadId: ThreadId.make("chat"), messageId: "turn", label: "Source conversation" },
          ],
        },
      ],
      edges: [{ source: "p", target: "n" }],
    },
  }),
}));
vi.mock("../threads/useOpenLinkedThread", () => ({ useOpenLinkedThread: () => calls.open }));
vi.mock("../threads/threadMessageJump", () => ({ requestThreadMessageJump: calls.jump }));

import { ProjectMemorySection } from "./ProjectMemorySection";

it("opens memory only for a supported, readable project and opens its source on the same host", async () => {
  calls.read.mockReset();
  calls.open.mockReset();
  calls.jump.mockReset();
  calls.canRead = false;
  calls.canEdit = false;
  calls.enabled = true;
  const holder = document.createElement("div"),
    root = createRoot(holder);
  const member = { id: ProjectId.make("project-27"), environmentId: EnvironmentId.make("host") };
  const render = async (key: string) =>
    act(() =>
      root.render(<ProjectMemorySection key={key} member={member} title="Project memory" />),
    );
  const button = (name: string) =>
    [...holder.querySelectorAll("button")].find((b) => b.textContent === name);
  try {
    await render("denied");
    expect(holder.textContent).toBe("");
    calls.canRead = true;
    calls.enabled = false;
    await render("old");
    expect(holder.textContent).toBe("");
    calls.enabled = true;
    await render("read-only");
    expect(calls.read).not.toHaveBeenCalled();
    await act(() => button("Open project memory")!.click());
    expect(calls.read).toHaveBeenCalledWith({
      environmentId: member.environmentId,
      input: { projectId: member.id },
    });
    expect(button("Add note")).toBeUndefined();
    await act(() => button("Use local files")!.click());
    expect(holder.textContent).toContain("All notes belong to this project.");
    await act(() => button("Source conversation")!.click());
    expect(calls.open).toHaveBeenCalledWith({
      environmentId: member.environmentId,
      threadId: ThreadId.make("chat"),
    });
    expect(calls.jump).toHaveBeenCalledWith(expect.any(String), "turn");
    calls.canEdit = true;
    await render("editor");
    await act(() => button("Open project memory")!.click());
    expect(button("Add note")).toBeDefined();
  } finally {
    await act(() => root.unmount());
  }
});
