import { it, expect } from "vite-plus/test";
import { workRequestIntent } from "./ordinaryWorkCheck.ts";

it.each([
  ["Fix the button.", "fix"],
  ["Fix the Save button; the form shows no changes after saving.", "fix"],
  ["Fix the text wrapping but don't change the color.", "fix"],
  ["Please can you repair the import?", "fix"],
  ["Look at the keyboard handlers and fix the lag.", "after-edit"],
  ["Review the handler and then fix the crashing shortcut.", "after-edit"],
  ["Do it.", "after-edit"],
  ["Corrige el botón Guardar.", "after-edit"],
  ["Does it need a fix?", "skip"],
  ["How could we fix this?", "skip"],
  ["Tell me about the bug. No changes.", "skip"],
  ["Fix it but don't run any tests.", "skip"],
  ["Fix it; skip the checks.", "skip"],
  ["Don't change anything. What's wrong?", "skip"],
  ["Stop here.", "skip"],
  ["/review", "skip"],
])("handles %s as %s", (text, intent) => {
  expect(workRequestIntent(text)).toBe(intent);
});
