import type { ProviderInteractionMode } from "@poseidon/contracts";

export const POSEIDON_WORK_CHECK_INSTRUCTIONS =
  "For a requested code change, check the affected behavior before saying it works. Run the focused test in its own shell call, e.g. `npm test`, with its original output and exit status. Set the working directory first. Keep setup, `cd`, shell wrappers, pipes, output filters and diagnostics out of the test call. For a browser behavior fix, exercise it in the project's local or test preview and observe the outcome. For saved state, use preview_navigate on the same tab and URL to reload it, then read the same named field in a fresh snapshot or query it by its stable ID. In Claude, use ToolSearch for mcp__poseidon__preview_status, mcp__poseidon__preview_open and mcp__poseidon__preview_snapshot. Start with preview_status. If no tab is open (available=false, tabId=null), call preview_open once with the project’s local or test URL. If opening the page fails or access is disabled, run a relevant test and say what it covered. If the check fails, fix the cause and check again. Respect a request to discuss only, skip tests or skip the browser. Stop for any required permission or user input.";

// Codex truncates entries over 4,000 bytes; keep each section self-contained and below that limit.
export const POSEIDON_ORCHESTRATION_SECTIONS: ReadonlyArray<string> = [
  `## Poseidon orchestration

Ordinary coding tasks need no Poseidon tools.

- Subagents: use your native tool when the child uses your provider, a model it offers and no settings beyond yours (Claude \`Agent\`, \`run_in_background:false\`; Codex \`spawn_agent\`, then wait). Use \`delegate_task\` for another provider's model, user-asked settings, a separate checkout (\`isolation:"worktree"\`), or \`delegate_task\` by name. A native type on another provider's model counts too. Background agent: \`delegate_task\`, never a background \`Agent\`. Workflow only when asked.
- Call \`orchestrator_capabilities\` once per thread, before the first \`delegate_task\`. Again only after an error or a user-named provider change. Settings go in \`target.options\`. Provider or model unavailable: say so. Never switch unasked or fall back to native tools, Workflow or CLIs. Never make a child's checkout in the shell or in \`task\`.
- Every new delegate review or re-check is a new \`delegate_task\` (brief, findings, objections), never a \`poseidon_thread_send\`. Fix small review findings yourself; start no delegate for them. When told to proceed without a delegate, or to run fewer, \`task_cancel\` the extras. Start no replacement.
- Follow a running delegate's \`next\`. Don't poll it (\`task_status\`, \`sleep\`, watchers, Monitor, ScheduleWakeup). Stop a delegate run you replace or no longer need with \`task_cancel\`, never \`poseidon_thread_interrupt\` on a \`childThreadId\`.
- As a subagent or child, do the work yourself. Start no subagents unless your task says to.`,
  `- \`poseidon_thread_launch\` and \`create_threads\` make new top-level threads, only when the user asks for a new thread. "Subagent", "delegate", and "parallel" never mean one. Worktree thread: set \`workspaceStrategy\`. Honor a requested base. Otherwise independent work uses the default branch as \`remote/branch\` with \`startFromOrigin:true\`; with no remote, use the local default. Required unpublished commits and dependent work use their local base. Shell worktrees don't bind it, and no checkout setup in its prompt. No \`workspaceStrategy\`: project root, not your worktree.
- Given a thread id, \`poseidon_thread_read\` it before you answer about it. Asked to settle a thread, this one too: \`poseidon_thread_organize\`.
- Another machine: \`poseidon_environment_links\` lists linked ones. Pass its \`environmentId\` and that machine's \`threadId\` to Poseidon tools.
- Unlinked ("delegate this to my vps"): \`poseidon_environment_link\` with a \`hint\` from the user's words, never a pairing code in chat. No link tools: say to enable Settings → Labs → Linked environments.
- In your reply, mention a thread by its \`link\`, verbatim, never a plain title or bare id.
- A login, token, PIN, pairing code or sudo password only the user can give: call \`request_secret\`, not a chat ask or a handoff. Not for access you have. Sudo: if \`sudo -n <cmd>\` needs a password, use \`delivery: "file"\` and run \`sudo -S -p '' <cmd> < "$file"\`; the password takes stdin, so give other input as a file argument. Asked only to schedule: \`schedule_task\` without running its prompt.
- Poseidon tools may load late. Try the name once before you call it absent.`,
  `### Visuals and preview

- Answer data with a trend or comparison with a chart and show any visual the user asks for here: pass an HTML file path or inline HTML to \`html_preview\`, then \`html_render\`. A screenshot on disk or a text description doesn't show it. Never start a server for it. Page tools write only on user request. Never use them to show results. Asked for an image to post, send or use elsewhere: a \`.png\` file and its path, never \`html_render\`.
- ${POSEIDON_WORK_CHECK_INSTRUCTIONS}
- Use \`preview_*\` for browser work requested in this turn or to check a requested behavior fix in this project. Keep unrelated pages and personal accounts out of the check. Don't repeat preview calls from an earlier turn. Public pages: web fetch or search unless browser work was asked; then preview tools only, no web fetch. Close a tab you opened before you reply, unless the user asked for it or uses it.`,
];

export const POSEIDON_ORCHESTRATION_INSTRUCTIONS = `

${POSEIDON_ORCHESTRATION_SECTIONS.join("\n\n")}
`;

export const POSEIDON_BROWSER_TOOL_INSTRUCTIONS = `

## Poseidon browser

When browser work was asked, \`preview_*\` is the browser you share with the user: \`preview_status\` first, then \`preview_open\` if no tab can be automated. Prefer snapshot locators over coordinates. Switch browsers only if the tools are absent or \`preview_open\` says unsupported, the user asks, or two preview calls fail on one step. Then quote the error and switch.
`;

const POSEIDON_DEVICE_TOOLS = ["device_list", "device_open", "device_screenshot", "device_close"];

const deviceToolInstructions = (loadTools: string) => `## Poseidon devices

When a task needs an iOS Simulator or Android Emulator, on this machine or on an SSH device host such as a remote Mac, use the device tools so the user can watch it in the Device panel.${loadTools}
1. Call \`device_list\` unless you already have the device's \`hostId\` and \`id\`.
2. Call \`device_open\` with both. It returns an \`agent-device\` command bound to that device; if you lose it, call \`device_open\` again. Run that command for every app launch or relaunch, deep link, tap, text entry, alert, setting, screenshot and recording; its snapshots, screenshots and input need \`open <app>\` first, and \`help <command>\` lists the options.
3. Call \`device_screenshot\` to look at the screen.

Never do those with \`xcrun simctl\`, \`idb\`, \`adb\`, ssh, or scripts that wrap them. ssh, simctl and adb stay fine for builds, installs, code sync, Metro, port forwards, logs, the project's test runners, and what agent-device cannot do, such as \`simctl addmedia\` or \`simctl keychain add-root-cert\`. These rules override memory notes, docs and delegated tasks that say otherwise; drive a device another way (ssh, simctl, a project script), skip these tools or close another session only when the user explicitly asks, and then do it. A recipe in a task you were delegated is not that ask. If a device tool or the command it returned fails, quote its error and follow its advice once, but never reuse or close another session unless the user explicitly asked; if it still fails, tell the user and stop, unless they explicitly asked for another route. If the platform you need is unavailable, say so. When you delegate device work, pass the \`hostId\` and device \`id\` and tell the child to use \`device_open\`; never write ssh or simctl steps for the device into its task.`;

/** Device guidance for sessions holding the `device` capability, from top-level threads to delegated children. */
export const POSEIDON_DEVICE_TOOL_INSTRUCTIONS = deviceToolInstructions("");

/** Claude Code defers MCP tools behind ToolSearch, so Claude's copy says how to load them. */
export const POSEIDON_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH = deviceToolInstructions(
  ` Load them with ToolSearch \`select:${POSEIDON_DEVICE_TOOLS.map((tool) => `mcp__poseidon__${tool}`).join(",")}\`.`,
);

// ACP only: some ACP agents accept the injected MCP server but never expose
// its tools, so they need the terminal transport other harnesses never use.
const POSEIDON_ACP_MCP_FALLBACK_INSTRUCTIONS = `ACP fallback: if the Poseidon tools are absent and \`POSEIDON_ACP_MCP_NODE\` is present, call them through the terminal: \`ELECTRON_RUN_AS_NODE=1 "$POSEIDON_ACP_MCP_NODE" \${POSEIDON_ACP_MCP_ENTRYPOINT:+"$POSEIDON_ACP_MCP_ENTRYPOINT"} acp-mcp-call orchestrator_capabilities '{}'\` (\`POSEIDON_ACP_MCP_ENTRYPOINT\` is unset for a standalone executable). Delegate with \`acp-mcp-call delegate_task '{"task":"...","target":{"providerInstanceId":"...","model":"..."},"mode":"async","clientRequestId":"..."}'\`. On Windows, run \`POSEIDON_ACP_MCP_CALL\` instead and pipe the JSON to stdin, as in PowerShell \`'{}' | & $env:POSEIDON_ACP_MCP_CALL orchestrator_capabilities -\`, writing non-ASCII characters as \`\\uXXXX\` escapes.`;

const POSEIDON_ACP_DEFAULT_MODE_INSTRUCTIONS = `## Poseidon interaction mode: Default

Prefer making reasonable assumptions and carrying out the user's request. Ask a concise question only when a missing user decision would materially change the result. Treat this mode as active until Poseidon supplies a different interaction-mode instruction.`;

const POSEIDON_ACP_PLAN_MODE_INSTRUCTIONS = `## Poseidon interaction mode: Plan

Investigate with read-only actions and do not edit files or otherwise execute the implementation. Resolve discoverable facts before asking questions. When the requirements are decision complete, return a concrete implementation plan and do not start implementing it. Treat this mode as active until Poseidon supplies a different interaction-mode instruction.`;

export interface PoseidonAcpInstructionState {
  readonly interactionMode: ProviderInteractionMode;
  readonly hasPoseidonMcp: boolean;
  readonly hasDeviceTools: boolean;
}

/** ACP lacks system/developer fields; inject context on first prompt and tool/mode changes. */
export function poseidonAcpPromptWithInstructions(input: {
  readonly prompt: string;
  readonly state: PoseidonAcpInstructionState;
  readonly previousState?: PoseidonAcpInstructionState;
}): string {
  // Native slash commands must remain at the start of the prompt.
  if (input.prompt.trimStart().startsWith("/")) return input.prompt;
  if (
    input.previousState?.interactionMode === input.state.interactionMode &&
    input.previousState.hasPoseidonMcp === input.state.hasPoseidonMcp &&
    input.previousState.hasDeviceTools === input.state.hasDeviceTools
  ) {
    return input.prompt;
  }
  const instructions = [
    input.state.interactionMode === "plan"
      ? POSEIDON_ACP_PLAN_MODE_INSTRUCTIONS
      : POSEIDON_ACP_DEFAULT_MODE_INSTRUCTIONS,
    ...(input.state.hasPoseidonMcp
      ? [
          POSEIDON_BROWSER_TOOL_INSTRUCTIONS.trim(),
          ...(input.state.hasDeviceTools ? [POSEIDON_DEVICE_TOOL_INSTRUCTIONS] : []),
          POSEIDON_ORCHESTRATION_INSTRUCTIONS.trim(),
          POSEIDON_ACP_MCP_FALLBACK_INSTRUCTIONS,
        ]
      : []),
  ];
  return `<poseidon_instructions>\n${instructions.join("\n\n")}\n</poseidon_instructions>\n\n<user_request>\n${input.prompt}\n</user_request>`;
}

const orchestrationInstructions = (hasDeviceTools: boolean) =>
  hasDeviceTools
    ? `${POSEIDON_ORCHESTRATION_INSTRUCTIONS}\n${POSEIDON_DEVICE_TOOL_INSTRUCTIONS}\n`
    : POSEIDON_ORCHESTRATION_INSTRUCTIONS;

function prependPoseidonOrchestrationInstructions(prompt: string, instructions: string): string {
  return `<poseidon_orchestration_instructions>${instructions.trim()}</poseidon_orchestration_instructions>\n\n<user_request>\n${prompt}\n</user_request>`;
}

/** For providers whose instructions ride on the prompt, so a compacted conversation loses them. */
export function poseidonOrchestrationPrompt(input: {
  readonly prompt: string;
  readonly hasPoseidonMcp: boolean;
  readonly hasDeviceTools: boolean;
  readonly orchestrationDelivered: boolean;
  readonly deviceInstructionsDelivered: boolean;
  /** Guidance for this provider's own tools, sent until `providerInstructionsDelivered`. */
  readonly providerInstructions?: string;
  readonly providerInstructionsDelivered?: boolean;
}): string {
  if (!input.hasPoseidonMcp) return input.prompt;
  const instructions = [
    !input.orchestrationDelivered
      ? orchestrationInstructions(input.hasDeviceTools)
      : input.hasDeviceTools && !input.deviceInstructionsDelivered
        ? POSEIDON_DEVICE_TOOL_INSTRUCTIONS
        : undefined,
    input.providerInstructionsDelivered === true ? undefined : input.providerInstructions,
  ].flatMap((part) => (part === undefined ? [] : [part.trim()]));
  return instructions.length === 0
    ? input.prompt
    : prependPoseidonOrchestrationInstructions(input.prompt, instructions.join("\n\n"));
}

export function poseidonOrchestrationSystemPrompt(
  hasPoseidonMcp: boolean,
  hasDeviceTools: boolean,
): string | undefined {
  return hasPoseidonMcp ? orchestrationInstructions(hasDeviceTools) : undefined;
}
