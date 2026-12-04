# 🚀 START YOUR SMART POLE - RIGHT NOW!

## ⚡ 2 Simple Steps

---

## **STEP 1: Install Dependencies (ONE TIME ONLY)**

Open PowerShell in your project folder:

```powershell
cd "C:\Users\DELL\OneDrive\Desktop\my-new-smart-pole-folder"
npm install
```

Wait for it to finish. You only do this ONCE.

---

## **STEP 2: Start Backend**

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

Your ESP32 (or `npm run simulator`) connects directly to the MQTT broker over Wi-Fi/TCP on port `1884` (host) / `1883` (Docker internal).

---

## **STEP 3: See Your Dashboard 🎉**

Open browser:
```
http://localhost:3000/
```

You should see **POLE-001 online** with real-time data!

---

## **TO STOP:**

1. Press `Ctrl+C`, then type:
   ```powershell
   docker compose down
   ```

---

## **🔧 Problems?**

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
