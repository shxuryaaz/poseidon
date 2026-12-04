import * as NodeFS from "node:fs";

const web = new URL("../../web/public/", import.meta.url);
const personal = new URL("../personal/public/", import.meta.url);
NodeFS.mkdirSync(personal, { recursive: true });
for (const [source, destination] of [
  ["icon-192x192.png", "poseidon.png"],
  ["poseidon-help.html", "poseidon-help.html"],
  ["poseidon-upstream-license.txt", "poseidon-upstream-license.txt"],
]) {
  NodeFS.copyFileSync(new URL(source, web), new URL(destination, personal));
}
