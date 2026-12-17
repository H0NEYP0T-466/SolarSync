#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
.tools/s3/bin/xtensa-esp32s3-elf-g++ -Os -Wall -Wextra -Werror -mtext-section-literals \
  -nostdlib -ffreestanding -fno-exceptions -fno-rtti -Tcontroller/esp32s3.ld \
  controller/src/start.S controller/src/main.cpp -o .tools/controller.elf
.tools/s3/bin/xtensa-esp32s3-elf-size .tools/controller.elf
