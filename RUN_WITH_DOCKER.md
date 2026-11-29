# Run Everything with Docker - Simple Guide

## 🎯 ONE Command to Run Backend + MongoDB + Mosquitto

---

## **Step 1: Build and Start Everything**

```powershell
cd "C:\Users\DELL\OneDrive\Desktop\new smart pole backend"
docker compose up --build
```

**That's it!** This starts:
- ✅ MongoDB (database)
- ✅ Mosquitto (MQTT broker)
- ✅ Backend (your application)

---

## **What You'll See:**

```
[+] Running 3/3
 ✔ Container smart-pole-mongo       Started
 ✔ Container smart-pole-mosquitto   Started
 ✔ Container smart-pole-backend     Started

Attaching to mongo, mosquitto, backend
backend    | [INFO] Server listening on http://0.0.0.0:3000
backend    | [INFO] MQTT client connected to mosquitto:1883
```

---

## **Step 2: Connect Arduino (Separate Terminal)**

```powershell
cd "C:\Users\DELL\OneDrive\Desktop\new smart pole backend"
node src/infrastructure/serialBridge.js
```

**Why separate?** Docker containers can't access COM8 (USB ports) directly, so the serial bridge runs on your PC.

---

## **Step 3: Open Dashboard**

```
http://localhost:3000/
```

---

## **Stop Everything:**

**Ctrl+C** in both terminals, then:

```powershell
docker compose down
```

---

## **Run in Background (Detached Mode):**

```powershell
# Start everything in background
docker compose up -d --build

# Check status
docker compose ps

# View logs
docker compose logs -f backend

# Stop
docker compose down
```

---

## **Summary:**

### **Option 1: Foreground (see logs)**
```powershell
# Terminal 1
docker compose up --build

# Terminal 2
node src/infrastructure/serialBridge.js
```

### **Option 2: Background (no logs)**
```powershell
# Terminal 1
docker compose up -d --build

# Terminal 2
node src/infrastructure/serialBridge.js
```

---

## **Troubleshooting:**

### **"Backend exited with code 1"**
```powershell
# Check logs
docker compose logs backend

# Common issue: Dependencies not built
docker compose build --no-cache
docker compose up
```

### **"Cannot connect to MongoDB"**
```powershell
# Wait for MongoDB to be ready (health check)
# It takes ~10 seconds on first start
docker compose logs mongo
```

### **"Port 3000 already in use"**
```powershell
# Stop any other instance
docker compose down

# Or check what's using port 3000
netstat -ano | findstr :3000
```

---

## **What's Running:**

| Service | Port | URL |
|---------|------|-----|
| Backend | 3000 | http://localhost:3000/ |
| MongoDB | 27017 | mongodb://localhost:27017 |
| Mosquitto (MQTT) | 1884 | mqtt://localhost:1884 |
| Mosquitto (WebSocket) | 9001 | ws://localhost:9001 |

**Note:** Mosquitto MQTT is on port **1884** (not 1883) on your PC to avoid conflicts with Windows Mosquitto service.

---

**Everything runs with ONE command! 🚀**
