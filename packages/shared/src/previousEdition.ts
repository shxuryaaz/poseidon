// Identifiers already stored by earlier personal builds. New records use the current namespace.
export const previousEdition = {
  storage: "t3code",
  shortStorage: "t3",
  threadProtocol: "t3-thread",
  citationProtocol: "t3-citation",
  contextProtocol: "t3-context",
  projectFile: "t3.json",
  mcpAppKey: "t3McpApp",
  hostedOrigin: "https://app.t3.codes",
} as const;

/** An old scoped cookie keeps the exact port or environment hash of the current cookie. */
export function previousCookie(
  cookies: Readonly<Record<string, string | undefined>>,
  name: string,
) {
  return name.startsWith("poseidon_")
    ? cookies[previousEdition.shortStorage + name.slice("poseidon".length)]
    : undefined;
}

// Names in saved agent/tool history can still be qualified with the old MCP server name.
export function currentToolLabel(label: string): string {
  return label
    .replace(/(^|mcp__|mcp[-_])t3[-_ ]?code(?=$|[.:/ _-])/gi, "$1poseidon")
    .replace(/(^|__)t3_(?=[a-z])/g, "$1poseidon_");
}
