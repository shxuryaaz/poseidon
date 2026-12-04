import type { AgentFeedbackMode } from "@poseidon/contracts";
import type { V2TurnStartParams__AdditionalContextEntry } from "effect-codex-app-server/schema";
import { buildRuntimeInstructions } from "@poseidon/provider-core/server/runtimeInstructions";

import {
  POSEIDON_BROWSER_TOOL_INSTRUCTIONS,
  POSEIDON_DEVICE_TOOL_INSTRUCTIONS,
  POSEIDON_ORCHESTRATION_SECTIONS,
} from "@poseidon/provider-core/server/orchestrationInstructions";

/** Codex silently truncates additionalContext values over 1,000 tokens, counted as UTF-8 bytes / 4. */
export const CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES = 4_000;

export interface PoseidonToolAvailability {
  readonly browser: boolean;
  readonly device: boolean;
}

const normalizeAvailability = (
  availability: boolean | PoseidonToolAvailability,
): PoseidonToolAvailability =>
  typeof availability === "boolean" ? { browser: availability, device: false } : availability;

/** Instructions for unavailable tools would steer the model away from its remaining automation. */
const toolInstructions = (availability: boolean | PoseidonToolAvailability): string => {
  const tools = normalizeAvailability(availability);
  return [
    tools.browser ? POSEIDON_BROWSER_TOOL_INSTRUCTIONS : "",
    tools.device ? POSEIDON_DEVICE_TOOL_INSTRUCTIONS : "",
  ]
    .filter(Boolean)
    .join("\n\n");
};

export interface CodexRuntimeInfo {
  readonly agentFeedback?: AgentFeedbackMode;
  readonly model: string;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
}

/** Keep this outside collaboration mode; model-catalog mode text overrides client developer_instructions. */
export function buildCodexAdditionalContext(
  runtime: CodexRuntimeInfo,
  toolsAvailable: boolean | PoseidonToolAvailability = true,
): Record<string, V2TurnStartParams__AdditionalContextEntry> {
  const tools = toolInstructions(toolsAvailable);
  // Split values to fit per-entry caps; number keys because Codex emits them in key order.
  return {
    ...Object.fromEntries(
      POSEIDON_ORCHESTRATION_SECTIONS.map((section, index) => [
        `poseidon_orchestration_${String(index + 1).padStart(2, "0")}`,
        { kind: "application" as const, value: section },
      ]),
    ),
    poseidon_runtime: {
      kind: "application",
      value: buildRuntimeInstructions({ harness: "Codex", ...runtime }),
    },
    ...(tools ? { poseidon_tools: { kind: "application", value: tools } } : {}),
  };
}
