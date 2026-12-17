#!/usr/bin/env bash
# Local Arch Linux dependency for Espressif's prebuilt QEMU.
set -euo pipefail
cd "$(dirname "$0")/.."
file=libslirp-4.9.7-1-x86_64.pkg.tar.zst
curl -fsSL --retry 2 "https://geo.mirror.pkgbuild.com/extra/os/x86_64/$file" -o .tools/slirp.zst || curl -fsSL "https://archive.archlinux.org/packages/l/libslirp/$file" -o .tools/slirp.zst
echo 'e13d70b0a8131b97a42da7b9b592d06a1cfc11fcf3bd1c1db69320fd880b30fb  .tools/slirp.zst' | sha256sum -c -
tar --zstd -xf .tools/slirp.zst -C .tools --wildcards 'usr/lib/libslirp.so*'
