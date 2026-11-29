# Integrated Serial Bridge - Setup Guide

The serial bridge is now part of your backend infrastructure! No separate Node.js script needed.

---

## 🎯 How It Works

The backend can now connect directly to Arduino via USB:

```
Arduino (USB) ←→ Backend Serial Bridge ←→ MQTT ←→ Backend Use Cases
```

---

## 📝 Setup Steps

### **1. Upload Arduino Code**

```bash
# Upload smart_pole_mega.ino to your Arduino Mega
# (Use Arduino IDE as usual)
```

###**2. Find Arduino Port**

**Windows:**
```powershell
Get-WMIObject Win32_SerialPort | Select-Object DeviceID,Description
```

Look for "Arduino" - usually COM3, COM4, COM5

**Linux:**
```bash
ls /dev/tty* | grep USB
# Usually /dev/ttyUSB0 or /dev/ttyACM0
```

### **3. Configure Backend**

Edit `.env` file:

```bash
# Enable serial bridge
SERIAL_BRIDGE_ENABLED=true

# Set your Arduino port
SERIAL_PORT=COM3        # Windows
# SERIAL_PORT=/dev/ttyACM0  # Linux

# Baud rate (must match Arduino code)
SERIAL_BAUD_RATE=115200

# Pole ID (must match Arduino POLE_ID)
SERIAL_POLE_ID=POLE-001
```

### **4. Install Serial Port Dependency**

```bash
npm install serialport @serialport/parser-readline
```

### **5. Start Backend**

```bash
# Start infrastructure
docker compose up -d

# Start backend (serial bridge starts automatically)
npm run dev
```

You should see:
```
[INFO] Starting serial bridge on COM3 @ 115200 baud
[INFO] ✅ Serial bridge connected to COM3
[INFO] ✅ Subscribed to command topics for POLE-001
[DEBUG] 📤 Telemetry: V=230V, I=1.2A, T=25°C, Relay=OFF
```

---

## ✅ Verify It's Working

### **Check Logs:**
```
[INFO] ✅ Serial bridge connected to COM3
[DEBUG] 📤 Telemetry: V=230V, I=1.2A, T=25°C, Relay=OFF
```

### **Check Dashboard:**
- Open: `http://localhost:3000/`
- POLE-001 should appear as "online"
- Telemetry updating every 2 seconds

### **Test Command:**
1. Click "Relay ON" in dashboard
2. Backend logs: `[INFO] 📥 Command sent to Arduino: relay (cmd-123)`
3. Arduino relay/LED turns ON
4. Backend logs: `[INFO] 📤 ACK: relay command ok - Relay ON`

---

## 🔧 Troubleshooting

### **Problem: "Failed to open serial port"**

**Cause:** Port already in use or wrong port name

**Solutions:**
1. Close Arduino Serial Monitor (can't have 2 connections)
2. Check port name in `.env` matches actual port
3. On Linux, add user to `dialout` group:
   ```bash
   sudo usermod -a -G dialout $USER
   # Then logout and login
   ```

### **Problem: No telemetry received**

**Check:**
1. Arduino is powered on and running
2. USB cable is connected
3. `SERIAL_BRIDGE_ENABLED=true` in `.env`
4. `SERIAL_POLE_ID` matches Arduino `POLE_ID`
5. Baud rate matches (115200)

**Debug:**
```bash
# Check serial port exists
# Windows:
mode COM3

# Linux:
ls -l /dev/ttyACM0
```

### **Problem: Commands don't work**

**Check:**
1. Bridge logs show: `[INFO] 📥 Command sent to Arduino`
2. Arduino logs in Serial Monitor show received command
3. Arduino POLE_ID matches SERIAL_POLE_ID in `.env`

---

## 🔄 Multiple Arduinos

You can connect multiple Arduinos to the same backend:

**Option A: One serial bridge per pole**

Each Arduino needs its own USB port and configuration. Run multiple backend instances or use the standalone bridge script for additional poles.

**Option B: Standalone bridge for extra poles**

Keep the first Arduino using the integrated bridge, use the standalone `serial_to_mqtt_bridge.js` for additional poles:

```bash
# Terminal 1: Backend with integrated bridge (POLE-001)
npm run dev

# Terminal 2: Standalone bridge for POLE-002
cd arduino
# Edit serial_to_mqtt_bridge.js: SERIAL_PORT='COM5', POLE_ID='POLE-002'
node serial_to_mqtt_bridge.js
```

---

## ⚙️ Configuration Reference

### **Environment Variables:**

```bash
# Enable/disable serial bridge
SERIAL_BRIDGE_ENABLED=true|false

# Serial port path
SERIAL_PORT=COM3                    # Windows
SERIAL_PORT=/dev/ttyACM0            # Linux
SERIAL_PORT=/dev/cu.usbmodem14301  # Mac

# Baud rate (must match Arduino)
SERIAL_BAUD_RATE=115200

# Pole ID (must match Arduino POLE_ID)
SERIAL_POLE_ID=POLE-001
```

### **Arduino Configuration:**

Edit `smart_pole_mega.ino`:

```cpp
#define POLE_ID "POLE-001"  // Must match SERIAL_POLE_ID
// Baud rate is set in setup(): Serial.begin(115200);
```

---

## 🎓 Architecture

The serial bridge is a proper infrastructure component:

```
src/infrastructure/serial/
└── SerialBridge.ts

Dependencies:
├── IMqttPublisher (domain service)
├── ILogger (domain service)
└── SerialPort (npm package)
```

**Advantages:**
✅ Part of backend application lifecycle
✅ Uses same logger as rest of backend
✅ Automatically starts/stops with backend
✅ Integrates with MQTT publisher
✅ No separate process to manage

**Clean Architecture compliance:**
- Infrastructure layer (depends on domain interfaces)
- Injected via dependency injection in main.ts
- Can be swapped or disabled via configuration

---

## 🚀 Production Considerations

### **Automatic Reconnection:**

The serial bridge will attempt to reconnect if:
- Arduino is unplugged and replugged
- USB connection is lost
- Arduino is reset

### **Error Handling:**

All serial errors are logged but don't crash the backend:
```
[ERROR] Serial port error: Port not open
[INFO] Attempting to reconnect...
```

### **Graceful Shutdown:**

When backend stops (Ctrl+C):
1. Publishes `offline` status to MQTT
2. Closes serial port gracefully
3. Cleans up resources

---

## 📊 Logs to Monitor

### **Startup:**
```
[INFO] Starting serial bridge on COM3 @ 115200 baud
[INFO] ✅ Serial bridge connected to COM3
[INFO] ✅ Subscribed to command topics for POLE-001
```

### **Normal Operation:**
```
[DEBUG] 📤 Telemetry: V=230V, I=1.2A, T=25°C, Relay=OFF
[INFO] 📥 Command sent to Arduino: relay (cmd-uuid-123)
[INFO] 📤 ACK: relay command ok - Relay ON
```

### **Warnings:**
```
[WARN] ⚠️  Local alert: LOCAL_CUTOFF - Safety threshold exceeded
```

### **Errors:**
```
[ERROR] Serial port error: Port not open
[ERROR] Error forwarding command: ...
```

---

**Your Arduino is now fully integrated with the backend! 🎉**