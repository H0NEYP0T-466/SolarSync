// ESP32-S3 firmware, loaded into IRAM by Espressif QEMU.
// UART0 is the only link to the house. Nothing here relies on host libraries.
using Word = unsigned int;
static_assert(sizeof(Word) == 4, "32-bit UART registers required");
static volatile Word *const uart = reinterpret_cast<volatile Word *>(0x60000000);
constexpr Word channels = 7;  // fridge, fans, lights, TV, iron, AC, custom

static void writeText(const char *s) {
  while (*s) uart[0] = *s++;
}

static void writeNumber(Word n) {
  char digits[10];
  Word i = 0;
  do {
    digits[i++] = '0' + n % 10;
    n /= 10;
  } while (n);
  while (i) uart[0] = digits[--i];
  uart[0] = ' ';
}

// Input: sequence PV_W energy_mWh reserve_pct flags limit_W loads[7] priorities[7]
// flags: bit 0 grid present, bit 1 sensor valid, bit 2 storage connected.
static void control(const Word *input) {
  const Word flags = input[4];
  const bool gridUp = flags & 1;
  const bool sensor = flags & 2;
  const bool storage = sensor && (flags & 4);
  const Word solar = sensor ? input[1] : 0;
  const Word energy = input[2];
  const Word reserve = input[3] * 40000;
  const Word *loads = input + 6;
  const Word *priority = loads + channels;
  constexpr Word capacity = 4000000; // 4 kWh in mWh
  constexpr Word inverter = 1000;
  // 95% efficiency per direction, one simulated minute per measurement.
  Word available = storage && energy > reserve ? (energy - reserve) * 57 / 1000 : 0;
  if (available > inverter) available = inverter;
  Word budget = input[5];
  if (!gridUp && solar + available < budget) budget = solar + available;

  Word load = 0, mask = 0, requested = 0;
  for (Word level = 0; level <= 3; ++level) {
    for (Word i = 0; i < channels; ++i) {
      if (priority[i] != level || !loads[i]) continue;
      requested += loads[i];
      if (load + loads[i] <= budget) {
        load += loads[i];
        mask |= 1U << i;
      }
    }
  }

  Word grid = 0, discharge = 0, charge = 0;
  const char *source;
  if (!load) {
    source = requested ? "Blackout" : "Idle";
  } else if (solar >= load) {
    source = "Solar";
  } else if (solar + available >= load) {
    discharge = load - solar;
    source = solar ? "Hybrid" : "Battery";
  } else {
    grid = load;
    source = "WAPDA";
  }
  
  if (storage && solar > load && energy < capacity) {
    charge = solar - load;
    Word room = (capacity - energy) * 60 / 950;
    if (charge > room) charge = room;
    if (charge > inverter) charge = inverter;
  }
  writeText("OUT ");
  writeNumber(input[0]);
  writeNumber(mask);
  writeNumber(load);
  writeNumber(grid);
  writeNumber(discharge);
  writeNumber(charge);
  writeText(source);
  uart[0] = '\n';
}

extern "C" void run() {
  constexpr Word count = 6 + channels * 2;
  Word input[count], index = 0, n = 0;
  bool digits = false, invalid = false;
  writeText("READY SolarSync/1 ESP32-S3\n");
  for (;;) {
    // UART_STATUS.RXFIFO_CNT, then UART_FIFO.
    if (!(uart[0x1c / 4] & 0x3ff)) continue;
    const Word c = uart[0] & 255;
    if (c >= '0' && c <= '9') {
      if (n > 99999999) invalid = true;
      n = n * 10 + c - '0';
      digits = true;
      continue;
    }
    if (c != ' ' && c != '\n') invalid = true;
    if (digits && index < count) input[index++] = n;
    else invalid = true;
    n = 0;
    digits = false;
    if (c == '\n') {
      if (!invalid && index == count) control(input);
      else writeText("ERR frame\n");
      index = 0;
      invalid = false;
    }
  }
}
