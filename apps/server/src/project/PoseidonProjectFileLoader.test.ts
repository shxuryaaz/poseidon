import { previousEdition } from "@poseidon/shared/previousEdition";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it, describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as PoseidonProjectFileLoader from "./PoseidonProjectFileLoader.ts";

const layerTest = Layer.empty.pipe(
  Layer.provideMerge(PoseidonProjectFileLoader.layer),
  Layer.provideMerge(NodeServices.layer),
);

const makeTempDir = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.makeTempDirectoryScoped({
    prefix: "poseidon-project-file-",
  });
});

const writeProjectFile = Effect.fn("writeProjectFile")(function* (cwd: string, contents: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fileSystem.writeFileString(path.join(cwd, "poseidon.json"), contents).pipe(Effect.orDie);
});

it.layer(layerTest)("PoseidonProjectFileLoader", (it) => {
  describe("load", () => {
    it.effect("reads a previous edition project and gives the current file precedence", () =>
      Effect.gen(function* () {
        const loader = yield* PoseidonProjectFileLoader.PoseidonProjectFileLoader;
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* makeTempDir;
        yield* fs.writeFileString(
          path.join(dir, previousEdition.projectFile),
          '{"iconPath":"older.svg"}',
        );
        expect(Option.getOrNull(yield* loader.load(dir))?.iconPath).toBe("older.svg");
        yield* writeProjectFile(dir, '{"iconPath":"current.svg"}');
        expect(Option.getOrNull(yield* loader.load(dir))?.iconPath).toBe("current.svg");
      }),
    );
    it.effect("returns none for malformed JSON without failing", () =>
      Effect.gen(function* () {
        const loader = yield* PoseidonProjectFileLoader.PoseidonProjectFileLoader;
        const cwd = yield* makeTempDir;
        yield* writeProjectFile(cwd, "{ not json");

        const loaded = yield* loader.load(cwd);

        expect(Option.isNone(loaded)).toBe(true);
      }),
    );
  });
});
