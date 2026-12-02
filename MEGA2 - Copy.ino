
/*
=========================================================
 SMART POLE - ARDUINO MEGA 2560
 Dual Control:
 1. Dashboard through Node.js USB Serial Bridge
 2. Direct Arduino IDE Serial Monitor

 Device ID: POLE-001
 Serial Baud: 115200

 Sensors:
 ZMPT101B  -> A0
 ACS712    -> A1
 Relay     -> D7
 DS18B20   -> D22
 LCD SDA   -> D20
 LCD SCL   -> D21
=========================================================
*/

#include <ArduinoJson.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <math.h>
#include <string.h>


#define DEVICE_ID "POLE-001"
#define FIRMWARE_VERSION "1.1.0"

#define VOLTAGE_PIN A0
#define CURRENT_PIN A1
#define RELAY_PIN 7
#define TEMP_PIN 22

#define RELAY_ON LOW
#define RELAY_OFF HIGH

#define SERIAL_BAUD 115200


const float ADC_REFERENCE = 5.0;
const float ADC_MAX_VALUE = 1023.0;

const float ACS712_SENSITIVITY = 0.100;

// Must be calibrated against a reliable true-RMS meter.
float voltageCalibration = 500.0;

float currentOffset = 2.5;

const int VOLTAGE_SAMPLES = 500;
const int CURRENT_SAMPLES = 500;

const unsigned long TELEMETRY_INTERVAL = 2000;



LiquidCrystal_I2C lcd(0x27, 16, 2);

OneWire oneWire(TEMP_PIN);
DallasTemperature temperatureSensor(&oneWire);



bool relayState = false;

float voltageValue = 0;
float currentValue = 0;
float powerValue = 0;
float temperatureValue = -127;

String lcdText = "SMART POLE";

unsigned long lastTelemetryTime = 0;

String serialInput = "";


void sendJson(JsonDocument &doc) {
  serializeJson(doc, Serial);
  Serial.println();
}


void calibrateCurrent() {

  const int samples = 1000;

  float totalVoltage = 0;

  for (int i = 0; i < samples; i++) {

    int raw = analogRead(CURRENT_PIN);

    float sensorVoltage =
      raw * ADC_REFERENCE / ADC_MAX_VALUE;

    totalVoltage += sensorVoltage;

    delayMicroseconds(200);
  }

  currentOffset = totalVoltage / samples;
}



float readVoltage() {

  float sum = 0;
  float sumSquares = 0;

  for (int i = 0; i < VOLTAGE_SAMPLES; i++) {

    float sample = analogRead(VOLTAGE_PIN);

    sum += sample;
    sumSquares += sample * sample;

    delayMicroseconds(200);
  }

  float mean = sum / VOLTAGE_SAMPLES;

  float variance =
    (sumSquares / VOLTAGE_SAMPLES) - mean * mean;

  if (variance < 0) variance = 0;

  float adcRms = sqrt(variance);

  float sensorRms =
    adcRms * ADC_REFERENCE / ADC_MAX_VALUE;

  return sensorRms * voltageCalibration;
}


float readCurrent() {

  float sum = 0;
  float sumSquares = 0;

  for (int i = 0; i < CURRENT_SAMPLES; i++) {

    float sample = analogRead(CURRENT_PIN);

    sum += sample;
    sumSquares += sample * sample;

    delayMicroseconds(200);
  }

  float mean = sum / CURRENT_SAMPLES;

  float variance =
    (sumSquares / CURRENT_SAMPLES) - mean * mean;

  if (variance < 0) variance = 0;

  float adcRms = sqrt(variance);

  float sensorRms =
    adcRms * ADC_REFERENCE / ADC_MAX_VALUE;

  float current =
    sensorRms / ACS712_SENSITIVITY;

  if (current < 0.08) {
    current = 0;
  }

  return current;
}


float readTemperature() {

  temperatureSensor.requestTemperatures();

  float temperature =
    temperatureSensor.getTempCByIndex(0);

  if (temperature == DEVICE_DISCONNECTED_C) {
    return -127;
  }

  return temperature;
}


void setRelay(bool state) {

  relayState = state;

  digitalWrite(
    RELAY_PIN,
    state ? RELAY_ON : RELAY_OFF
  );

  updateLCD();
}


void displayLCDText(String message) {

  lcdText = message;

  lcd.clear();

  lcd.setCursor(0, 0);
  lcd.print(lcdText.substring(0, 16));

  lcd.setCursor(0, 1);
  lcd.print("SMART POLE");
}


void updateLCD() {

  lcd.setCursor(0, 0);

  lcd.print("V:");
  lcd.print(voltageValue, 1);
  lcd.print(" I:");
  lcd.print(currentValue, 2);
  lcd.print("   ");

  lcd.setCursor(0, 1);

  lcd.print("T:");

  if (temperatureValue > -100) {
    lcd.print(temperatureValue, 1);
  } else {
    lcd.print("ERR");
  }

  lcd.print(" R:");
  lcd.print(relayState ? "ON " : "OFF");
  lcd.print("   ");
}


void sendCommandAck(
  const char* cmdId,
  const char* result,
  const char* detail = nullptr
) {

  StaticJsonDocument<192> ack;

  ack["type"] = "command_ack";
  ack["cmd_id"] = cmdId;
  ack["result"] = result;

  if (detail != nullptr) {
    ack["detail"] = detail;
  }

  sendJson(ack);
}


void printStatus() {

  Serial.println("LOCAL_STATUS");

  Serial.print("Relay: ");
  Serial.println(relayState ? "ON" : "OFF");

  Serial.print("Voltage: ");
  Serial.println(voltageValue);

  Serial.print("Current: ");
  Serial.println(currentValue);

  Serial.print("Temperature: ");
  Serial.println(temperatureValue);

  Serial.println("-------------------");
}


void printHelp() {

  Serial.println("SMART POLE COMMANDS");

  Serial.println("ON              - Relay ON");
  Serial.println("OFF             - Relay OFF");
  Serial.println("STATUS          - Show status");
  Serial.println("LCD:HELLO       - Display HELLO");
  Serial.println("LCD:SMART POLE  - Display SMART POLE");
  Serial.println("HELP            - Show commands");
}



void handleJsonCommand(String input) {

  StaticJsonDocument<512> doc;

  DeserializationError error =
    deserializeJson(doc, input);

  if (error) {
    sendCommandAck("", "error", "Invalid JSON");
    return;
  }

  const char* cmdId = doc["cmd_id"] | "";

  // RELAY COMMAND

  if (doc["state"].is<bool>()) {

    bool state = doc["state"].as<bool>();

    setRelay(state);

    sendCommandAck(cmdId, "ok");

    return;
  }


  const char* mode = doc["mode"] | "";

  if (strcmp(mode, "text") == 0) {

    const char* message = doc["text"] | "";

    displayLCDText(String(message));

    sendCommandAck(cmdId, "ok");

    return;
  }

  sendCommandAck(
    cmdId,
    "error",
    "Unsupported command"
  );
}


void handleLocalCommand(String command) {

  command.trim();
  command.toUpperCase();

  if (command == "ON") {

    setRelay(true);

    Serial.println("LOCAL_COMMAND: RELAY ON");
  }

  else if (command == "OFF") {

    setRelay(false);

    Serial.println("LOCAL_COMMAND: RELAY OFF");
  }

  else if (command == "STATUS") {

    printStatus();
  }

  else if (command == "HELP") {

    printHelp();
  }

  else if (command.startsWith("LCD:")) {

    String message = command.substring(4);

    displayLCDText(message);

    Serial.println("LOCAL_COMMAND: LCD UPDATED");
  }

  else {

    Serial.println("Unknown command. Type HELP");
  }
}


void receiveSerialCommands() {

  while (Serial.available() > 0) {

    char character = Serial.read();

    if (character == '\n') {

      serialInput.trim();

      if (serialInput.length() > 0) {

        
        if (serialInput.startsWith("{")) {

          handleJsonCommand(serialInput);
        }

      
        else {

          handleLocalCommand(serialInput);
        }
      }

      serialInput = "";
    }

    else if (character != '\r') {

      if (serialInput.length() < 500) {

        serialInput += character;
      }

      else {

        serialInput = "";
      }
    }
  }
}



void sendTelemetry() {

  voltageValue = readVoltage();

  currentValue = readCurrent();

  temperatureValue = readTemperature();

  powerValue = voltageValue * currentValue;

  updateLCD();

  StaticJsonDocument<512> telemetry;

  telemetry["voltage_v"] = voltageValue;
  telemetry["current_a"] = currentValue;
  telemetry["power_w"] = powerValue;
  telemetry["temperature_c"] = temperatureValue;

  telemetry["relay"] = relayState;

  telemetry["lcd_text"] = lcdText;

  JsonArray errors =
    telemetry.createNestedArray("sensor_errors");

  if (temperatureValue <= -100) {
    errors.add("DS18B20_DISCONNECTED");
  }

  if (voltageValue < 1.0) {
    errors.add("VOLTAGE_SENSOR_LOW");
  }

  telemetry["rssi"] = nullptr;
  telemetry["fw"] = FIRMWARE_VERSION;

  sendJson(telemetry);
}


void setup() {

  pinMode(RELAY_PIN, OUTPUT);

  digitalWrite(RELAY_PIN, RELAY_OFF);

  relayState = false;

  Serial.begin(SERIAL_BAUD);

  Wire.begin();

  lcd.init();
  lcd.backlight();

  lcd.clear();

  lcd.setCursor(0, 0);
  lcd.print("SMART POLE");

  lcd.setCursor(0, 1);
  lcd.print("Starting...");

  temperatureSensor.begin();
  temperatureSensor.setResolution(10);

  calibrateCurrent();

  lcd.clear();

  lcd.print("SMART POLE");

  lcd.setCursor(0, 1);
  lcd.print("Ready");

  delay(1000);
}



void loop() {

  
  receiveSerialCommands();

  
  unsigned long now = millis();

  if (now - lastTelemetryTime >= TELEMETRY_INTERVAL) {

    lastTelemetryTime = now;

    sendTelemetry();
  }
}
