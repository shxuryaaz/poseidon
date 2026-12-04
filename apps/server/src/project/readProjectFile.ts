import { POSEIDON_PROJECT_FILE_NAME } from "@poseidon/contracts";
import { previousEdition } from "@poseidon/shared/previousEdition";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";

// A readable current file always takes precedence, including an invalid one. Only a missing
// file permits falling back to the previous spelling in the same project.
export function readProjectFile(fs: FileSystem.FileSystem, root: string) {
  return fs.readFileString(root + "/" + POSEIDON_PROJECT_FILE_NAME).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === "NotFound",
      () => fs.readFileString(root + "/" + previousEdition.projectFile),
    ),
  );
}
