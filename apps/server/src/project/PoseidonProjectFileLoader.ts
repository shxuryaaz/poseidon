import { readProjectFile } from "./readProjectFile.ts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { POSEIDON_PROJECT_FILE_NAME, type PoseidonProjectFile } from "@poseidon/contracts";
import { PoseidonProjectFileFromJson } from "@poseidon/shared/poseidonProjectFile";

const decodePoseidonProjectFileJson = Schema.decodeEffect(PoseidonProjectFileFromJson);

export class PoseidonProjectFileLoadError extends Schema.TaggedError<PoseidonProjectFileLoadError>()(
  "PoseidonProjectFileLoadError",
  {
    operation: Schema.Literals(["read", "decode"]),
    workspaceRoot: Schema.String,
    filePath: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Failed to ${this.operation} ${POSEIDON_PROJECT_FILE_NAME} at ${this.filePath}.`;
  }
}

export class PoseidonProjectFileLoader extends Context.Service<
  PoseidonProjectFileLoader,
  {
    /** Never fails; missing/unreadable/invalid files return none, with warnings for invalid files. */
    readonly load: (workspaceRoot: string) => Effect.Effect<Option.Option<PoseidonProjectFile>>;
  }
>()("poseidon/project/PoseidonProjectFileLoader") {}

const logPoseidonProjectFileLoadError = (error: PoseidonProjectFileLoadError) =>
  Effect.logWarning(error).pipe(
    Effect.annotateLogs({
      operation: error.operation,
      workspaceRoot: error.workspaceRoot,
      filePath: error.filePath,
      errorTag: error._tag,
    }),
  );

/** @public */
export const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const load: PoseidonProjectFileLoader["Service"]["load"] = Effect.fn(
    "PoseidonProjectFileLoader.load",
  )(function* (workspaceRoot) {
    const filePath = path.join(workspaceRoot, POSEIDON_PROJECT_FILE_NAME);
    const raw = yield* readProjectFile(fileSystem, workspaceRoot).pipe(
      Effect.asSome,
      Effect.catchTags({
        PlatformError: (error) =>
          error.reason._tag === "NotFound"
            ? Effect.succeed(Option.none<string>())
            : logPoseidonProjectFileLoadError(
                new PoseidonProjectFileLoadError({
                  operation: "read",
                  workspaceRoot,
                  filePath,
                  cause: error,
                }),
              ).pipe(Effect.as(Option.none<string>())),
      }),
    );
    if (Option.isNone(raw)) {
      return Option.none<PoseidonProjectFile>();
    }
    return yield* decodePoseidonProjectFileJson(raw.value).pipe(
      Effect.asSome,
      Effect.catchTags({
        SchemaError: (error) =>
          logPoseidonProjectFileLoadError(
            new PoseidonProjectFileLoadError({
              operation: "decode",
              workspaceRoot,
              filePath,
              cause: error,
            }),
          ).pipe(Effect.as(Option.none<PoseidonProjectFile>())),
      }),
    );
  });

  return PoseidonProjectFileLoader.of({ load });
});

export const layer = Layer.effect(PoseidonProjectFileLoader, make);
