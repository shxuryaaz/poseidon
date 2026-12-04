import { EnvironmentId, ThreadId } from "@poseidon/contracts";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";
import { render } from "../../../test/render";
import { BackgroundAgents } from "./BackgroundAgents";

const runCommand = vi.hoisted(() => vi.fn());
vi.mock("../../state/use-orchestration-command", () => ({
  useOrchestrationCommand: () => runCommand,
}));
vi.mock("../../state/threads", () => ({
  threadEnvironment: { delegateTask: {}, interruptTurn: {} },
}));
vi.mock("../../state/entities", () => ({ useQuietThreadProjection: () => null }));

it("keeps the task and command identity when the first reply is lost", async () => {
  runCommand
    .mockReset()
    .mockResolvedValueOnce(AsyncResult.failure(Cause.fail(new Error("Reply lost"))))
    .mockResolvedValue(AsyncResult.success({ sequence: 8 }));
  const threadRef = {
    environmentId: EnvironmentId.make("studio"),
    threadId: ThreadId.make("parent"),
  };
  await using screen = await render(
    <BackgroundAgents threadRef={threadRef} canStart runningCount={0} onOpenThread={() => {}} />,
  );
  await screen.getByRole("button", { name: "Background agents" }).click();
  const prompt = screen.getByRole("textbox", { name: "Agent task" });
  const start = screen.getByRole("button", { name: "Start agent" });
  await expect.element(start).toBeDisabled();
  await prompt.fill("Check the mix notes");
  await start.click();
  await expect.element(screen.getByRole("alert")).toHaveTextContent("Reply lost");
  await expect.element(prompt).toHaveValue("Check the mix notes");
  await start.click();
  await expect.element(prompt).toHaveValue("");
  expect(runCommand).toHaveBeenCalledTimes(2);
  expect(runCommand.mock.calls[0]).toEqual(runCommand.mock.calls[1]);
  expect(runCommand.mock.calls[0]?.[0]).toMatchObject({
    environmentId: threadRef.environmentId,
    input: { threadId: threadRef.threadId, task: "Check the mix notes" },
  });
  await prompt.fill("Check the mix notes");
  await start.click();
  expect(runCommand.mock.calls[2]?.[0].input.commandId).not.toBe(
    runCommand.mock.calls[0]?.[0].input.commandId,
  );
});
