import type { PullRequestChangeBreakdown } from "@poseidon/contracts";
import { summarizeChangedFiles } from "@poseidon/shared/changedFileKind";
import type { ProviderFileStats } from "@poseidon/source-control-core/server/PullRequestProvider";

export function toChangeBreakdown(stats: ProviderFileStats): PullRequestChangeBreakdown {
  if (stats.truncated) return null;
  return summarizeChangedFiles(stats.files);
}
