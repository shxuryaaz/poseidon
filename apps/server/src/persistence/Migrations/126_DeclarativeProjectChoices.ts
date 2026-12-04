import { hasDeclarativeChoiceMarker } from "../../project/projectMemoryGraph.ts";
import { rebuildProjectMemoryChoices } from "./123_ProjectMemoryChoices.ts";

export default rebuildProjectMemoryChoices((text) => {
  const prose = text.replaceAll("**", "");
  return hasDeclarativeChoiceMarker(prose) || /\bfor\s+this\s+project\b/i.test(prose);
});
