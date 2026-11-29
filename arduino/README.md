# Arduino Mega - Smart Pole Setup (Serial/USB with Real Sensors)

## 🎯 Real Hardware Smart Pole via USB Serial

This version connects Arduino with REAL sensors to your backend via USB serial port. No network shield needed!

---

## 📋 Required Hardware

### **Core:**
1. **Arduino Mega 2560**
2. **USB Cable** (Type A to Type B)
3. **12V Power Supply** (for sensors + relay)
4. **Breadboard & Jumper Wires**

### **Sensors:**
5. **Voltage Sensor Module** (ZMPT101B)
   - Measures AC voltage (0-300V)
   - Output: 0-5V analog signal
   
6. **Current Sensor** (ACS712 30A)
   - Measures AC current (0-30A)
   - Output: Analog voltage (2.5V at 0A)
   
7. **Temperature Sensor** (DHT22)
   - Measures temperature (-40 to 80°C)
   - Digital output
   
8. **Relay Module** (5V, 10A)
   - Controls lamp on/off

---

## 🔌 Wiring Diagram

```
Arduino Mega Pin Connections:
┌─────────────────────────────────────────────────┐
│                                                 │
│  Digital Pins:                                  │
│  ├─ Pin 7  → Relay IN (Lamp Control)          │
│  └─ Pin 2  → DHT22 Data Pin                   │
│                                                 │
│  Analog Pins:                                   │
│  ├─ Pin A0 → Voltage Sensor OUT               │
│  └─ Pin A1 → Current Sensor OUT               │
│                                                 │
│  Power:                                         │
│  ├─ 5V     → Sensors VCC (DHT22, ACS712)      │
│  ├─ GND    → All sensors GND (common ground)  │
│  └─ Vin    → 12V external power (optional)    │
│                                                 │
│  USB:                                           │
│  └─ USB B  → PC (data + power if no Vin)      │
│                                                 │
└─────────────────────────────────────────────────┘

RELAY MODULE:
┌────────────────┐
│ VCC → 5V       │
│ GND → GND      │
│ IN  → Pin 7    │
│ COM → Lamp AC  │  ⚠️ HIGH VOLTAGE
│ NO  → AC Line  │
└────────────────┘

VOLTAGE SENSOR (ZMPT101B):
┌────────────────┐
│ VCC → 5V       │
│ GND → GND      │
│ OUT → A0       │
│ AC  → 220V     │  ⚠️ HIGH VOLTAGE
└────────────────┘

CURRENT SENSOR (ACS712 30A):
┌────────────────┐
│ VCC → 5V       │
│ GND → GND      │
│ OUT → A1       │
│ IP+ → Lamp+    │  (In series with lamp)
│ IP- → Lamp-    │
└────────────────┘

TEMPERATURE SENSOR (DHT22):
┌────────────────┐
│ Pin 1 → 5V     │
│ Pin 2 → Pin 2  │  (Add 10kΩ pull-up to 5V)
│ Pin 3 → NC     │
│ Pin 4 → GND    │
└────────────────┘
```

---

## 📚 Required Arduino Libraries

Install via Arduino IDE → Tools → Manage Libraries:

---

## 📡 Running the System

### **Terminal 1: Start Backend**
```bash
cd ..
docker compose up -d          # Start MongoDB + Mosquitto
npm run dev                   # Start backend
```

### **Terminal 2: Find Arduino Port**
```bash
cd arduino
node serial_to_mqtt_bridge.js --list-ports
```

Output:
```
📋 Available serial ports:

   COM3
      Manufacturer: Arduino LLC (www.arduino.cc)
      
   COM5
      Manufacturer: Realtek
```

**Your Arduino is on COM3** (or whichever says "Arduino")

### **Terminal 3: Start Bridge**

**Windows:**
```bash
node serial_to_mqtt_bridge.js
```

**If wrong port, edit the script:**
```javascript
const SERIAL_PORT = 'COM3';  // Change to your port
```

You should see:
```
Connecting to Arduino on COM3...
✅ Connected to Arduino on COM3
Connecting to MQTT broker at mqtt://localhost:1883...
✅ Connected to MQTT broker
✅ Subscribed to relay commands
✅ Subscribed to LCD commands

🚀 Bridge is running! Press Ctrl+C to stop.

📤 Telemetry: V=230V, I=1.2A, T=25°C, Relay=OFF
📤 Telemetry: V=235V, I=1.1A, T=28°C, Relay=OFF
```

### **Terminal 4: Open Dashboard**

Open browser: `http://localhost:3000/`

You should see:
- ✅ POLE-001 appears
- ✅ Status: **online**
- ✅ Telemetry updating every 2 seconds

---

## 🧪 Testing

### **1. Watch Serial Monitor (Optional)**

Arduino IDE → Tools → Serial Monitor (115200 baud)

You'll see:
```json
{"type":"telemetry","pole_id":"POLE-001","voltage_v":230.0,...}
{"type":"telemetry","pole_id":"POLE-001","voltage_v":235.0,...}
```

### **2. Test Relay Command**

**Via Dashboard:**
1. Go to `http://localhost:3000/`
2. Select POLE-001
3. Click "Relay ON"
4. Watch Arduino: **Built-in LED (pin 13) turns ON!** 💡
5. Bridge shows: `📥 MQTT Command received`
6. Arduino shows: `📤 ACK sent`

**Via Swagger:**
1. Go to `http://localhost:3000/api-docs/`
2. POST `/api/v1/poles/POLE-001/commands`
3. Body:
```json
{
  "type": "relay",
  "command": {"state": true}
}
```
4. Click "Execute"
5. Arduino LED turns ON!

### **3. Test LCD Command**

```json
{
  "type": "lcd",
  "command": {
    "mode": "text",
    "text": "HELLO WORLD"
  }
}
```

Bridge shows: `📤 ACK: lcd command ok - LCD text updated`

---

## 📊 What You'll See

### **Bridge Terminal:**
```
📤 Telemetry: V=230V, I=1.2A, T=25°C, Relay=OFF
📤 Telemetry: V=235V, I=1.1A, T=28°C, Relay=OFF
📥 MQTT Command received on poles/POLE-001/cmd/relay: { cmd_id: '...', state: true }
📤 Sent to Arduino: {"type":"relay","cmd_id":"...","state":true}
📤 ACK: relay command ok - Relay ON
📤 Telemetry: V=230V, I=1.3A, T=27°C, Relay=ON
```

### **Dashboard:**
- Pole list shows POLE-001 (online)
- Real-time telemetry graph
- Relay control button works
- Command status: PENDING → SENT → ACKED

---

## 🔍 Troubleshooting

### **Problem: Can't find Arduino port**

**Solution:**
```bash
node serial_to_mqtt_bridge.js --list-ports
```

Look for port with "Arduino" manufacturer.

**On Windows:** Usually COM3, COM4, COM5
**On Mac:** `/dev/cu.usbmodem*` or `/dev/tty.usbmodem*`
**On Linux:** `/dev/ttyACM0` or `/dev/ttyUSB0`

### **Problem: Bridge says "Error opening serial port"**

**Solutions:**
1. **Close Arduino Serial Monitor** (can't have 2 connections)
2. **Check port name** in `serial_to_mqtt_bridge.js`
3. **Reconnect USB cable**
4. **Install CH340 drivers** (if clone Arduino)

### **Problem: No telemetry in dashboard**

**Check:**
1. Bridge is running (Terminal 3)
2. Backend is running (Terminal 1: `npm run dev`)
3. Mosquitto is running (Terminal 1: `docker compose ps`)
4. Arduino is sending data (Bridge shows `📤 Telemetry`)

### **Problem: Commands don't work**

**Check:**
1. Bridge received command (`📥 MQTT Command received`)
2. Bridge sent to Arduino (`📤 Sent to Arduino`)
3. Arduino LED (pin 13) changes state
4. ACK is sent back (`📤 ACK`)

---

## ⚙️ Configuration

### **Change Pole ID:**

**Arduino** (`smart_pole_mega.ino`):
```cpp
#define POLE_ID "POLE-002"  // Change here
```

**Bridge** (`serial_to_mqtt_bridge.js`):
```javascript
const POLE_ID = 'POLE-002';  // Must match Arduino
```

### **Multiple Arduinos:**

1. Upload code to multiple Arduinos with different POLE_IDs
2. Run separate bridge scripts for each:

```bash
# Terminal 1: POLE-001 on COM3
node serial_to_mqtt_bridge.js

# Terminal 2: POLE-002 on COM5
# (Edit script to use COM5 and POLE-002)
node serial_to_mqtt_bridge.js
```

---

## 📂 Project Structure

```
arduino/
├── smart_pole_mega.ino           # Arduino code (upload to board)
├── serial_to_mqtt_bridge.js      # Bridge script (run on PC)
├── README.md                     # This file
└── package.json                  # Will be created after npm install
```

---

## 🎓 How It Works

```
┌─────────────┐  USB Serial   ┌──────────────┐  MQTT    ┌─────────────┐
│   Arduino   │◄─────────────►│    Bridge    │◄────────►│   Backend   │
│   Mega      │  JSON data    │   (Node.js)  │  MQTT    │  (Node.js)  │
└─────────────┘               └──────────────┘          └─────────────┘
      │                              │                          │
      │ Sends telemetry              │ Forwards to MQTT         │
      │ every 2 seconds              │                          │
      │                              │                          │
      │                              │◄─── Command from API ────┤
      │◄─── Command via serial ──────┤                          │
      │                              │                          │
      │─── ACK via serial ──────────►│                          │
      │                              │─── ACK to MQTT ─────────►│
```

**Flow:**
1. Arduino sends telemetry as JSON via Serial (every 2s)
2. Bridge reads Serial, publishes to MQTT topic `poles/POLE-001/telemetry`
3. Backend receives MQTT, stores in MongoDB, shows in dashboard
4. User clicks "Relay ON" in dashboard
5. Backend publishes command to MQTT topic `poles/POLE-001/cmd/relay`
6. Bridge receives MQTT command, sends JSON to Arduino via Serial
7. Arduino executes command (turns LED ON)
8. Arduino sends ACK via Serial
9. Bridge forwards ACK to MQTT
10. Backend updates command status to ACKED

---

## 🎯 Next Steps

### **Add Real Sensors Later:**

Once you have sensors, just modify `smart_pole_mega.ino`:

```cpp
// Replace simulated values:
voltage = 230.0 + random(-10, 10);

// With real sensor reading:
int voltageRaw = analogRead(A0);
voltage = (voltageRaw / 1023.0) * 5.0 * 60.0;
```

The bridge script doesn't need changes!

---

## 💡 Tips

**LED Indicators:**
- **Pin 13 LED**: Shows relay state (ON/OFF)
- Blinks when relay toggles

**Serial Monitor vs Bridge:**
- Can't use both at same time
- Use bridge for normal operation
- Use Serial Monitor for debugging

**Simulated Values:**
- Voltage: 220-240V (random)
- Current: 1.0-1.4A when relay ON, 0A when OFF
- Temperature: 20-40°C (random)
- Power: Calculated (V × I)

---

**Your Arduino Smart Pole is Ready! 🚀**

No sensors needed, just USB and you're monitoring in real-time!
