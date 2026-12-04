import type { Atom } from "effect/reactivity";
import { WS_METHODS } from "@poseidon/contracts";
import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcCommand, createEnvironmentRpcQueryAtomFamily } from "./runtime.ts";

export function createProjectMemoryEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    projectMemoryRead: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:project-memory:read",
      tag: WS_METHODS.projectMemoryRead,
      staleTimeMs: 3_000,
      refreshIntervalMs: 15_000,
      idleTtlMs: 60_000,
    }),
    projectMemorySave: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:project-memory:save",
      tag: WS_METHODS.projectMemorySaveNote,
    }),
    projectMemoryForget: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:project-memory:forget",
      tag: WS_METHODS.projectMemoryDeleteNote,
    }),
  };
}
