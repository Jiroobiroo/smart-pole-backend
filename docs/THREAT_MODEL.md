# Smart Pole Backend Threat Model

## Scope and trust boundaries

The system has four relevant boundaries:

1. The dashboard and backend can communicate through Mosquitto; the dashboard uses the broker's WebSocket listener.
2. The backend and pole simulators communicate through Mosquitto.
3. Optional HTTP routes expose application use cases for local interactive testing.
4. The backend accesses MongoDB.
5. CI installs and audits npm dependencies.

The default setup is a local lab/demo. The sample broker permits anonymous access, including dashboard requests and subscriptions to pole topics. HTTP command and alert routes are also unauthenticated. Do not expose HTTP, MQTT, WebSocket, or MongoDB ports to untrusted networks.

## Assets

- Remote relay and LCD control.
- Pole identity, telemetry history, alert and command records.
- MongoDB/MQTT credentials supplied through environment variables.
- Availability and integrity of the backend and broker.

## STRIDE analysis

| Category | Threat | Current controls | Remaining risk / action |
|---|---|---|---|
| Spoofing | An unauthenticated client impersonates an operator or pole. | Pole/topic and payload validation; request IDs are bounded. | Broker identity and topic permissions are not configured. Add per-pole credentials/ACLs and authenticated operator accounts before network exposure. |
| Tampering | A client changes control requests or publishes forged telemetry/ACKs. | JSON validation, command IDs, MQTT application ACK workflow; HTTP and MQTT commands pass through application use cases. | The sample broker is anonymous and HTTP routes have no authentication. Add encrypted broker connections, authentication, and topic ACLs; keep HTTP loopback-only unless protected. |
| Repudiation | An operator denies issuing a command or changing an alert. | Structured request and application logs include request IDs and status. | No authenticated actor identity or durable audit log. Add identity-attributed, access-controlled audit events. |
| Information disclosure | Clients read pole state, telemetry, commands, or alerts; driver details leak. | Database errors return a generic message; diagnostic detail is logged server-side. | The anonymous WebSocket listener allows clients to subscribe to all pole topics. Add broker ACLs and dashboard authorization before any network exposure; review log access/retention. |
| Denial of service | High-volume requests or malformed MQTT traffic consume resources. | Strict request payload validation and bounded request/client identifiers. | MQTT payload size and request frequency are not limited by the application. Add broker/network quotas and payload-size limits. |
| Elevation of privilege | An untrusted caller publishes a relay command or changes an alert. | Request validation and pole safety firmware/simulator rules. | MQTT and HTTP interfaces provide no authorization; local pole safety is not a substitute for access controls. Restrict network access until authentication and ACLs are implemented. |

## Operational guardrails

- Keep the sample Docker Compose stack on a trusted development machine.
- Do not commit `.env`, credentials, production telemetry, or log files.
- The default Mosquitto and MongoDB configuration is for local demonstration, not production.
- Run `npm audit` manually; no GitHub Actions workflow is currently configured.
- Authentication, authorization, production TLS, and broker ACLs remain explicit follow-up work.
