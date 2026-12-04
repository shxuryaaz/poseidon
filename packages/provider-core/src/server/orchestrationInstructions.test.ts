import { assert, describe, it } from "@effect/vitest";

import {
  POSEIDON_DEVICE_TOOL_INSTRUCTIONS,
  POSEIDON_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH,
  POSEIDON_ORCHESTRATION_INSTRUCTIONS,
  poseidonAcpPromptWithInstructions,
  poseidonOrchestrationPrompt,
  poseidonOrchestrationSystemPrompt,
} from "./orchestrationInstructions.ts";

describe("Poseidon device instructions", () => {
  it("route device work through device_open and give Claude the line that loads the tools", () => {
    for (const intent of ["`device_list`", "`device_open`", "`agent-device`", "ssh", "`hostId`"]) {
      assert.include(POSEIDON_DEVICE_TOOL_INSTRUCTIONS, intent);
    }
    assert.notInclude(POSEIDON_DEVICE_TOOL_INSTRUCTIONS, "ToolSearch");
    const loadLine =
      " Load them with ToolSearch `select:mcp__poseidon__device_list,mcp__poseidon__device_open,mcp__poseidon__device_screenshot,mcp__poseidon__device_close`.";
    assert.include(POSEIDON_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH, loadLine);
    assert.equal(
      POSEIDON_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH.replace(loadLine, ""),
      POSEIDON_DEVICE_TOOL_INSTRUCTIONS,
    );
  });

  it("open the app before the returned command's snapshots, screenshots and input", () => {
    assert.include(
      POSEIDON_DEVICE_TOOL_INSTRUCTIONS,
      "its snapshots, screenshots and input need `open <app>` first,",
    );
  });

  it("keep the failure rule from taking over or closing a session another thread holds", () => {
    // agent-device's DEVICE_IN_USE advice is to rerun with the owner's --session or close it first.
    assert.include(
      POSEIDON_DEVICE_TOOL_INSTRUCTIONS,
      "follow its advice once, but never reuse or close another session unless the user explicitly asked; if it still fails,",
    );
  });

  it("reach OpenCode and Cursor only when the session holds device access", () => {
    assert.include(
      poseidonOrchestrationSystemPrompt(true, true),
      POSEIDON_DEVICE_TOOL_INSTRUCTIONS,
    );
    assert.notInclude(poseidonOrchestrationSystemPrompt(true, false), "## Poseidon devices");
    assert.isUndefined(poseidonOrchestrationSystemPrompt(false, true));

    const firstRun = (hasDeviceTools: boolean) =>
      poseidonOrchestrationPrompt({
        prompt: "Check the login screen.",
        hasPoseidonMcp: true,
        hasDeviceTools,
        orchestrationDelivered: false,
        deviceInstructionsDelivered: false,
      });
    assert.include(firstRun(true), POSEIDON_DEVICE_TOOL_INSTRUCTIONS);
    assert.notInclude(firstRun(false), "## Poseidon devices");

    const laterRun = (deviceInstructionsDelivered: boolean) =>
      poseidonOrchestrationPrompt({
        prompt: "Check the login screen.",
        hasPoseidonMcp: true,
        hasDeviceTools: true,
        orchestrationDelivered: true,
        deviceInstructionsDelivered,
      });
    assert.include(laterRun(false), POSEIDON_DEVICE_TOOL_INSTRUCTIONS);
    assert.notInclude(laterRun(false), POSEIDON_ORCHESTRATION_INSTRUCTIONS.trim());
    assert.equal(laterRun(true), "Check the login screen.");

    // A provider's own guidance reaches a conversation that already had the rest.
    const providerRun = (providerInstructionsDelivered: boolean) =>
      poseidonOrchestrationPrompt({
        prompt: "Check the login screen.",
        hasPoseidonMcp: true,
        hasDeviceTools: false,
        orchestrationDelivered: true,
        deviceInstructionsDelivered: false,
        providerInstructions: "Mark awaited shells.",
        providerInstructionsDelivered,
      });
    assert.include(providerRun(false), "Mark awaited shells.");
    assert.notInclude(providerRun(false), POSEIDON_ORCHESTRATION_INSTRUCTIONS.trim());
    assert.equal(providerRun(true), "Check the login screen.");
  });

  it("reach ACP agents again when device access changes mid-thread", () => {
    const state = {
      interactionMode: "default",
      hasPoseidonMcp: true,
      hasDeviceTools: false,
    } as const;
    const withDevices = poseidonAcpPromptWithInstructions({
      prompt: "Check the login screen.",
      state: { ...state, hasDeviceTools: true },
      previousState: state,
    });
    assert.include(withDevices, POSEIDON_DEVICE_TOOL_INSTRUCTIONS);
    assert.equal(
      poseidonAcpPromptWithInstructions({ prompt: "Again.", state, previousState: state }),
      "Again.",
    );
    assert.notInclude(
      poseidonAcpPromptWithInstructions({ prompt: "Hi.", state }),
      "## Poseidon devices",
    );
  });
});
