# Running Poseidon in the background

Run Poseidon as a background user service on Linux, macOS, or Windows so your host stays reachable without keeping a terminal open.

## Manage the service

Install the `poseidon` CLI first ([Command line](./install.md#command-line)), then run these commands on the host machine:

| Task                                    | Command                                                               |
| --------------------------------------- | --------------------------------------------------------------------- |
| Set up access from other devices        | `poseidon up`                                                         |
| Check how other devices reach it        | `poseidon status`                                                     |
| Install and start (or repair)           | `poseidon service install`                                            |
| Check status and log path               | `poseidon service status`                                             |
| Update to a newer release               | `poseidon update`                                                     |
| Restart                                 | `poseidon service restart`                                            |
| Stop and remove from startup            | `poseidon service uninstall`                                          |
| Remove service, launcher, and downloads | `poseidon uninstall` (keeps `~/.poseidon/userdata` and `service.env`) |

- Pairing codes are never written to logs; run `poseidon pair` or `poseidon up` on the host to connect a device.
- `poseidon update` asks before restarting (pass `--yes` in scripts). Pin a version with `poseidon update 0.0.42`, switch tracks with `--channel nightly`, or downgrade with `--allow-downgrade`.

## Local network access

New services bind to localhost only. Run `poseidon up --lan` (sets `POSEIDON_LAN=true` in `service.env`) to listen on LAN and Tailscale addresses for direct desktop/mobile connections, or `poseidon up --no-lan` to disable it. Anyone on that network can reach the port (gated by pairing). `POSEIDON_HOST` overrides `POSEIDON_LAN`. The hosted client always uses Poseidon Connect.

## Configure the service environment

Add `KEY=VALUE` entries to `service.env` in your Poseidon home directory (`~/.poseidon/service.env` by default). Values are literal (quote spaces or `#`; no shell expansion) and survive installs and updates.

```dotenv
POSEIDON_PORT=3773
POSEIDON_HOST=127.0.0.1
```

- `PATH`, `POSEIDON_HOME`, `POSEIDON_BOOT_SERVICE_UNIT`, and `POSEIDON_SERVICE_LAUNCHER_CONTEXT` cannot be overridden here.
- Run `poseidon service restart` after editing (and `chmod 600 ~/.poseidon/service.env` if it holds secrets).

## Platform support

- **Linux**: Requires systemd user services with lingering enabled so Poseidon starts at boot and survives logout.
- **macOS**: Starts at login, stops at logout. Keep the Mac logged in and awake for unattended access. If agents can't read Desktop/Documents/Downloads, grant Full Disk Access to the `poseidon` path in `~/Library/LaunchAgents/com.poseidon.poseidon.service.plist`.
- **Windows**: Runs windowless via Task Scheduler (`poseidon-<domain>-<user>`) while signed in and auto-restarts on exit. Lock the screen instead of signing out for unattended access.

> Note: Signing out of Poseidon Connect does not stop or uninstall the background service.

## Keep the server responsive under memory pressure (Linux)

On Linux, agents run at lower priority than the server, but heavy memory use can still trigger the OOM killer. Run as your normal user:

```sh
poseidon service protect
```

It previews system changes, asks for confirmation and `sudo`, and optionally protects Tailscale and SSH too. Run `poseidon service restart` for OOM-killer protection to take effect, or `poseidon service protect --undo` to remove it.

## Troubleshooting

Run `poseidon service status` on the host to see the log path and health checks:

| Status                                 | Fix                                                                                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `linger-disabled`                      | Run `sudo loginctl enable-linger "$(id -un)"` (or `ssh -t your-server '...'`), then retry setup as your normal user. Never run Poseidon as root. |
| `linger-unavailable`                   | Check `loginctl show-user "$(id -un)" --property=Linger` and verify `systemd-logind`.                                                            |
| `user-manager-unavailable`             | Run `systemctl --user status` in a login session to verify systemd user support.                                                                 |
| `service-disabled` / `service-stopped` | Check the log and `systemctl --user status poseidon.service`, then run `poseidon service install`.                                               |
| `restart-pending`                      | Run `poseidon service restart` to switch to the newly installed version.                                                                         |

For Poseidon Connect issues, see [Poseidon Connect troubleshooting](./poseidon-connect-troubleshooting.md).

## Reclaim database space

Poseidon automatically prunes old internal history while keeping conversations. Older databases that still hold freed space show a **Reclaim** button in **Settings → Maintenance** when at least 1 GiB is reclaimable (pauses the server/agents during repair).

For manually started servers (or CLI use), stop any hand-started server or desktop app and run:

```sh
poseidon doctor          # Interactive repair (auto-stops/restarts a background service)
poseidon doctor --dry-run
poseidon doctor --fix    # Non-interactive recommended repairs
```

- Needs free disk space of ~2× active data size (in `TMPDIR`/`/var/tmp` and beside the database). Large databases can take over an hour.
- `poseidon doctor` optionally offers to remove the legacy pre-0.1.0 `state.sqlite` backup only when all active projects and threads exist in the current database (`--fix` never deletes it automatically).
