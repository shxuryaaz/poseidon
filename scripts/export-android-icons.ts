#!/usr/bin/env node

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import sharp from "sharp";

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };
// The adaptive icon's 72dp circular safe area fits a 50dp square on its 108dp canvas.
const ADAPTIVE_MARK = 0.46;

export class AndroidIconRenderError extends Schema.TaggedError<AndroidIconRenderError>()(
  "AndroidIconRenderError",
  { layer: Schema.String, cause: Schema.Defect() },
) {}

const exportAndroidIcons = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const repositoryRoot = path.resolve(import.meta.dirname, "..");
  const mark = yield* fs.readFileString(
    path.join(repositoryRoot, "assets/prod/app-icon.icon/Assets/mark.svg"),
  );
  const outputs = [
    ["android-icon-foreground.png", 432, ADAPTIVE_MARK, undefined],
    ["android-icon-mark.png", 432, ADAPTIVE_MARK, "#ffffff"],
    ["android-notification-icon.png", 96, 0.88, "#ffffff"],
    ["splash-light.png", 1152, ADAPTIVE_MARK, "#292628"],
    ["splash-dark.png", 1152, ADAPTIVE_MARK, undefined],
  ] as const;
  for (const [name, size, fraction, fill] of outputs) {
    const contents = yield* Effect.tryPromise({
      try: async () => {
        const source = fill ? mark.replace(/fill="#[\da-f]{6}"/gi, `fill="${fill}"`) : mark;
        const cropped = await sharp(Buffer.from(source), { density: 900 })
          .trim({ background: TRANSPARENT })
          .png()
          .toBuffer();
        const margin = Math.round((size * (1 - fraction)) / 2);
        const ink = size - margin * 2;
        return sharp(cropped)
          .resize(ink, ink, { fit: "contain", background: TRANSPARENT })
          .extend({
            top: margin,
            bottom: margin,
            left: margin,
            right: margin,
            background: TRANSPARENT,
          })
          .png()
          .toBuffer();
      },
      catch: (cause) => new AndroidIconRenderError({ layer: name, cause }),
    });
    const target = path.join(repositoryRoot, "apps/mobile/assets", name);
    yield* fs.writeFile(target, contents);
    yield* Console.log(`wrote ${target}`);
  }
});

if (import.meta.main) {
  exportAndroidIcons.pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain);
}
