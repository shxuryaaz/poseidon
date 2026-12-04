import { rebuildProjectMemoryChoices } from "./123_ProjectMemoryChoices.ts";

// Select whole sources so the extractor can apply the surrounding Markdown and example boundaries.
export default rebuildProjectMemoryChoices((text) =>
  /\bdecision\s*:|\bfor\s+this\s+project\b|\b(?:example|sample)(?:\s+\d+)?\s*:/i.test(
    text.replaceAll("**", ""),
  ),
);
