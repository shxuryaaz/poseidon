import {
  POSEIDON_PROJECT_FILE_NAME,
  type EnvironmentId,
  type ProjectReadFileResult,
  type PoseidonProjectFile,
} from "@poseidon/contracts";
import { parsePoseidonProjectFile } from "@poseidon/shared/poseidonProjectFile";
import { executeAtomQuery } from "@poseidon/client-runtime/state/runtime";
import { AsyncResult } from "effect/reactivity";

import {
  getProjectFileQueryAtom,
  resolveProjectFileQueryData,
} from "~/components/files/projectFilesQueryState";
import { appAtomRegistry } from "~/rpc/atomRegistry";

function toPoseidonProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  result: ProjectReadFileResult | null,
): PoseidonProjectFile | null {
  const data = resolveProjectFileQueryData(
    environmentId,
    workspaceRoot,
    POSEIDON_PROJECT_FILE_NAME,
    result,
  );
  if (data === null || data.exists === false || data.truncated) return null;
  return parsePoseidonProjectFile(data.contents);
}

export async function readPoseidonProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  signal?: AbortSignal,
): Promise<PoseidonProjectFile | null> {
  const result = await executeAtomQuery(
    appAtomRegistry,
    getProjectFileQueryAtom(environmentId, workspaceRoot, POSEIDON_PROJECT_FILE_NAME),
    { reportDefect: false, reportFailure: false, signal },
  );
  return toPoseidonProjectFile(
    environmentId,
    workspaceRoot,
    result._tag === "Success" ? result.value : null,
  );
}

/** The project's poseidon.json from an earlier read, or `undefined` when none has loaded yet. */
export function peekPoseidonProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
): PoseidonProjectFile | null | undefined {
  const result = appAtomRegistry.get(
    getProjectFileQueryAtom(environmentId, workspaceRoot, POSEIDON_PROJECT_FILE_NAME),
  );
  return AsyncResult.isSuccess(result)
    ? toPoseidonProjectFile(environmentId, workspaceRoot, result.value)
    : undefined;
}
