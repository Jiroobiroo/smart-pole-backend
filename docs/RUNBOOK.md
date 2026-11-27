# Smart Pole Production Incident Triage Runbook

Use this runbook during on-call triage (Checkpoint 3) to diagnose, stabilize, and recover the Smart Pole backend.

---

## 1. Quick Health & Log Triage

1. **Probe system health:**
   ```bash
   node scripts/check-health.js
   # or
   curl -i http://127.0.0.1:3000/health
   ```
   - `200`: MongoDB and MQTT are both connected (`healthy: true`).
   - `503`: Inspect `"database"` and `"mqtt"` fields in the JSON response.
2. **Inspect rotating application logs:**
   - Default log file: `logs/smart_pole.log` (rotates at 1 MB × 3 backups: `.1`, `.2`, `.3`).
   - Filter errors/warnings: `Select-String -Path logs/smart_pole.log -Pattern "\[ERROR\]|\[WARN\]"` (PowerShell) or `grep -E '\[ERROR\]|\[WARN\]' logs/smart_pole.log` (Linux).

---

## 2. Common Incident Scenarios

| Symptom | Likely Cause | Immediate Triage & Recovery |
|---|---|---|
| `GET /health` -> `503`, `database: "unavailable"` | MongoDB stopped, unreachable, or wrong `MONGO_URI` | Verify MongoDB container (`docker compose ps mongo`), check network/credentials, verify `DATABASE_UNAVAILABLE` errors in `logs/smart_pole.log`. Backend MQTT handlers survive and recover once Mongo reconnects. |
| `GET /health` -> `503`, `mqtt: "unavailable"`, `POST .../commands` returns `503` | Mosquitto broker down or `MQTT_HOST`/`MQTT_PORT` mismatch | Check `docker compose ps mosquitto` and `mosquitto/mosquitto.conf`. Backend auto-reconnects every `MQTT_RECONNECT_PERIOD` ms (default 5000 ms). |
| Dashboard shows `Dashboard feed: disconnected` | WebSocket listener `9001` blocked or missing in Mosquitto config | Confirm `listener 9001` and `protocol websockets` in `mosquitto/mosquitto.conf` and port `9001` exposed. |
| Commands stuck in `SENT` then transition to `FAILED` | Pole offline, wrong topic `poles/<id>/cmd/*`, or firmware hung | Check `poles/<id>/status` and `last_seen`. Remember `COMMAND_ACK_TIMEOUT_SECONDS` (default 10 s) expires unacknowledged commands via `MonitorService`. |
| Pole reports `LOCAL_CUTOFF` & rejects `relay: true` | Hardware safety latch active (`temp > 70°C` or `current > 4A`) | **Do NOT force relay ON.** Inspect physical/simulated temperature and current, wait until safe, send `relay: false` to clear latch, then resolve the alert via `PATCH /api/v1/alerts/<id>`. |
| False `POLE_OFFLINE` alerts flapping | Network jitter or `OFFLINE_TIMEOUT_SECONDS` too low for telemetry interval | Compare telemetry interval (default 2 s) vs `OFFLINE_TIMEOUT_SECONDS` (default 15 s) and inspect `Monitor check 'detectOfflinePoles'` logs. |

---

## 3. Rollback & Safe Restart

1. Stop backend gracefully (`SIGTERM` / `SIGINT` closes HTTP connections, MQTT, and Mongo within 5 s).
2. Revert to previous release artifact or `STORAGE_MODE=memory` only for isolated emergency lab verification.
3. Verify `/health` returns `200` and run `npm test` before closing the incident.
