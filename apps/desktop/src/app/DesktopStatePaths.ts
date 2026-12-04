import * as Option from "effect/Option";

export type JoinPath = (first: string, ...segments: string[]) => string;

function normalizeConfiguredBaseDir(poseidonHome: Option.Option<string>): Option.Option<string> {
  if (Option.isNone(poseidonHome)) {
    return Option.none();
  }
  const trimmed = poseidonHome.value.trim();
  return trimmed.length > 0 ? Option.some(trimmed) : Option.none();
}

export function resolveDesktopBaseDir(input: {
  readonly homeDirectory: string;
  readonly joinPath: JoinPath;
  readonly poseidonHome: Option.Option<string>;
}): string {
  return Option.getOrElse(normalizeConfiguredBaseDir(input.poseidonHome), () =>
    input.joinPath(input.homeDirectory, ".poseidon"),
  );
}

export function resolveDesktopStateDir(input: {
  readonly baseDir: string;
  readonly isDevelopment: boolean;
  readonly joinPath: JoinPath;
  readonly poseidonHome: Option.Option<string>;
}): string {
  const useDevSubdir =
    input.isDevelopment && Option.isNone(normalizeConfiguredBaseDir(input.poseidonHome));
  return input.joinPath(input.baseDir, useDevSubdir ? "dev" : "userdata");
}
