import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  git: { deploymentEnabled: false },
  installCommand: "npm install -g vite-plus && vp install --filter '@poseidon/marketing...'",
  buildCommand: "vp run --filter @poseidon/marketing build",
  outputDirectory: "dist",
};
