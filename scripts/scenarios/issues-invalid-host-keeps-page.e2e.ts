import { expect } from "e2e";

import { test, WEB } from "./poseidon.ts";

test(
  "An invalid host filter keeps the Issues page open",
  WEB,
  async ({ poseidon, app, browser }) => {
    await poseidon.project("demo");
    await poseidon.open("/issues?host=true");

    await app.screenshot("issues-invalid-host");
    await expect(browser.locator("h1")).toHaveText("Issues");
  },
);
