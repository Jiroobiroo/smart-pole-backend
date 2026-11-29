/*
 * Smart Pole - Arduino Mega Code (Serial/USB Version with Real Sensors)
 * Connects to your backend via USB Serial Port
 * 
 * Hardware Requirements:
 * - Arduino Mega 2560
 * - USB Cable (Type A to Type B)
 * - Voltage Sensor Module (ZMPT101B)
 * - Current Sensor (ACS712 30A)
 * - Temperature Sensor (DHT22 or DS18B20)
 * - Relay Module (5V, 10A)
 * - Network Shield NOT needed (uses USB serial)
 * 
 * Libraries Required:
 * - ArduinoJson (install via Library Manager)
 * - DHT sensor library (by Adafruit)
 * - Adafruit Unified Sensor (dependency for DHT)
 * 
 * How it works:
 * 1. Arduino reads REAL sensors (voltage, current, temperature)
 * 2. Arduino sends JSON telemetry via Serial every 2 seconds
 * 3. PC bridge script forwards data to MQTT backend
 * 4. Arduino receives commands via Serial and controls real relay
 */

#include <ArduinoJson.h>
#include <DHT.h>

// ==================== CONFIGURATION ====================
#define POLE_ID "POLE-001"             // Change for each Arduino

// Pin definitions
#define RELAY_PIN 7                     // Relay control pin
#define VOLTAGE_SENSOR_PIN A0           // Voltage sensor analog pin
#define CURRENT_SENSOR_PIN A1           // Current sensor analog pin
#define DHT_PIN 2                       // DHT22 temperature sensor pin
#define DHT_TYPE DHT22                  // DHT22 sensor type

// Timing
#define TELEMETRY_INTERVAL 2000         // Send telemetry every 2 seconds

// Sensor calibration constants
#define VOLTAGE_SCALE 60.0              // Voltage divider scale factor
#define CURRENT_ZERO_POINT 2.5          // ACS712 voltage at 0A
#define CURRENT_SENSITIVITY 0.066       // ACS712 30A: 0.066V per amp

// Safety thresholds
#define SAFETY_TEMP_MAX 70.0
#define SAFETY_CURRENT_MAX 4.0

// ==================== GLOBAL VARIABLES ====================
DHT dht(DHT_PIN, DHT_TYPE);

unsigned long lastTelemetry = 0;
bool relayState = false;
String lcdText = "READY";
bool safetyCutoff = false;

// Sensor readings
float voltage = 0.0;
float current = 0.0;
float temperature = 0.0;
float power = 0.0;

// ==================== SETUP ====================
void setup() {
  Serial.begin(9600);
  
  // Initialize relay pin
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);
  
  // Initialize DHT sensor
  dht.begin();
  
  // Send startup message
  Serial.println(F("{\"status\":\"online\",\"pole_id\":\"" POLE_ID "\"}"));
  
  delay(2000); // Wait for sensors to stabilize
}

// ==================== MAIN LOOP ====================
void loop() {
  // Send telemetry periodically
  unsigned long now = millis();
  if (now - lastTelemetry >= TELEMETRY_INTERVAL) {
    lastTelemetry = now;
    
    readSensors();
    checkSafety();
    sendTelemetry();
  }
  
  // Check for incoming commands
  if (Serial.available() > 0) {
    String command = Serial.readStringUntil('\n');
    command.trim();
    if (command.length() > 0) {
      handleCommand(command);
    }
  }
}

// ==================== READ REAL SENSORS ====================
void readSensors() {
  // Read voltage sensor (ZMPT101B)
  // Typical: AC voltage sensor outputs 0-5V proportional to AC voltage
  int voltageRaw = analogRead(VOLTAGE_SENSOR_PIN);
  voltage = (voltageRaw / 1023.0) * 5.0 * VOLTAGE_SCALE;
  
  // Clamp to reasonable range
  if (voltage < 0 || voltage > 300) {
    voltage = 0; // Sensor error
  }
  
  // Read current sensor (ACS712)
  // ACS712 30A: 2.5V at 0A, 0.066V per amp
  int currentRaw = analogRead(CURRENT_SENSOR_PIN);
  float currentVoltage = (currentRaw / 1023.0) * 5.0;
  current = abs((currentVoltage - CURRENT_ZERO_POINT) / CURRENT_SENSITIVITY);
  
  // Filter noise (< 50mA = 0A)
  if (current < 0.05) {
    current = 0.0;
  }
  
  // Read temperature sensor (DHT22)
  temperature = dht.readTemperature();
  
  // Check for DHT read error
  if (isnan(temperature)) {
    temperature = 0.0; // Sensor error
  }
  
  // Calculate power
  power = voltage * current;
}

// ==================== SAFETY CHECK ====================
void checkSafety() {
  // Local safety cutoff (like pole firmware)
  if (temperature > SAFETY_TEMP_MAX || current > SAFETY_CURRENT_MAX) {
    if (!safetyCutoff) {
      safetyCutoff = true;
      digitalWrite(RELAY_PIN, LOW); // Force relay OFF
      relayState = false;
      
      sendLocalAlert("LOCAL_CUTOFF", "Safety threshold exceeded");
    }
  } else {
    safetyCutoff = false;
  }
}

// ==================== SEND TELEMETRY ====================
void sendTelemetry() {
  StaticJsonDocument<256> doc;
  
  doc["type"] = "telemetry";
  doc["pole_id"] = POLE_ID;
  doc["voltage_v"] = round(voltage * 10) / 10.0;
  doc["current_a"] = round(current * 100) / 100.0;
  doc["power_w"] = round(power * 10) / 10.0;
  doc["temperature_c"] = round(temperature * 10) / 10.0;
  doc["relay"] = relayState;
  doc["uptime_s"] = millis() / 1000;
  
  JsonArray errors = doc.createNestedArray("sensor_errors");
  if (temperature == 0.0 && voltage == 0.0) {
    errors.add("sensor_fault");
  }
  
  serializeJson(doc, Serial);
  Serial.println(); // End of JSON message
}

// ==================== SEND LOCAL ALERT ====================
void sendLocalAlert(const char* alertType, const char* message) {
  StaticJsonDocument<256> doc;
  
  doc["type"] = "alert";
  doc["pole_id"] = POLE_ID;
  doc["alert_type"] = alertType;
  doc["message"] = message;
  doc["value"] = (strcmp(alertType, "LOCAL_CUTOFF") == 0) ? temperature : 0;
  
  serializeJson(doc, Serial);
  Serial.println(); // End of JSON message
}

// ==================== HANDLE INCOMING COMMANDS ====================
void handleCommand(String commandJson) {
  StaticJsonDocument<256> doc;
  DeserializationError error = deserializeJson(doc, commandJson);
  
  if (error) {
    return; // Ignore malformed JSON
  }
  
  const char* cmd_type = doc["type"];
  const char* cmd_id = doc["cmd_id"];
  
  if (strcmp(cmd_type, "relay") == 0) {
    bool newState = doc["state"];
    
    // Check safety cutoff
    if (safetyCutoff && newState == true) {
      sendAck(cmd_id, "relay", "rejected", "Safety cutoff active");
      return;
    }
    
    // Execute command
    relayState = newState;
    digitalWrite(RELAY_PIN, newState ? HIGH : LOW);
    
    // Send ACK
    sendAck(cmd_id, "relay", "ok", newState ? "Relay ON" : "Relay OFF");
    
  } else if (strcmp(cmd_type, "lcd") == 0) {
    const char* mode = doc["mode"];
    
    if (strcmp(mode, "text") == 0) {
      const char* text = doc["text"];
      lcdText = String(text);
      
      // TODO: Write to actual LCD display if connected
      // lcd.clear();
      // lcd.print(text);
      
      sendAck(cmd_id, "lcd", "ok", "LCD text updated");
      
    } else if (strcmp(mode, "char") == 0) {
      const char* character = doc["char"];
      lcdText = String(character);
      sendAck(cmd_id, "lcd", "ok", "LCD char updated");
    }
  }
}

// ==================== SEND COMMAND ACK ====================
void sendAck(const char* cmd_id, const char* cmd_type, const char* result, const char* detail) {
  StaticJsonDocument<256> doc;
  
  doc["type"] = "ack";
  doc["pole_id"] = POLE_ID;
  doc["cmd_id"] = cmd_id;
  doc["cmd_type"] = cmd_type;
  doc["result"] = result;
  doc["detail"] = detail;
  
  serializeJson(doc, Serial);
  Serial.println(); // End of JSON message
}
