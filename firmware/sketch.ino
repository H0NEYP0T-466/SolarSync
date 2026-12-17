/*
 * SolarSync — ESP32 sensor node
 * ============================================================================
 * LGU IoT Lab, group: Fezan 466 / Shoaib 479 / Umer 628 / Muhammad Zain 530 / Hammad Hanif 469
 *
 * Role (proposal Phase 1):
 *   two analog current channels -> power -> JSON telemetry every 1 s over MQTT
 *   two relay outputs driven by commands from solarsync/cmd
 *
 * Hardware model
 * --------------
 * A real SCT-013 clamp outputs a small AC current, converted to a biased AC
 * voltage by a burden resistor and read on an ADC pin. Wokwi cannot simulate an
 * AC clamp, so a potentiometer stands in for each channel: the wiper voltage is
 * treated as the *rectified* magnitude of the current signal. The mapping from
 * ADC counts to amps is a single per-channel calibration constant
 * (CT_AMPS_FULL_SCALE_*), which is exactly the constant you would re-tune on
 * real hardware with a clamp meter.
 *
 * Mains voltage is a configured constant here because the proposal specifies
 * two ADC channels. On real hardware a ZMPT101B on a third channel would
 * replace it; the telemetry field v_rms already carries whatever this node
 * measures, so nothing downstream changes.
 *
 * Wokwi: open this folder, it loads diagram.json automatically.
 * ============================================================================
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <time.h>

// ---------------------------------------------------------------- credentials
// Wokwi's built-in access point. On real hardware put your own SSID/PSK here.
static const char *WIFI_SSID = "Wokwi-GUEST";
static const char *WIFI_PASS = "";

static const char *MQTT_HOST = "broker.hivemq.com";
static const uint16_t MQTT_PORT = 1883;
static const char *MQTT_CLIENT_ID = "solarsync-node-466";

static const char *TOPIC_TELEMETRY = "solarsync/telemetry";
static const char *TOPIC_COMMAND = "solarsync/cmd";

// ---------------------------------------------------------------------- pins
static const uint8_t PIN_CT_SOLAR = 34;  // ADC1_CH6, input only
static const uint8_t PIN_CT_LOAD = 35;   // ADC1_CH7, input only
static const uint8_t PIN_RELAY_1 = 25;
static const uint8_t PIN_RELAY_2 = 26;

// --------------------------------------------------------------- calibration
// VERIFY: re-tune both constants against a clamp meter on real hardware.
// 30 A full scale matches an SCT-013-030 on a 3.3 V ADC rail.
static const float CT_AMPS_FULL_SCALE_SOLAR = 30.0f;
static const float CT_AMPS_FULL_SCALE_LOAD = 30.0f;

// ADC on the ESP32 is not linear at the rails; ignore the outer ~3% of the range.
static const int ADC_FLOOR = 120;
static const int ADC_CEIL = 3975;

// Mains nominal. Wokwi has no voltage channel, so this is the reference.
static const float V_RMS_NOMINAL = 220.0f;
// Voltage droops slightly under heavy load; purely cosmetic, keeps v_rms alive.
static const float V_SAG_PER_KW = 1.8f;

// --------------------------------------------------------------------- timing
static const uint32_t TELEMETRY_PERIOD_MS = 1000;
static const uint32_t WIFI_RETRY_MS = 5000;
static const uint32_t MQTT_RETRY_MS = 3000;

WiFiClient net;
PubSubClient mqtt(net);

bool relayState[2] = {false, false};
uint32_t lastTelemetry = 0;
uint32_t lastWifiAttempt = 0;
uint32_t lastMqttAttempt = 0;

// --------------------------------------------------------------- measurement
static float adcToAmps(int raw, float fullScale) {
  if (raw <= ADC_FLOOR) return 0.0f;
  if (raw > ADC_CEIL) raw = ADC_CEIL;
  float norm = (float)(raw - ADC_FLOOR) / (float)(ADC_CEIL - ADC_FLOOR);
  return norm * fullScale;
}

// Median of 9 samples kills potentiometer/ADC jitter without averaging away
// real steps in the load.
static int readAdcMedian(uint8_t pin) {
  int s[9];
  for (int i = 0; i < 9; i++) {
    s[i] = analogRead(pin);
    delayMicroseconds(200);
  }
  for (int i = 1; i < 9; i++) {
    int key = s[i];
    int j = i - 1;
    while (j >= 0 && s[j] > key) {
      s[j + 1] = s[j];
      j--;
    }
    s[j + 1] = key;
  }
  return s[4];
}

static void applyRelay(uint8_t index, bool on) {
  uint8_t pin = (index == 0) ? PIN_RELAY_1 : PIN_RELAY_2;
  // Relay modules are active-LOW on the usual blue board.
  digitalWrite(pin, on ? LOW : HIGH);
  relayState[index] = on;
}

// ------------------------------------------------------------------- command
// Payload: {"relay": 1|2, "state": true|false}
static void onCommand(char *topic, byte *payload, unsigned int length) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    Serial.printf("[cmd] bad json: %s\n", err.c_str());
    return;
  }
  int relay = doc["relay"] | 0;
  bool state = doc["state"] | false;
  if (relay != 1 && relay != 2) {
    Serial.printf("[cmd] bad relay index: %d\n", relay);
    return;
  }
  applyRelay(relay - 1, state);
  Serial.printf("[cmd] relay %d -> %s\n", relay, state ? "ON" : "OFF");
}

// ------------------------------------------------------------------ transport
static void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  uint32_t now = millis();
  // lastWifiAttempt starts at 0, and millis() is also ~0 at boot, so a plain
  // "now - last < RETRY" test would swallow the very first attempt and idle for
  // five seconds before even trying. Treat 0 as "never attempted".
  if (lastWifiAttempt != 0 && now - lastWifiAttempt < WIFI_RETRY_MS) return;
  lastWifiAttempt = now;
  Serial.printf("[wifi] connecting to %s\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

static void ensureMqtt() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (mqtt.connected()) return;
  uint32_t now = millis();
  if (lastMqttAttempt != 0 && now - lastMqttAttempt < MQTT_RETRY_MS) return;
  lastMqttAttempt = now;
  Serial.printf("[mqtt] connecting to %s:%u\n", MQTT_HOST, MQTT_PORT);
  if (mqtt.connect(MQTT_CLIENT_ID)) {
    mqtt.subscribe(TOPIC_COMMAND);
    Serial.printf("[mqtt] subscribed to %s\n", TOPIC_COMMAND);
  } else {
    Serial.printf("[mqtt] failed rc=%d\n", mqtt.state());
  }
}

// Unix ms once NTP has landed, otherwise 0 and the backend stamps the packet
// with its own clock. Must be 64-bit: epoch milliseconds overflow uint32_t
// around 1970+49 days, so a 32-bit return would publish garbage timestamps and
// silently break history ordering and cost integration.
static uint64_t epochMs() {
  time_t secs = time(nullptr);
  if (secs > 1700000000) {
    return (uint64_t)secs * 1000ULL + (uint64_t)(millis() % 1000);
  }
  return 0;
}

// ---------------------------------------------------------------- telemetry
static void publishTelemetry() {
  float ampsSolar = adcToAmps(readAdcMedian(PIN_CT_SOLAR), CT_AMPS_FULL_SCALE_SOLAR);
  float ampsLoad = adcToAmps(readAdcMedian(PIN_CT_LOAD), CT_AMPS_FULL_SCALE_LOAD);

  float solarW = V_RMS_NOMINAL * ampsSolar;
  float loadW = V_RMS_NOMINAL * ampsLoad;
  float vRms = V_RMS_NOMINAL - (loadW / 1000.0f) * V_SAG_PER_KW;
  // Source-aware arithmetic from the proposal: solar serves the load first.
  float gridW = loadW - solarW;
  if (gridW < 0.0f) gridW = 0.0f;

  JsonDocument doc;
  doc["solar_w"] = serialized(String(solarW, 1));
  doc["load_w"] = serialized(String(loadW, 1));
  doc["grid_w"] = serialized(String(gridW, 1));
  doc["v_rms"] = serialized(String(vRms, 1));
  doc["relay_1"] = relayState[0];
  doc["relay_2"] = relayState[1];
  doc["ts"] = epochMs();

  char buf[256];
  size_t n = serializeJson(doc, buf, sizeof(buf));
  // The cast is load-bearing. Without it this call silently binds to
  // publish(const char*, const char*, boolean retained) -- size_t converts to
  // bool -- so every packet goes out with the retain flag set and the broker
  // replays a stale reading to every new subscriber, on a public topic.
  if (!mqtt.publish(TOPIC_TELEMETRY, reinterpret_cast<const uint8_t *>(buf), n)) {
    Serial.println("[mqtt] publish failed");
  }
  Serial.printf("[t] solar=%.0fW load=%.0fW grid=%.0fW r1=%d r2=%d\n",
                solarW, loadW, gridW, relayState[0], relayState[1]);
}

// ---------------------------------------------------------------------- main
void setup() {
  Serial.begin(115200);

  pinMode(PIN_RELAY_1, OUTPUT);
  pinMode(PIN_RELAY_2, OUTPUT);
  applyRelay(0, false);
  applyRelay(1, false);

  // 12-bit reads over the full 3.3 V rail. The default ADC attenuation is
  // already 11 dB, so no explicit attenuation call is needed -- and skipping it
  // avoids the analogSetPinAttenuation/analogSetAttenuation churn between
  // ESP32 core 2.x and 3.x.
  analogReadResolution(12);

  ensureWifi();
  configTime(5 * 3600, 0, "pool.ntp.org", "time.google.com");  // PKT = UTC+5

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onCommand);
  mqtt.setBufferSize(512);

  Serial.println("[boot] SolarSync node up");
}

void loop() {
  ensureWifi();
  if (WiFi.status() == WL_CONNECTED) {
    ensureMqtt();
    mqtt.loop();
  }

  uint32_t now = millis();
  if (now - lastTelemetry >= TELEMETRY_PERIOD_MS) {
    lastTelemetry = now;
    if (mqtt.connected()) {
      publishTelemetry();
    } else {
      Serial.println("[t] broker down, sample dropped");
    }
  }
  delay(10);
}
