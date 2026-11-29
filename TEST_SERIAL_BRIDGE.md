# Test Serial Bridge - Quick Guide

## 🎯 Test the serial bridge independently before integrating with backend

---

## **Prerequisites**

1. Arduino with `smart_pole_mega.ino` uploaded
2. USB cable connected
3. Mosquitto running

---

## **Step 1: Install Dependencies**

```bash
npm install serialport @serialport/parser-readline mqtt
```

---

## **Step 2: Find Your Arduino Port**

```bash
node src/infrastructure/serialBridge.js --list-ports
```

Output:
```
📋 Available serial ports:

   COM3
      Manufacturer: Arduino LLC (www.arduino.cc)
      
   COM5
      Manufacturer: Realtek
```

**Your Arduino is on COM3**

---

## **Step 3: Update Configuration**

Edit `src/infrastructure/serialBridge.js`:

```javascript
const SERIAL_PORT = 'COM3';    // Your port here
const SERIAL_BAUD = 115200;    // Must match Arduino
const POLE_ID = 'POLE-001';    // Must match Arduino POLE_ID
```

---

## **Step 4: Start Mosquitto**

**Option A: Docker**
```bash
docker compose up -d mosquitto
```

**Option B: Windows Service**
```bash
net start mosquitto
```

**Option C: Linux**
```bash
sudo systemctl start mosquitto
```

---

## **Step 5: Listen to MQTT Topics**

Open a **separate terminal**:

```bash
mosquitto_sub -t "poles/#" -v
```

You should see MQTT messages appear here.

---

## **Step 6: Run the Bridge**

```bash
node src/infrastructure/serialBridge.js
```

**Expected output:**
```
═══════════════════════════════════════════════════════
  SERIAL TO MQTT BRIDGE
═══════════════════════════════════════════════════════
  Serial Port: COM3
  Baud Rate:   115200
  MQTT Broker: mqtt://localhost:1883
  Pole ID:     POLE-001
═══════════════════════════════════════════════════════

[INFO] Connecting to Arduino on COM3 @ 115200 baud...
[INFO] Connecting to MQTT broker at mqtt://localhost:1883...
[INFO] ✅ Serial port opened: COM3
[INFO] ✅ Connected to MQTT broker
[INFO] ✅ Subscribed to poles/POLE-001/cmd/relay
[INFO] ✅ Subscribed to poles/POLE-001/cmd/lcd

[INFO] 🚀 Bridge is running! Press Ctrl+C to stop.

[DATA] 📊 Telemetry: V=230V, I=1.2A, T=25°C, Relay=OFF
[DATA] 📊 Telemetry: V=235V, I=1.1A, T=28°C, Relay=OFF
```

---

## **Step 7: Check mosquitto_sub Terminal**

You should see messages appearing:

```
poles/POLE-001/status online
poles/POLE-001/telemetry {"voltage_v":230.0,"current_a":1.2,...}
poles/POLE-001/telemetry {"voltage_v":235.0,"current_a":1.1,...}
```

**✅ Success! Arduino is sending data to MQTT!**

---

## **Step 8: Test Commands**

Open **another terminal** and publish a command:

```bash
# Turn relay ON
mosquitto_pub -t "poles/POLE-001/cmd/relay" -m '{"cmd_id":"test-123","state":true}'
```

**Check bridge terminal:**
```
[INFO] 📥 MQTT command received on poles/POLE-001/cmd/relay
      Payload: {"cmd_id":"test-123","state":true}
[INFO] 📤 Sent to Arduino: {"type":"relay","cmd_id":"test-123","state":true}
[INFO] 📤 ACK: relay command ok - Relay ON
```

**Check mosquitto_sub terminal:**
```
poles/POLE-001/cmd/ack {"cmd_id":"test-123","result":"ok","detail":"Relay ON"}
```

**Check Arduino:**
- Physical relay clicks
- LED turns ON

**✅ Success! Commands working!**

---

## **Troubleshooting**

### **Problem: "Access denied" or "port busy"**

**Cause:** Arduino Serial Monitor is open or another program is using the port

**Solution:**
1. Close Arduino IDE Serial Monitor
2. Close any other serial terminal
3. Only ONE program can use a serial port at a time

**Check what's using the port (Windows):**
```powershell
Get-Process | Where-Object {$_.MainWindowTitle -like "*COM3*"}
```

---

### **Problem: Strange characters or garbage data**

**Cause:** Baud rate mismatch

**Solution:**
1. Check Arduino code: `Serial.begin(115200);`
2. Check bridge script: `const SERIAL_BAUD = 115200;`
3. Both must match exactly

---

### **Problem: Nothing arrives, no telemetry**

**Cause:** Arduino not sending newline (`\n`) at end of messages

**Solution:**
1. Check Arduino code uses `Serial.println()` NOT `Serial.print()`
2. Or uses `Serial.print(json + "\n")`

**Verify in Arduino Serial Monitor:**
- Each JSON message should be on a NEW line
- If all messages are on one long line, newlines are missing

---

### **Problem: "Failed to open serial port"**

**Solutions:**

**Wrong port name:**
```bash
node src/infrastructure/serialBridge.js --list-ports
```

**No permissions (Linux):**
```bash
sudo usermod -a -G dialout $USER
# Then logout and login
```

**USB cable issue:**
- Try different USB cable
- Try different USB port
- Check Arduino has power (LED on)

---

### **Problem: MQTT connection refused**

**Check Mosquitto is running:**

**Docker:**
```bash
docker compose ps mosquitto
```

**Windows:**
```bash
sc query mosquitto
```

**Linux:**
```bash
sudo systemctl status mosquitto
```

**Test MQTT manually:**
```bash
mosquitto_sub -t "test" -v
# In another terminal:
mosquitto_pub -t "test" -m "hello"
```

---

## **Common MQTT Topics**

| Topic | Direction | Description |
|-------|-----------|-------------|
| `poles/POLE-001/telemetry` | Arduino → MQTT | Sensor readings (every 2s) |
| `poles/POLE-001/status` | Arduino → MQTT | online/offline |
| `poles/POLE-001/cmd/relay` | MQTT → Arduino | Relay commands |
| `poles/POLE-001/cmd/lcd` | MQTT → Arduino | LCD commands |
| `poles/POLE-001/cmd/ack` | Arduino → MQTT | Command acknowledgments |
| `poles/POLE-001/alerts/local` | Arduino → MQTT | Local alerts (safety cutoff) |

---

## **Monitor All Topics**

```bash
# See everything
mosquitto_sub -t "poles/#" -v

# See only telemetry
mosquitto_sub -t "poles/+/telemetry" -v

# See only commands
mosquitto_sub -t "poles/+/cmd/#" -v

# See only one pole
mosquitto_sub -t "poles/POLE-001/#" -v
```

---

## **Example Commands to Test**

### **Relay ON:**
```bash
mosquitto_pub -t "poles/POLE-001/cmd/relay" -m '{"cmd_id":"cmd-001","state":true}'
```

### **Relay OFF:**
```bash
mosquitto_pub -t "poles/POLE-001/cmd/relay" -m '{"cmd_id":"cmd-002","state":false}'
```

### **LCD Text:**
```bash
mosquitto_pub -t "poles/POLE-001/cmd/lcd" -m '{"cmd_id":"cmd-003","mode":"text","text":"HELLO"}'
```

### **LCD Single Char:**
```bash
mosquitto_pub -t "poles/POLE-001/cmd/lcd" -m '{"cmd_id":"cmd-004","mode":"char","char":"A"}'
```

---

## **Stop the Bridge**

Press `Ctrl+C` in the bridge terminal.

**Graceful shutdown:**
```
[INFO] 🛑 Shutting down gracefully...
[INFO] Published offline status
[INFO] ✅ MQTT disconnected
[INFO] ✅ Serial port closed
[INFO] Goodbye! 👋
```

---

## **Next Steps**

Once the bridge is working:

1. ✅ Arduino sends telemetry to MQTT
2. ✅ MQTT commands reach Arduino
3. ✅ Arduino sends ACKs back

**You can now:**
- Run the full backend: `npm run dev`
- Use the dashboard: `http://localhost:3000/`
- Or keep using the standalone bridge for testing

---

**Bridge working? Great! Your Arduino is now MQTT-enabled! 🎉**
