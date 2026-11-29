# 🚀 START YOUR SMART POLE - RIGHT NOW!

## ⚡ 3 Simple Steps (2 Terminals)

---

## **STEP 1: Install Dependencies (ONE TIME ONLY)**

Open PowerShell in your project folder:

```powershell
cd "C:\Users\DELL\OneDrive\Desktop\new smart pole backend"
npm install
```

Wait for it to finish. You only do this ONCE.

---

## **STEP 2: Start Backend (TERMINAL 1)**

```powershell
docker compose up --build
```

**Wait for these lines:**
```
✔ Container smart-pole-mongo       Started
✔ Container smart-pole-mosquitto   Started  
✔ Container smart-pole-backend     Started
backend | [INFO] Server listening on http://0.0.0.0:3000
```

**Leave this terminal running!**

---

## **STEP 3: Connect Arduino (TERMINAL 2)**

Open a NEW PowerShell window:

```powershell
cd "C:\Users\DELL\OneDrive\Desktop\new smart pole backend"
node src/infrastructure/serialBridge.js
```

**Wait for these lines:**
```
✅ Serial port opened: COM8
✅ Connected to MQTT broker
📊 Telemetry: V=230V, I=1.2A, T=25°C
```

**Leave this terminal running too!**

---

## **STEP 4: See Your Dashboard 🎉**

Open browser:
```
http://localhost:3000/
```

You should see **POLE-001 online** with real-time data!

---

## **TO STOP:**

1. **Terminal 2**: Press `Ctrl+C`
2. **Terminal 1**: Press `Ctrl+C`, then type:
   ```powershell
   docker compose down
   ```

---

## **🔧 Problems?**

### **Arduino not connecting:**
- Close Arduino Serial Monitor (only ONE app can use COM8)
- Check Device Manager → Ports → Arduino should be COM8
- Unplug/replug USB cable

### **"Cannot find module 'serialport'":**
```powershell
npm install
```

### **"Port 3000 already in use":**
```powershell
docker compose down
netstat -ano | findstr :3000
```

### **Backend not starting:**
```powershell
docker compose logs backend
```

---

## **📋 What's Running:**

| Service | Port | URL |
|---------|------|-----|
| Dashboard | 3000 | http://localhost:3000/ |
| MongoDB | 27017 | Internal only |
| MQTT | 1884 | Internal only |

---

## **🎓 Want More Details?**

- Full Docker guide: `RUN_WITH_DOCKER.md`
- Arduino wiring: `arduino/README.md`
- API endpoints: `docs/API.md`
- Architecture: `docs/ARCHITECTURE.md`

---

**That's it! Your Smart Pole is running! 🎉**
