#!/bin/sh
set -eu

version=8.30.0
case "$(uname -s)" in
    Darwin) platform=darwin ;;
    Linux) platform=linux ;;
    *) echo 'Gitleaks installer supports macOS and Linux.' >&2; exit 1 ;;
esac
case "$(uname -m)" in
    arm64|aarch64) architecture=arm64 ;;
    x86_64) architecture=x64 ;;
    *) echo 'Gitleaks installer supports arm64 and x86_64.' >&2; exit 1 ;;
esac

asset="gitleaks_${version}_${platform}_${architecture}.tar.gz"
base_url="https://github.com/gitleaks/gitleaks/releases/download/v${version}"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
curl -fsSL "${base_url}/${asset}" -o "$scratch/$asset"
curl -fsSL "${base_url}/gitleaks_${version}_checksums.txt" -o "$scratch/checksums.txt"
(
    cd "$scratch"
    awk -v asset="$asset" '$2 == asset { print; found = 1 } END { if (!found) exit 1 }' checksums.txt > selected.txt
    shasum -a 256 -c selected.txt
    tar -xzf "$asset" gitleaks
)
mkdir -p .tools
install -m 755 "$scratch/gitleaks" .tools/gitleaks
.tools/gitleaks version
