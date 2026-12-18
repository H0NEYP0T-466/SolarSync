// SolarSync LED demonstration. Standalone sample inputs, no network needed.
#include <Arduino.h>
using Word = unsigned int;
static void control(const Word *input);
constexpr Word channels = 7;
const int outputs[] = {4,5,6,7,15,16,17};
// Decision logic from controller/src/main.cpp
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
  for (int i=0; i<7; ++i) digitalWrite(outputs[i], (mask >> i) & 1);
  Serial.printf("%s | PV %u W | Served %u W | Grid %u W | Battery out %u W | Charge %u W | Mask %u\n",
                source, solar, load, grid, discharge, charge, mask);
}

void setup() {
  Serial.begin(115200);
  for (int pin : outputs) pinMode(pin, OUTPUT);
}

void loop() {
  // PV, flags, TV, iron, AC, custom. Fridge, fans and lights always requested.
  static const Word cases[][6] = {
    {1732,7,100,0,1500,0}, // Hybrid
    {520,7,100,1000,1500,100}, // WAPDA
    {520,6,100,0,1500,0}, // Grid down, AC disconnected
    {0,6,0,0,0,0}, // Battery
    {0,4,0,0,0,0}, // Sensor failure with grid down
    {2200,7,100,1000,0,200} // Solar
  };
  static Word seq = 0;
  const Word *c = cases[seq % 6];
  Word frame[] = {++seq,c[0],2400000,20,c[1],3500,150,150,60,c[2],c[3],c[4],c[5],0,1,0,2,2,2,3};
  control(frame);
  delay(5000);
}
