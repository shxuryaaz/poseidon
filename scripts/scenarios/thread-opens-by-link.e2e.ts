import { expect } from "e2e";

import { test, WEB } from "./poseidon.ts";

test(
  "A seeded thread opens by its link and shows its history",
  WEB,
  async ({ poseidon, app, screen }) => {
    const project = await poseidon.project("demo");
    const thread = await poseidon.thread({
      project,
      title: "Earlier work",
      messages: ["first", "second"],
    });
    await poseidon.open(thread);

    await expect(screen.getByText("second fixture turn complete", { exact: false })).toBeVisible();
    await app.screenshot("thread");
  },
);
