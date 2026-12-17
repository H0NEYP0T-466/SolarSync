/* Keep code in IRAM and constants in separate DRAM, below the stack at 0x3fce0000. */
ENTRY(_start)
SECTIONS {
 . = 0x40378000;
 .text : { *(.literal.entry) *(.text.entry) *(.literal*) *(.text*) }
 . = 0x3fc90000;
 .rodata : { *(.rodata*) }
 .data : { *(.data*) }
 .bss : { *(.bss*) }
}
