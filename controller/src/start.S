/* QEMU loads the ELF directly. Set the stack and enable Xtensa register windows before C++. */
.section .text.entry,"ax"
.global _start
_start:
  movi a1, 0x3fce0000
  movi a2, 0x4000f
  wsr a2, ps
  rsync
  call8 run
