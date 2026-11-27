# Smart Pole Backend API

The backend uses MQTT for device communication and dashboard requests. Configure the broker host and port with `MQTT_HOST` and `MQTT_PORT`. Pole and backend clients use the broker's MQTT listener; the browser dashboard connects through the broker's WebSocket listener at port `9001`.

## HTTP API and Swagger

Swagger UI is available at `http://localhost:3000/api-docs/`, with the OpenAPI document at `GET /openapi.json`. The dashboard is served at `http://localhost:3000/`. Swagger `Try it out` sends requests to this backend.

HTTP endpoints expose the existing application use cases; MQTT remains supported for poles and the live dashboard connection.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Check database and MQTT connectivity |
| `GET` | `/api/v1/poles` | List poles |
| `GET` | `/api/v1/poles/{pole_id}` | Get a pole |
| `GET` | `/api/v1/poles/{pole_id}/readings` | Query readings by time range, limit, or bucket |
| `GET` | `/api/v1/poles/{pole_id}/commands` | List commands for a pole |
| `POST` | `/api/v1/poles/{pole_id}/commands` | Send a relay or LCD command |
| `GET` | `/api/v1/commands/{command_id}` | Get command status |
| `GET` | `/api/v1/alerts` | List/filter alerts |
| `GET` | `/api/v1/alerts/{alert_id}` | Get an alert |
| `PATCH` | `/api/v1/alerts/{alert_id}` | Acknowledge or resolve an alert |

Command submission requires an active MQTT connection and publishes to the pole using the existing command use case. These HTTP routes have no authentication and bind to localhost by default; do not expose them to untrusted networks.

### Idempotent command requests

`POST /api/v1/poles/{pole_id}/commands` accepts an optional `Idempotency-Key` header. Generate a unique key for each new command, then reuse that same key if you retry the request because the response was lost or delayed.

When the same key is received again with the same pole, command type, and payload, the backend returns the existing command and does not create another record or publish the command again. Reusing a key with a different command returns HTTP `409` (`CONFLICT`). Keys must be 1-128 characters using letters, numbers, `.`, `_`, `:`, or `-`. Without the header, requests keep the existing behavior and are not deduplicated.

```http
POST /api/v1/poles/POLE-001/commands
Idempotency-Key: relay-on-POLE-001-001
Content-Type: application/json

{"type":"relay","command":{"state":true}}
```

The key is saved with the command record. Do not reuse a key for a later, separate command. MQTT dashboard clients can use the same behavior by including `idempotency_key` in the `commands.send` payload.

## Dashboard Request/Response

The dashboard sends a request to its own client-specific topic:

```text
dashboard/<client_id>/request
```

The backend publishes the matching response to:

```text
dashboard/<client_id>/response
```

The request payload is JSON:

```json
{
  "request_id": "dash-example-1",
  "action": "poles.list",
  "payload": {}
}
```

Successful responses contain `ok: true` and action-specific `data`. Errors contain `ok: false` and an `error` with a stable `code` and readable `message`.

```json
{
  "request_id": "dash-example-1",
  "ok": true,
  "data": {
    "poles": [],
    "count": 0
  }
}
```

The backend derives the response topic from the request topic. Client IDs and request IDs must contain only letters, digits, underscores, and hyphens; their maximum lengths are 48 and 64 characters.

## Supported Dashboard Actions

| Action | Payload fields | Response data |
|---|---|---|
| `health.get` | `{}` | Database and broker status, plus a UTC timestamp |
| `poles.list` | `{}` | `poles`, `count` |
| `poles.get` | `pole_id` | `pole` |
| `readings.list` | `pole_id`, optional `from`, `to`, `limit`, `bucket` | `readings`, `count` |
| `commands.send` | `pole_id`, `type` (`relay` or `lcd`), `command`, optional `idempotency_key` | `command` |
| `commands.list` | `pole_id`, optional `limit` | `commands`, `count` |
| `commands.get` | `command_id` | `command` |
| `alerts.list` | optional `status`, `pole_id`, `limit` | `alerts`, `count` |
| `alerts.get` | `alert_id` | `alert` |
| `alerts.update` | `alert_id`, `status` (`ACKNOWLEDGED` or `RESOLVED`) | `alert` |

Date filters must be ISO 8601 date-time strings. Limits and bucket sizes must be positive integers within the configured maximums. Relay commands use `command: {"state": true}`; LCD commands use either `{"mode":"text","text":"HELLO"}` or `{"mode":"char","char":"A"}`.

## Pole Topics

Pole telemetry, status, local alerts, and command acknowledgements use these topics:

| Topic | Direction | Payload |
|---|---|---|
| `poles/<pole_id>/telemetry` | Pole to backend | Telemetry JSON |
| `poles/<pole_id>/status` | Pole to backend | `online` or `offline` |
| `poles/<pole_id>/alerts/local` | Pole to backend | Local alert JSON |
| `poles/<pole_id>/cmd/ack` | Pole to backend | Command acknowledgement JSON |
| `poles/<pole_id>/cmd/relay` | Backend to pole | Relay command JSON with `cmd_id` |
| `poles/<pole_id>/cmd/lcd` | Backend to pole | LCD command JSON with `cmd_id` |

Wire payload fields use `snake_case`; timestamps in responses are ISO 8601 UTC. See [ARCHITECTURE.md](ARCHITECTURE.md) for message flows and [THREAT_MODEL.md](THREAT_MODEL.md) for deployment risks.

## Local Broker Security

The sample broker allows anonymous access and is intended only for a trusted local development network. Any client with broker access may be able to read pole data or publish commands. Add broker authentication, topic ACLs, and encrypted broker connections before using this setup on an untrusted network.
