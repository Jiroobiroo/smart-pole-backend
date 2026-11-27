# ADR 002: MongoDB Time-Series Storage & MQTT Application-Level Acknowledgements

## Status
Accepted

## Context
1. ESP32 nodes publish telemetry every 2 seconds without an onboard RTC and connect via `PubSubClient` (QoS 0 outgoing, clean session).
2. Central storage must serve current pole states quickly while retaining 90 days of historical telemetry.

## Decision
- **Timestamping**: Backend stamps incoming telemetry with server UTC receive time.
- **Reliability**: Backend tracks command delivery (`PENDING` -> `SENT` -> `ACKED` / `FAILED`) via explicit `poles/<id>/cmd/ack` messages and a background timeout monitor (`COMMAND_ACK_TIMEOUT_SECONDS`), plus MQTT Last Will (`poles/<id>/status`) and heartbeat timeout (`OFFLINE_TIMEOUT_SECONDS`).
- **Storage**: Use one `poles` document per pole for fast state reads, and a MongoDB Time-Series `readings` collection (`timeField: "ts"`, `metaField: "meta"`, `expireAfterSeconds: 90 * 86400`), with automatic fallback to a standard collection + TTL index if the server lacks time-series support.

## Consequences
- Dashboard displays confirmed pole state rather than optimistic UI state.
- Historical queries support server-side time-bucket averaging (`?bucket=<seconds>`).
