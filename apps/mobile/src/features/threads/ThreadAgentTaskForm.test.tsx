import { EnvironmentId, ThreadId } from "@poseidon/contracts";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

const { children, fixture } = vi.hoisted(() => ({
  children: ({ children }: { children?: ReactNode }) => children,
  fixture: {
    enabled: true,
    canOperate: true,
    scratch: false,
    archived: false,
    sideChat: false,
    runStatus: "completed",
    rootNode: "root" as string | null,
    ids: 0,
    send: vi.fn(),
    error: "Connection interrupted",
  },
}));

vi.mock("react-native", () => ({ View: children, Keyboard: { dismiss: vi.fn() } }));
vi.mock("../../lib/uuid", () => ({ uuidv4: () => "request-" + ++fixture.ids }));
vi.mock("../../components/ui/AppText", () => ({
  AppText: children,
  AppTextInput: ({
    value,
    onChangeText,
    editable,
  }: {
    value: string;
    onChangeText: (value: string) => void;
    editable: boolean;
  }) => (
    <textarea
      value={value}
      disabled={!editable}
      onInput={(event) => onChangeText(event.currentTarget.value)}
      readOnly
    />
  ),
}));
vi.mock("../../components/ui/Button", () => ({
  Button: ({
    label,
    disabled,
    loading,
    onPress,
  }: {
    label: string;
    disabled: boolean;
    loading: boolean;
    onPress: () => void;
  }) => (
    <button disabled={disabled || loading} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock("../../state/entities", () => ({
  useEnvironmentServerConfig: () => ({ userDelegatedTasks: fixture.enabled }),
  useProject: () => ({ isScratch: fixture.scratch }),
  useQuietThreadShell: () => {
    const lineage = { relationshipToParent: null, sideChat: fixture.sideChat };
    const archivedAt = fixture.archived ? "now" : null;
    return {
      projectId: "album",
      archivedAt,
      lineage,
      deletedAt: null,
      source: { lineage, archivedAt, deletedAt: null, activeRunId: null, latestRunId: "turn" },
    };
  },
}));
vi.mock("../../state/query", () => ({ formatEnvironmentQueryError: () => fixture.error }));
vi.mock("../../state/session", () => ({ useEnvironmentScope: () => fixture.canOperate }));
vi.mock("../../state/threads", () => ({ threadEnvironment: { delegateTask: {} } }));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => fixture.send }));
vi.mock("../../state/use-thread-detail", () => ({
  useQuietThreadStructure: () => ({
    projection: { runs: [{ id: "turn", status: fixture.runStatus, rootNodeId: fixture.rootNode }] },
  }),
}));

import { ThreadAgentTaskForm } from "./ThreadAgentTaskForm";

const target = { environmentId: EnvironmentId.make("host"), threadId: ThreadId.make("chat") };
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(fixture, {
    enabled: true,
    canOperate: true,
    scratch: false,
    archived: false,
    sideChat: false,
    runStatus: "completed",
    rootNode: "root",
    ids: 0,
  });
  fixture.send.mockReset();
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(async () => {
  await act(() => root.unmount());
});

const render = () => act(() => root.render(<ThreadAgentTaskForm target={target} />));
const enter = async (value: string) => {
  const field = host.querySelector("textarea")!;
  await act(() => {
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

it("starts the first agent, keeps text after a failure and reuses the command on retry", async () => {
  fixture.send
    .mockResolvedValueOnce({ _tag: "Failure", cause: {} })
    .mockResolvedValue({ _tag: "Success", value: { sequence: 100 } });
  await render();
  const submit = host.querySelector("button")!;
  await enter("   ");
  expect(submit.disabled).toBe(true);
  await enter("  Check the local mix  ");
  await act(() => submit.click());
  const expected = {
    environmentId: target.environmentId,
    input: {
      threadId: target.threadId,
      task: "Check the local mix",
      commandId: "request-1",
      creationSource: "mobile",
    },
  };
  expect(fixture.send).toHaveBeenNthCalledWith(1, expected);
  expect(host.textContent).toContain(fixture.error);
  expect(host.querySelector("textarea")?.value).toBe("  Check the local mix  ");
  await act(() => submit.click());
  expect(fixture.send).toHaveBeenNthCalledWith(2, expected);
  expect(host.querySelector("textarea")?.value).toBe("");
  expect(host.textContent).toContain("Agent started.");
  await enter("Check the local mix");
  await act(() => submit.click());
  expect(fixture.send.mock.lastCall?.[0].input.commandId).toBe("request-2");
});

it("offers a first-message hint when the turn has no root or ends unsuccessfully", async () => {
  fixture.rootNode = null;
  await render();
  expect(host.textContent).toContain("Send a message");
  expect(host.querySelector("button")).toBeNull();
  fixture.rootNode = "root";
  fixture.runStatus = "interrupted";
  await render();
  expect(host.querySelector("button")).toBeNull();
});

it.each([
  { enabled: false },
  { canOperate: false },
  { scratch: true },
  { archived: true },
  { sideChat: true },
])("hides the launcher when the chat cannot delegate (%j)", async (overrides) => {
  Object.assign(fixture, overrides);
  await render();
  expect(host.textContent).toBe("");
  expect(fixture.send).not.toHaveBeenCalled();
});
