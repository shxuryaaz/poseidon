import { previousEdition } from "./previousEdition.ts";
import { describe, expect, it } from "vite-plus/test";

import {
  POSEIDON_MCP_TOOL_NAMES,
  resolvePoseidonMcpSummaryAction,
  resolvePoseidonMcpToolDefinition,
  resolvePoseidonMcpToolPresentation,
} from "./poseidonMcpToolPresentation.ts";

describe("resolvePoseidonMcpToolPresentation", () => {
  it("recognizes every Poseidon tool across provider prefixes and completion suffixes", () => {
    for (const tool of POSEIDON_MCP_TOOL_NAMES) {
      const presentation = resolvePoseidonMcpToolPresentation(tool);
      for (const prefix of [
        "mcp__poseidon__",
        "mcp__" + previousEdition.shortStorage + "-code__",
        "mcp__" + previousEdition.shortStorage + "_code__",
        "Poseidon-code.",
        "poseidon.",
        "poseidon-direct.",
        "mcp__poseidon_direct__",
        "poseidon/",
        "poseidon:",
        "mcp_poseidon_",
        "Poseidon ",
        "poseidon · ",
      ]) {
        expect(resolvePoseidonMcpToolPresentation(`${prefix}${tool} completed`), tool).toEqual(
          presentation,
        );
      }
      expect(resolvePoseidonMcpToolPresentation(`mcp__another-server__${tool}`), tool).toBeNull();
    }
  });

  it("matches OpenCode 2's per-thread server names, whose thread ids hold underscores", () => {
    expect(
      resolvePoseidonMcpToolPresentation("poseidon-thread_opencode2-adapter_delegate_task")
        ?.displayName,
    ).toBe("Delegate a child task");
    expect(
      resolvePoseidonMcpToolPresentation("poseidon-thread_opencode2-adapter_not_a_tool"),
    ).toBeNull();
  });
});

describe("resolvePoseidonMcpToolDefinition", () => {
  it("labels an action tool call as the action it ran", () => {
    expect(
      resolvePoseidonMcpToolDefinition("mcp__poseidon__preview_act", { action: "type" })?.labels,
    ).toEqual(resolvePoseidonMcpToolDefinition("preview_type")?.labels);
    expect(
      resolvePoseidonMcpToolDefinition("poseidon_thread_transfer", { action: "fork" })?.displayName,
    ).toBe(resolvePoseidonMcpToolDefinition("poseidon_thread_fork")?.displayName);
    expect(resolvePoseidonMcpToolDefinition("preview_act", { action: "unknown" })?.labels[2]).toBe(
      "Used",
    );
  });
});

describe("resolvePoseidonMcpSummaryAction", () => {
  it("summarizes an action tool by the action each call ran", () => {
    expect(
      resolvePoseidonMcpSummaryAction("mcp__poseidon__poseidon_queue", { action: "list" }),
    ).toBe("queue-list");
    expect(resolvePoseidonMcpSummaryAction("poseidon_queue", { action: "edit" })).toBe(
      "queue-edit",
    );
    expect(resolvePoseidonMcpSummaryAction("poseidon_thread_transfer", { action: "status" })).toBe(
      "thread-transfers",
    );
    expect(resolvePoseidonMcpSummaryAction("poseidon_thread_configure", {})).toBe(
      "thread-configuration",
    );
    expect(resolvePoseidonMcpSummaryAction("schedule_task", { scheduledTaskId: "task-1" })).toBe(
      "schedule-update",
    );
    expect(resolvePoseidonMcpSummaryAction("delegate_task", { task: "x" })).toBe("delegate");
  });
});
