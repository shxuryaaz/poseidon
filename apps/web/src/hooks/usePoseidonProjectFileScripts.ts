import {
  POSEIDON_PROJECT_FILE_NAME,
  type EnvironmentId,
  type PoseidonProjectFile,
  type PoseidonProjectFileScript,
} from "@poseidon/contracts";
import { parsePoseidonProjectFile } from "@poseidon/shared/poseidonProjectFile";

import { useProjectFileQuery } from "~/components/files/projectFilesQueryState";

const NO_SCRIPTS: ReadonlyArray<PoseidonProjectFileScript> = [];

export interface PoseidonProjectFileState {
  status: "loading" | "missing" | "invalid" | "valid";
  file: PoseidonProjectFile | null;
  scripts: ReadonlyArray<PoseidonProjectFileScript>;
  refresh: () => void;
}

export function usePoseidonProjectFileState(
  environmentId: EnvironmentId,
  cwd: string | null,
): PoseidonProjectFileState {
  const query = useProjectFileQuery(
    environmentId,
    cwd ?? "",
    POSEIDON_PROJECT_FILE_NAME,
    cwd !== null,
  );
  const contents = query.data && !query.data.truncated ? query.data.contents : null;
  const isPending = query.isPending;
  const refresh = query.refresh;
  if (contents === null) {
    return {
      status: isPending ? "loading" : "missing",
      file: null,
      scripts: NO_SCRIPTS,
      refresh,
    } as const;
  }
  const file = parsePoseidonProjectFile(contents);
  if (file === null) {
    return { status: "invalid", file: null, scripts: NO_SCRIPTS, refresh } as const;
  }
  return { status: "valid", file, scripts: file.scripts ?? NO_SCRIPTS, refresh } as const;
}
