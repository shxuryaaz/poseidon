#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
tag="${RELEASE_TAG:?RELEASE_TAG is required}"
pkgrel="${PKGREL:-1}"

if [[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  pkgname='poseidon-bin'
  asset_prefix='Poseidon'
elif [[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+-nightly\.[0-9]{8}\.[0-9]+$ ]]; then
  pkgname='poseidon-nightly-bin'
  asset_prefix='Poseidon-Nightly'
else
  echo "Release $tag does not publish an AUR package."
  exit 0
fi

repo="${POSEIDON_RELEASE_REPOSITORY:-}"
if [[ ! "$repo" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*/[A-Za-z0-9_][A-Za-z0-9_.-]*$ ]]; then
  echo 'Set POSEIDON_RELEASE_REPOSITORY to the GitHub owner/repository containing your Poseidon release.' >&2
  exit 1
fi
if [[ ! "$pkgrel" =~ ^[1-9][0-9]*(\.[1-9][0-9]*)?$ ]]; then
  echo 'PKGREL must be a positive package release number.' >&2
  exit 1
fi

version="${tag#v}"
pkgver="${version//-/_}"
release_json="$(gh api "repos/$repo/releases/tags/$tag")"
work_dir="$(mktemp -d)"
trap 'rm -rf -- "$work_dir"' EXIT
recipe_edits="$work_dir/recipe.sed"
for architecture in x86_64 aarch64; do
  upstream_arch="${architecture/aarch64/arm64}"
  versioned_name="Poseidon-${version}-${upstream_arch}.AppImage"
  versionless_name="${asset_prefix}-${upstream_arch}.AppImage"
  if ! asset="$(jq -er --arg versioned "$versioned_name" \
    --arg versionless "$versionless_name" '
    [.assets[] | select(.name == $versioned or .name == $versionless)]
    | select(length == 1) | .[0] | [.name, .digest] | @tsv
  ' <<<"$release_json")"; then
    echo "Release $tag must contain exactly one of $versioned_name or $versionless_name." >&2
    exit 1
  fi
  IFS=$'\t' read -r asset_name asset_digest <<<"$asset"
  checksum="${asset_digest#sha256:}"
  if [[ ! "$checksum" =~ ^[0-9a-f]{64}$ ]]; then
    echo "Release $tag is missing the SHA-256 digest for $asset_name." >&2
    exit 1
  fi
  cat >> "$recipe_edits" <<EOF
s/^_asset_${architecture}=.*/_asset_${architecture}="$asset_name"/
s/^sha256sums_${architecture}=.*/sha256sums_${architecture}=('$checksum')/
EOF
done

gh api -H 'Accept: application/vnd.github.raw' \
  "repos/$repo/contents/LICENSE?ref=$tag" > "$work_dir/LICENSE"
license_sha256="$(sha256sum "$work_dir/LICENSE" | awk '{print $1}')"

package_dir="$repo_root/packaging/aur/$pkgname"
cd "$package_dir"
cat >> "$recipe_edits" <<EOF
s|^_release_repository=.*|_release_repository='$repo'|
s/^pkgver=.*/pkgver=$pkgver/
s/^pkgrel=.*/pkgrel=$pkgrel/
s/^sha256sums=.*/sha256sums=('$license_sha256')/
EOF
sed -E -f "$recipe_edits" PKGBUILD > "$work_dir/PKGBUILD"
cp "$work_dir/PKGBUILD" PKGBUILD

run_as_builder() {
  if [[ "$(id -u)" == 0 ]]; then
    runuser -u builder -- "$@"
  else
    "$@"
  fi
}

if [[ "$(id -u)" == 0 ]]; then
  chown -R builder:builder "$package_dir"
fi
run_as_builder namcap PKGBUILD
run_as_builder makepkg --printsrcinfo > .SRCINFO
run_as_builder makepkg --syncdeps --cleanbuild --clean --noconfirm
run_as_builder namcap "$(run_as_builder makepkg --packagelist)"

if [[ -z "${AUR_SSH_PRIVATE_KEY:-}" ]]; then
  echo 'AUR_SSH_PRIVATE_KEY is not set; build complete, skipping publish.'
  exit 0
fi

key_file="$work_dir/id_ed25519"
known_hosts_file="$work_dir/known_hosts"
aur_dir="$work_dir/$pkgname"
printf '%s\n' "$AUR_SSH_PRIVATE_KEY" > "$key_file"
chmod 600 "$key_file"
printf '%s\n' \
  'aur.archlinux.org ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEuBKrPzbawxA/k2g6NcyV5jmqwJ2s+zpgZGZ7tpLIcN' \
  > "$known_hosts_file"
export GIT_SSH_COMMAND="ssh -i $key_file -o IdentitiesOnly=yes -o UserKnownHostsFile=$known_hosts_file -o StrictHostKeyChecking=yes"

git clone "ssh://aur@aur.archlinux.org/$pkgname.git" "$aur_dir"
cp PKGBUILD .SRCINFO "$aur_dir/"
cd "$aur_dir"
git rm --ignore-unmatch LICENSE .upstream-commit poseidon-icon.png
git config user.name 'poseidon-ci'
git config user.email 'poseidon-ci@users.noreply.github.com'
git add -A

if git diff --cached --quiet; then
  echo 'AUR package is already up to date.'
  exit 0
fi

git commit -m "$pkgname: update to $pkgver-$pkgrel"
git push origin HEAD:master
