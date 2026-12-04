# Arch Linux packages

The stable and nightly templates package your Poseidon release's x86_64 and ARM64 AppImages. Generate them with a release that contains both architectures and a LICENSE file.

On Arch Linux, install the packaging tools and point the generator at your own GitHub repository and release tag. Replace the example values with your own.

```bash
sudo pacman -Syu --needed base-devel github-cli jq namcap
export POSEIDON_RELEASE_REPOSITORY=your-account/your-project
export RELEASE_TAG=v1.0.0
packaging/aur/scripts/release.sh
```

The generator verifies asset names and checksums, records the originating repository in the package, writes the Arch metadata, and builds locally. To publish from your GitHub Actions release workflow, set the repository variable `POSEIDON_RELEASE_REPOSITORY` and supply an `AUR_SSH_PRIVATE_KEY` for an account that maintains those AUR packages.
