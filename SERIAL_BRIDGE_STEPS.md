# 🔌 Serial Bridge Setup - Step by Step

## ✅ Prerequisites Check
- [x] Arduino Mega connected to **COM8**
- [x] Arduino code uploaded (uses 9600 baud rate)
- [x] Docker running (Backend + MongoDB + Mosquitto)
- [ ] Serial bridge packages installed
- [ ] Arduino Serial Monitor **CLOSED** (important!)

---

## 📦 Step 1: Install Serial Bridge Dependencies

Open **PowerShell** in your project folder and run:

```powershell
cd "C:\Users\DELL\OneDrive\Desktop\new smart pole backend"

npm install
```

> **Note**: `serialport`, `mqtt`, and `tsx` are already in package.json, so this will install everything needed.

---

## 🐳 Step 2: Start Docker Services

In PowerShell:

```powershell
docker compose up -d
```

This starts:
- **Backend** (port 3000)
- **MongoDB** (port 27017)
- **Mosquitto MQTT** (port 1883)

Verify they're running:

```powershell
docker compose ps
```

---

## 🔍 Step 3: Listen to MQTT Messages (Optional Test)

Open a **second PowerShell window** and run:

```powershell
docker exec -it new-smart-pole-backend-mosquitto-1 mosquitto_sub -t "smartpole/#" -v
```

> This shows all MQTT messages. Keep this open to see telemetry from Arduino.

---

## 🚀 Step 4: Run the Serial Bridge

In your **first PowerShell window** (make sure Arduino Serial Monitor is closed!):

```powershell
npx tsx scripts/runSerialBridge.ts
```

You should see:

```
═══════════════════════════════════════════════════════
  SERIAL BRIDGE (TypeScript)
═══════════════════════════════════════════════════════
  Serial Port: COM8
  Baud Rate:   9600
  MQTT Broker: mqtt://localhost:1883
  Pole ID:     POLE-001
═══════════════════════════════════════════════════════

[INFO] Connecting to MQTT broker at mqtt://localhost:1883...
[INFO] ✅ Connected to MQTT broker
[INFO] Serial port COM8 opened successfully
[INFO] Subscribed to command topic: smartpole/POLE-001/command
[INFO] 🚀 Serial bridge is running! Press Ctrl+C to stop.
```

---

## 📊 Step 5: Verify Telemetry

In your **second PowerShell window** (with mosquitto_sub running), you should see messages every 2 seconds:

```
smartpole/POLE-001/telemetry {"pole_id":"POLE-001","voltage_v":226.4,"current_a":0.82,"power_w":185.6,"temperature_c":28.5,"lamp_status":"ON","timestamp":"2024-11-28T10:30:15.000Z"}
poles/POLE-001/status online
```

---

## 🎮 Step 6: Test Commands

Send a command to turn the lamp OFF:

```powershell
docker exec -it new-smart-pole-backend-mosquitto-1 mosquitto_pub -t "smartpole/POLE-001/command" -m "{\"action\":\"LAMP_OFF\"}"
```

Send a command to turn the lamp ON:

```powershell
docker exec -it new-smart-pole-backend-mosquitto-1 mosquitto_pub -t "smartpole/POLE-001/command" -m "{\"action\":\"LAMP_ON\"}"
```

Watch the Arduino relay click and the bridge logs confirm the command was sent.

---

## 🌐 Step 7: Check Backend API

Open browser to: http://localhost:3000/api/health

You should see:
```json
{
  "status": "ok",
  "database": "ok",
  "mqtt": "connected",
  "version": "1.0.0"
}
```

Get latest readings: http://localhost:3000/api/readings?limit=10

---

## ⚠️ Troubleshooting

### "Port COM8 not found" or "Access denied"
1. Close Arduino Serial Monitor
2. Close Arduino IDE
3. Verify COM port in Device Manager (Windows)
4. Restart the serial bridge

### "Cannot connect to MQTT"
1. Check if Mosquitto is running: `docker compose ps`
2. Restart Docker services: `docker compose restart`

### "No data from Arduino"
1. Verify Arduino is powered (LED should be on)
2. Check USB cable is properly connected
3. Verify baud rate matches (9600 in both Arduino code and bridge)
4. Upload Arduino code again if needed

### "Strange characters" in MQTT messages
- Baud rate mismatch. Arduino must use `Serial.begin(9600);`

---

## 🛑 Stopping Everything

1. **Stop Serial Bridge**: Press `Ctrl+C` in the PowerShell running the bridge
2. **Stop Docker**: `docker compose down`

---

## 📝 Configuration Summary

| Component | Setting |
|-----------|---------|
| Serial Port | COM8 |
| Baud Rate | 9600 |
| Pole ID | POLE-001 |
| MQTT Broker | mqtt://localhost:1883 |
| Backend API | http://localhost:3000 |
| Telemetry Interval | Every 2 seconds |

---

## 🎯 What's Happening?

1. **Arduino** reads real sensors (voltage, current, temperature, relay status)
2. **Arduino** sends JSON telemetry via USB serial (COM8) every 2 seconds
3. **Serial Bridge** receives data from COM8 and forwards to MQTT topic `smartpole/POLE-001/telemetry`
4. **Backend** subscribes to MQTT, processes telemetry, and stores in MongoDB
5. **Commands** flow in reverse: API → Backend → MQTT → Bridge → Arduino serial → Relay

---

## ✅ Success Indicators

- Serial bridge shows "🚀 Serial bridge is running!"
- MQTT subscriber shows telemetry messages every 2 seconds
- Backend API returns readings at http://localhost:3000/api/readings
- Commands successfully control the relay

---

**You're all set! 🎉**
