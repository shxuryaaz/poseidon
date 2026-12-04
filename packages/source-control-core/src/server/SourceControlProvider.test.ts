import { assert, it } from "@effect/vitest";

import {
  repositoryPathFromRemoteUrl,
  transportSafeSourceControlErrorValue,
} from "./SourceControlProvider.ts";

it("removes URL credentials, query parameters, and fragments from error transport values", () => {
  assert.strictEqual(
    transportSafeSourceControlErrorValue(
      "https://user:secret@example.test/org/repo/pull/42?token=secret#discussion",
    ),
    "https://example.test/org/repo/pull/42",
  );
});

it.each([
  ["git@github.com:Poseidon/poseidon.git", "Poseidon/poseidon"],
  ["github.com:Poseidon/poseidon.git", "Poseidon/poseidon"],
  ["gitlab.com:Poseidon/platform/poseidon", "Poseidon/platform/poseidon"],
  ["https://github.com/Poseidon/poseidon.git", "Poseidon/poseidon"],
  ["https://github.com/Poseidon/poseidon.git?view=compact", "Poseidon/poseidon"],
  ["https://github.com/Poseidon/poseidon.git#section", "Poseidon/poseidon"],
  ["C:/repos/poseidon", null],
])("reads the repository path of %s", (remoteUrl, expected) => {
  assert.strictEqual(repositoryPathFromRemoteUrl(remoteUrl), expected);
});
