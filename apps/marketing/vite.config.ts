import * as NodeURL from "node:url";
import { defineConfig } from "vite-plus";

export default defineConfig({
  root: NodeURL.fileURLToPath(new URL("./personal", import.meta.url)),
  appType: "mpa",
  build: { outDir: "../dist", emptyOutDir: true },
  server: { port: Number(process.env.PORT ?? 4173) },
  preview: { port: Number(process.env.PORT ?? 4173) },
});
