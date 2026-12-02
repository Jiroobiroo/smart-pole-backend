# Smart Pole Monitoring & Control Backend

Node.js + TypeScript backend implementing the **Smart Pole Monitoring and Control System** using **Clean Architecture** and **SOLID principles**, with MQTT ingestion, MongoDB time-series storage, debounced fault detection, a hardware-free pole simulator, and a live web dashboard.

---

## Architecture Overview

```
src/
├── domain/          # Entities, pure FaultRule strategies, AppErrors, Repository & Service interfaces
├── application/     # Use cases (IngestTelemetry, SendCommand, MonitorChecks, GetReadings, Alerts)
├── infrastructure/  # MongoDB repos (time-series + TTL fallback), In-Memory repos, MQTT client, Config, Monitor
├── presentation/    # MQTT + HTTP adapters, Swagger docs, and snake_case DTO mappers
└── main.ts          # Composition root
simulator/           # Virtual ESP32 pole (PoleModel + interactive MQTT CLI with fault injection)
dashboard/           # Zero-build web dashboard, served at http://localhost:3000/
docs/                # MQTT interface, architecture, threat model, ADRs
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/API.md](docs/API.md) for message flows and the MQTT request contract.

The curriculum crosswalk is in [docs/CURRICULUM_AUDIT.md](docs/CURRICULUM_AUDIT.md), including tasks that require external evidence or a separate project.

> **Security scope:** This is currently a lab/demo backend. The sample Mosquitto configuration allows anonymous connections, including requests that can control poles. Do not expose the broker to an untrusted network; see [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

---

## Prerequisites

- **Node.js** 20+
- **Docker** (optional, for running MongoDB + Mosquitto locally)

---

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

- Use `STORAGE_MODE=mongo` with MongoDB + Mosquitto, **or** `STORAGE_MODE=memory` to demo immediately without MongoDB.

### 3. Run Infrastructure (MongoDB + Mosquitto)

```bash
docker compose up -d mongo mosquitto
```

### 4. Start the Backend

```bash
npm run dev
```

Open the dashboard at [http://localhost:3000/](http://localhost:3000/). The dashboard connects to Mosquitto on `ws://localhost:9001` and uses MQTT request/response messages for history, alerts, and command submission. Docker Compose publishes the MQTT listener to host port `1884` to avoid conflict with an existing Windows Mosquitto service on `1883`; inside Docker, the backend still connects to `mosquitto:1883`.

Swagger UI documents the backend HTTP endpoints at [http://localhost:3000/api-docs/](http://localhost:3000/api-docs/); its OpenAPI JSON is at [http://localhost:3000/openapi.json](http://localhost:3000/openapi.json). The health endpoint is [http://localhost:3000/health](http://localhost:3000/health).

The optional HTTP API exposes the existing application use cases for testing, including poles, readings, commands, and alerts. MQTT remains supported for poles and for the dashboard's live data/control connection. See [docs/API.md](docs/API.md) for both interfaces. HTTP command and alert routes are unauthenticated and are bound to localhost by default; do not expose them to an untrusted network.

To check the Docker broker from PowerShell without opening the dashboard, run `npm run health -- --port 1884`.

If you use an installed Windows Mosquitto service instead of Docker Compose, it must load a configuration with a WebSocket listener on port `9001`; changing this project's `mosquitto/mosquitto.conf` does not automatically reconfigure the Windows service. Restart the service after configuring it, and keep the anonymous sample broker restricted to a trusted local machine/network.

If that service already uses port `1883` and you cannot reconfigure or stop it, use the additional local broker configuration on ports `1884` and `9001`:

```powershell
& "$env:ProgramFiles\Mosquitto\mosquitto.exe" -c "$PWD\mosquitto\mosquitto.dev.conf" -v
```

In another PowerShell window, set `$env:MQTT_PORT = "1884"` before `npm run dev`, and pass `--port 1884` to the simulator. The dashboard continues using the WebSocket listener on port `9001`.

### 5. Run the Pole Simulator (with Fault Injection)

In another PowerShell terminal (using the Docker broker's host port):

```bash
npm run simulator -- --pole POLE-001 --host localhost --port 1884
```

If running a directly installed local broker instead of the Docker broker, use its configured MQTT port (commonly `1883`).

Interactive commands in simulator terminal:

- `fault over_voltage` | `under_voltage` | `overcurrent` | `overtemperature` | `lamp_failure` | `stuck_relay` | `sensor_fault` | `local_cutoff` | `none`
- `relay on` | `relay off`
- `lcd HELLO`
- `quit`

### ESP32 (Wi-Fi MQTT)

The ESP32 connects directly to the MQTT broker over Wi-Fi. No serial bridge is needed.

1. Flash the ESP32 with firmware that:
   - Connects to your Wi-Fi and MQTT broker (`MQTT_HOST`/`MQTT_PORT`)
   - Publishes telemetry to `poles/POLE-001/telemetry` every 2 s (JSON: `voltage_v`, `current_a`, `power_w`, `temperature_c`, `relay`, `lcd_text`, `sensor_errors`, `rssi`, `fw`)
   - Subscribes to `poles/POLE-001/cmd/relay` and `poles/POLE-001/cmd/lcd`
   - Replies with `command_ack` (`cmd_id`, `result`, `detail`) to `poles/POLE-001/cmd/ack`
2. Start the stack: `docker compose up -d --build`
3. Open the dashboard at [http://localhost:3000/](http://localhost:3000/).

### Full Stack via Docker Compose

```bash
docker compose up --build -d
```

---

## Testing & Quality Checks

```bash
# Typecheck
npx tsc --noEmit

# Lint
npm run lint

# Build production JS
npm run build

# Unit, In-Memory Contract, Simulator & MQTT request tests
npm test

# Include MongoDB contract tests against a real database
MONGO_TEST_URI=mongodb://localhost:27017 npm test
```

---

## Fault Rules & Thresholds

| Alert Type        | Rule                                                                    | Severity |
| ----------------- | ----------------------------------------------------------------------- | -------- |
| `OVER_VOLTAGE`    | `voltage_v > VOLTAGE_MAX` (220 V)                                       | `high`   |
| `UNDER_VOLTAGE`   | `0 < voltage_v < VOLTAGE_MIN` (180 V)                                   | `medium` |
| `OVERCURRENT`     | `current_a > CURRENT_MAX` (4 A)                                         | `high`   |
| `OVERTEMPERATURE` | `temperature_c > TEMPERATURE_MAX` (70 °C)                               | `high`   |
| `LAMP_FAILURE`    | Relay ON, `current_a < 0.05 A`, mains present                           | `medium` |
| `STUCK_RELAY`     | Relay OFF, `current_a > 0.05 A`                                         | `high`   |
| `SENSOR_FAULT`    | Missing/implausible temperature or `sensor_errors` non-empty            | `low`    |
| `POLE_OFFLINE`    | MQTT LWT `offline` or no telemetry for `OFFLINE_TIMEOUT_SECONDS` (15 s) | `medium` |
| `LOCAL_CUTOFF`    | Raised by pole safety firmware; resolved by operator                    | `high`   |
