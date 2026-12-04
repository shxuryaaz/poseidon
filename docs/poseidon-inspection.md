# Poseidon source and package inspection

The initial personal build used the public 0.1.13 source. The original desktop application installed on this Mac embeds commit `bc0f04da94f6`. It matches the public release at `bc0f04da94f64b5e487c598761a43b4cf06b2ac9`. The fork was built from that source. [Source license](../LICENSE)

## What REA inspected

REA 6.7.0 read the original Electron archive as data. The archive was 267,576,619 bytes, with SHA-256 `1207c9c5bc39ce51c8c19d677d37fbb2d314d298360f0221b48205b7f9847a1e`. The macOS bundle declared the same archive header hash that we calculated. macOS also verified the original application's signature.

REA classified 2,412 archive entries as relevant. We first examined the package manifest, boot script, preload, and web entry page. The boot script loads the compile cache and the Electron main program, just as in the tagged source. REA identified three exposed bridge APIs with 152 members in that pass. Its evidence ID is `ev_52048c0b20da7626dc332b9c65a6d0fe5062424c9a2ef07922945b3d6549ff14`.

Two inspections selected the whole archive. With limits of 18 and 90 seconds per file, both parsed 710 JavaScript sources and visited 7,132,692 syntax nodes before reaching the time limit on a bundled PDF image decoder. The second partial evidence ID is `ev_a9b07941f7d64854a77ab4f1cb0a73d8baba0e206a846743bac71038238cf71d`. A focused inspection of the CLI, background service launcher, workflow engine and provider event logger parsed all four, visiting 128,179 syntax nodes. Its evidence ID is `ev_0a832d3838cfc52c539c112b73da4c9e9a9122126a93e4003833044f9d135019`.

Across all passes, REA recorded parse evidence for **2,324 of 2,333** distinct sources. It covered 16 of 16 desktop sources, 60 of 60 server sources, 1,026 of 1,028 browser sources, and 1,222 of 1,229 dependency sources. The nine remaining sources were the React client bundle, the generated PDF image decoder, one Cursor SDK bundle, two Statsig bundles, and four Playwright interface bundles. REA's worker reached its memory limit on the React client and its four-minute time limit on the decoder. The two largest continuation passes have evidence IDs `ev_064f266ee24d0d216407d754f474337b0be56eecc350bc1c4ea8073cdf3d6704` and `ev_9c00b0be1c7317d3c8cd21b8538f9ddbc5a01b63fd0812f1bcaaa4862a12726b`.

We independently read and hashed all 2,886 files in the archive and its companion directory. Node parsed all 2,001 `.js`, `.mjs` and `.cjs` files without executing them, and validated all 14 WebAssembly modules. REA's count of 2,333 also includes 332 TypeScript files, all of which the TypeScript parser checked without errors. A total of 2,868 files matched the archive's declared hashes. For the 18 remaining native libraries and helper programs, the shipped bytes differed from the archive metadata and each one passed a separate macOS code-signature check. These checks do not test application behavior.

## Where the features live

| When you use Poseidon             | Code behind it                                                                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open the desktop app              | [Desktop startup](../apps/desktop/src/boot.ts) and [window controls](../apps/desktop/src/main.ts)                                                                      |
| Switch between projects and chats | [Sidebar](../apps/web/src/components/Sidebar.tsx) and [chat view](../apps/web/src/components/ChatView.tsx)                                                             |
| Run Claude Code in a chat         | [Session manager](../apps/server/src/orchestration-v2/ProviderSessionManager.ts) and [Claude adapter](../apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts) |
| Run a command or open a preview   | [Thread terminal](../apps/web/src/components/ThreadTerminalDrawer.tsx) and [preview panel](../apps/web/src/components/preview/PreviewPanel.tsx)                        |
| Schedule recurring work           | [Scheduled tasks](../apps/web/src/components/settings/ScheduledTasksSettings.tsx) and [workflow engine](../apps/server/src/workflows/WorkflowEngine.ts)                |

## How the personal workspace is stored

Poseidon uses `app.poseidon.desktop`, the URL scheme `poseidon`, the CLI name `poseidon`, and the default data directory `~/.poseidon`. `POSEIDON_HOME` selects another data directory. It preserves the MIT license and uses its own application name and artwork.

## What ran in Poseidon

We opened the packaged macOS app, completed a real Claude conversation, ran a terminal command, and loaded a page in its browser. The packaged CLI reported version `0.1.13`. Across the server, contracts and client runtime, 268 targeted tests passed and one was skipped.
