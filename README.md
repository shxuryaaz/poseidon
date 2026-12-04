# Poseidon

Poseidon is a personal workspace for coding agents. The desktop app runs its own local server and gives you projects, chat sessions, Claude Code, a terminal, a browser, changes and scheduled work. The desktop, web, mobile and server sources are in this checkout.

## Download

Get `Poseidon-0.1.13-mac-arm64.zip` from the [latest release](https://github.com/shxuryaaz/poseidon/releases/latest). It runs on Apple Silicon Macs with macOS 13 or newer. Unzip it and move **Poseidon.app** to Applications.

The app is not signed with an Apple developer certificate. Before the first launch, run this once in Terminal:

```sh
xattr -dr com.apple.quarantine /Applications/Poseidon.app
```

You also need a coding agent such as Claude Code installed and signed in on that Mac.

## Open the app

Open **Poseidon.app** beside this source folder. On first launch, choose the installed agent you want to use. Claude Code handles Claude sign-in. Choose a folder or use the available import controls to bring in a project, then open a thread. Poseidon keeps its workspace under `~/.poseidon`. The app uses a separate macOS application identity.

On this Mac, the packaged app reopened a saved thread, executed a shell command, and rendered a localhost page in its built-in browser. An isolated chat also received a verified reply from the signed-in Claude Code 2.1.335 installation.

The web client can reach a running, paired Poseidon server. The mobile source supports direct pairing. A new build of the native mobile app needs your own signing setup. A hosted relay, Expo updates and automatic desktop updates use your own service configuration if you enable them. This personal build is distributed locally.

## Project memory and Run until

Open **Memory** in a project chat to see its saved decisions, referenced files and notes. Select a dot to follow its connections or jump to its source. A note’s first line is its title. Type `[[Note title]]` in another note to connect them.

Tell a chat “Use the old logo,” then later say “Actually, use the new logo.” The next chat in this project gets the new choice automatically. Both messages stay linked in Memory. A helper you start in a private project chat gets relevant decisions when it starts. If a Claude or Codex helper is already working, Poseidon also passes a clear correction to its current turn. Other projects and shared chats keep their own boundaries.

Say “Use gold for this mockup only” to keep that choice in the current chat. You can also give desktop, mobile, light mode and dark mode their own choices.

Ask for a fix in a regular project chat. Poseidon looks for a matching test result or an observed action in its browser. For example, it can check whether a saved note is still there after refreshing. Open **Check passed** below the reply to see what ran. If the agent finishes without a check, Poseidon can try once more. **Couldn’t verify** means the result still needs checking. You can also ask to just discuss a change.

For repeat work, open **Settings → Scheduled tasks**, create a task and choose **Run until**. Describe a result you can check, such as “the playback test passes,” and choose a maximum number of attempts. The first attempt starts when you enable the task. Poseidon pauses when the reported result has a matching recorded check or the task reaches your limit.

## Build from source

Use Node 26.13.1 and pnpm 12.14.0 at this release.

```sh
pnpm install --frozen-lockfile
pnpm exec vp run build:desktop
```

For a source checkout, start the built server with `node apps/server/dist/bin.mjs`. To package the desktop app on an Apple Silicon Mac, run the following with Xcode, Rust, and the local `vp` command available on PATH.

```sh
PATH="$PWD/node_modules/.bin:$PATH" node scripts/build-desktop-artifact.ts --platform mac --arch arm64 --target dir --output-dir ./release
```

See the [engineering guides](docs/README.md) and [software notices](LICENSE) for more detail.

## Author

Poseidon is built by [Shaurya Singh](https://github.com/shxuryaaz). It is released under the MIT License.
