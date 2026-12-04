import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import bundledSchema from "../../../apps/web/public/schema/poseidon.json" with { type: "json" };
import {
  buildPoseidonProjectFileJsonSchema,
  parsePoseidonProjectFile,
  PoseidonProjectFileFromJson,
} from "./poseidonProjectFile.ts";

const decodeJson = Schema.decodeUnknownSync(PoseidonProjectFileFromJson);

describe("PoseidonProjectFileFromJson", () => {
  it("decodes lenient JSONC with comments and trailing commas", () => {
    const decoded = decodeJson(`{
      // team scripts
      "iconPath": "assets/logo.svg",
      "scripts": [
        { "name": "Dev", "command": "pnpm dev", "stopOnSettle": true, },
      ],
    }`);

    expect(decoded.iconPath).toBe("assets/logo.svg");
    expect(decoded.scripts?.[0]).toEqual({ name: "Dev", command: "pnpm dev", stopOnSettle: true });
  });
});

describe("parsePoseidonProjectFile", () => {
  it("reads project defaults from JSONC with a URL in a block comment", () => {
    expect(
      parsePoseidonProjectFile(`{
        /* See http://127.0.0.1:3773/schema/poseidon.json */
        "defaultThreadEnvMode": "worktree"
      }`),
    ).toEqual({ defaultThreadEnvMode: "worktree" });
  });
});

it("ships the project-file schema served by the local app", () => {
  expect(bundledSchema).toEqual(buildPoseidonProjectFileJsonSchema());
});
