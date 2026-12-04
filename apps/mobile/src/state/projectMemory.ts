import { createProjectMemoryEnvironmentAtoms } from "@poseidon/client-runtime/state/projectMemory";
import { connectionAtomRuntime } from "../connection/runtime";

export const { projectMemoryRead, projectMemorySave, projectMemoryForget } =
  createProjectMemoryEnvironmentAtoms(connectionAtomRuntime);
