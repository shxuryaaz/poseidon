# Install Poseidon

## Desktop

Open **Poseidon.app** on your Mac. Choose an installed agent on the Welcome page. For Claude, sign in through Claude Code. Choose the project folders and existing agent conversations you want to import.

## Command line

On macOS the desktop app offers to install its `poseidon` command in `~/.local/bin`. Open a fresh terminal and run `poseidon --version` to check it. To compile your own release, follow the [source build instructions](../../README.md#build-from-source).

| Task                                     | Command                 |
| ---------------------------------------- | ----------------------- |
| Open a project in the browser            | `poseidon ./my-project` |
| Run the host without launching a browser | `poseidon serve`        |
| Pair a device                            | `poseidon pair`         |
| Inspect remote access configuration      | `poseidon status`       |

## Other devices

The web and mobile clients connect to your own running Poseidon host. See [remote access](./remote-access.md) for direct pairing. Mobile source is included in the checkout and requires your own signing setup to distribute a build.

## Project memory

Open a project chat and choose **Memory**. Click a decision to see where it came from. Try saying “Use the old logo,” then “Actually, use the new logo.” Ask a new chat in the same project which logo to use. You can also give a helper the job and change the choice while it works. See the [project memory guide](../../README.md#project-memory-and-run-until).
