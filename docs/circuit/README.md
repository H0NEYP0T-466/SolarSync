# SolarSync LED demo

Start an ESP32-S3 Arduino project in [Wokwi](https://wokwi.com/projects/new/esp32-s3). Replace the contents of diagram.json and sketch.ino with the two files here. Run the simulation and watch the serial monitor. Each case lasts five seconds and the sequence repeats.

| Case | What you see | Mask |
|---|---|---|
| Hybrid | Solar and battery run the fridge, fans, lights, TV and AC | 47 |
| WAPDA | The grid supplies all seven loads | 127 |
| Solar, grid down | The AC drops out because there is too little power | 15 |
| Battery | Only the fridge, fans and lights are requested | 7 |
| Blackout | The sensor fails while the grid is down. All LEDs go out | 0 |
| Solar | All loads except the AC are requested and supplied | 95 |

The main SolarSync lab sends readings from the house through FastAPI to the QEMU ESP32-S3 over virtual UART. The controller returns a number called a mask. Each bit tells the house whether one appliance can run.

This standalone sketch uses the same decision logic with sample readings. Each output goes through a 1 kΩ resistor to the positive LED leg. The negative legs share ground. The LEDs show which loads receive power. The serial monitor shows the source. No mains wiring is involved.
