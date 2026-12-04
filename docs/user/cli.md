# CLI reference (`poseidon`)

The `poseidon` command runs and manages Poseidon servers, background services, remote access, threads, workflows, and diagnostics. Run `poseidon --help` or `poseidon <command> --help` for full flags.

See the [local installation guide](./install.md#command-line).

## Running and connecting

| Command                              | Description                                                                                                                            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `poseidon [path]` / `poseidon start` | Start a foreground server and open the web app (optionally in a project directory).                                                    |
| `poseidon serve`                     | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                           |
| `poseidon app [path]`                | Open a directory as a project/thread in the running desktop app.                                                                       |
| `poseidon up`                        | Interactive setup for remote access (Poseidon Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `poseidon connect`                   | Manage Poseidon Connect (`poseidon connect`, `status`, `login`, `logout`, `link`, `unlink`).                                           |
| `poseidon status`                    | Show how other devices can reach this host (`--json`).                                                                                 |
| `poseidon pair`                      | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                          |

## Background service and updates

| Command                                   | Description                                                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `poseidon service`                        | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `poseidon update [version]`               | Update `poseidon` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                              |
| `poseidon install` / `poseidon uninstall` | Install or remove the `poseidon` launcher and background service (keeps `~/.poseidon/userdata`).                                                    |

## Threads, projects, and workflows

| Command             | Description                                                                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `poseidon thread`   | Script threads on the host (`start`, `send`, `show`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-poseidon-thread). |
| `poseidon project`  | Manage projects on the host (e.g. `poseidon project add <path> --track <folder>`).                                                                                                                                  |
| `poseidon workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                              |

## Environments, auth, themes, and policy

| Command                | Description                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `poseidon environment` | Link or manage peer environments (`poseidon environment link <addr> --pairing-code <code> --access <mode>`, `--from <file>`).                                |
| `poseidon auth`        | Manage pairing codes, sessions, and Poseidon Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`). |
| `poseidon theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                          |
| `poseidon policy`      | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`).                    |

## Diagnostics and maintenance

| Command                  | Description                                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `poseidon doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`).                                       |
| `poseidon browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `poseidon trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `poseidon triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the Poseidon triage playbook.              |
| `poseidon feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
