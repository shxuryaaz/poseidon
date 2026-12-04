import { expect } from "e2e";

import { test, WEB } from "./poseidon.ts";

test(
  "A moved draft loads the workspace default of a project it has never opened",
  WEB,
  async ({ poseidon, app, browser, screen }) => {
    await poseidon.project("checkout-project", {
      "poseidon.json": JSON.stringify({ defaultThreadEnvMode: "local" }),
    });
    await poseidon.open();
    const picker = browser.locator("[data-draft-project-trigger]");
    const workspace = browser.locator('[data-composer-shortcut="composer.workspace"]');
    await picker.filter({ hasText: "checkout-project" }).waitFor();
    await screen.getByRole("textbox").fill("Plan the implementation");

    await poseidon.project("worktree-project", {
      "poseidon.json": JSON.stringify({ defaultThreadEnvMode: "worktree" }),
    });
    await picker.tap();
    await screen.getByRole("option", "worktree-project", { exact: true }).tap();
    await picker.filter({ hasText: "worktree-project" }).waitFor();
    await app.screenshot("workspace-after-moving-draft");
    await expect(workspace).toContainText("New worktree");
  },
);
