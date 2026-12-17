#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .tools
file=qemu-xtensa-softmmu-esp_develop_9.2.2_20261109-x86_64-linux-gnu.tar.xz
if [[ ! -x .tools/qemu/bin/qemu-system-xtensa ]]; then
  curl --retry 2 -fLsS "https://github.com/espressif/qemu/releases/download/esp-develop-9.2.2-20261109/$file" -o .tools/qemu.tar.xz
  echo 'fbc3bffa9fa71192847969a627a584aabe2e86d85bed4902a096ff06c2b8a815  .tools/qemu.tar.xz' | sha256sum -c -
  mkdir -p .tools/qemu
  tar -xJf .tools/qemu.tar.xz -C .tools/qemu --strip-components=1
fi
if ldd .tools/qemu/bin/qemu-system-xtensa | grep 'libslirp.*not found' >/dev/null && [[ ! -f .tools/usr/lib/libslirp.so.0 ]]; then
  scripts/slirp.sh
fi
if [[ ! -x .tools/s3/bin/xtensa-esp32s3-elf-g++ ]]; then
  name=xtensa-esp32s3-elf-gcc8_4_0-esp-2021r2-patch5-linux-amd64.tar.gz
  archive="$HOME/.arduino15/staging/packages/$name"
  if [[ ! -f "$archive" ]]; then
    archive=.tools/s3.tar.gz
    curl --retry 2 -fLsS "https://github.com/espressif/crosstool-NG/releases/download/esp-2021r2-patch5/$name" -o "$archive"
  fi
  echo "8aa17a6adf01efa5b1628c8ac578063a44d26ae9581d39486b92223a41ef262f  $archive" | sha256sum -c -
  mkdir -p .tools/s3
  tar -xzf "$archive" -C .tools/s3 --strip-components=1
fi
LD_LIBRARY_PATH="$PWD/.tools/usr/lib:${LD_LIBRARY_PATH:-}" .tools/qemu/bin/qemu-system-xtensa --version
